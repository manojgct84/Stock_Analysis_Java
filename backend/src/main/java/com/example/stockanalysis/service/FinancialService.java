package com.example.stockanalysis.service;

import com.example.stockanalysis.model.FinancialScore;
import org.springframework.stereotype.Service;
import tech.tablesaw.api.DoubleColumn;
import tech.tablesaw.api.Table;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class FinancialService {

    private static final double MIN_REVENUE_CAGR_3Y = 10.0;
    private static final double MIN_ROCE = 12.0;
    private static final double MAX_DEBT_EQUITY = 1.5;
    private static final double MIN_EARNINGS_QUALITY = 0.6;
    private static final int MIN_POSITIVE_FCF_YEARS = 5;

    public FinancialScore analyze(String symbol, Map<String, Table> financials, Map<String, Object> stockInfo) {
        List<String> warnings = new ArrayList<>();
        List<String> redFlags = new ArrayList<>();
        Map<String, Object> details = new HashMap<>();

        Table incomeStmt = financials.getOrDefault("income_statement", Table.create());
        Table balanceSheet = financials.getOrDefault("balance_sheet", Table.create());
        Table cashFlow = financials.getOrDefault("cash_flow", Table.create());

        // 1. Revenue Growth
        Map<String, Object> revenue = analyzeRevenue(incomeStmt, stockInfo);
        details.put("revenue", revenue);
        Double rev3y = (Double) revenue.get("cagr_3y");
        if (rev3y != null && rev3y < MIN_REVENUE_CAGR_3Y) {
            warnings.add(String.format("Slow revenue growth: %.1f%% (3Y)", rev3y));
        }

        // 2. Profitability
        Map<String, Object> profit = analyzeProfitability(incomeStmt, stockInfo);
        details.put("profitability", profit);

        // 3. ROCE
        Map<String, Object> roceResult = analyzeRoce(incomeStmt, balanceSheet, stockInfo);
        details.put("roce", roceResult);
        Double currentRoce = (Double) roceResult.get("current");
        if (currentRoce != null && currentRoce < MIN_ROCE) {
            warnings.add(String.format("Low ROCE: %.1f%%", currentRoce));
        }

        // 4. ROA
        Map<String, Object> roaResult = analyzeRoa(incomeStmt, balanceSheet);
        details.put("roa", roaResult);

        // 5. Cash Flow
        Map<String, Object> cfResult = analyzeCashFlow(cashFlow, incomeStmt, stockInfo);
        details.put("cash_flow", cfResult);
        double earningsQuality = (double) cfResult.getOrDefault("earnings_quality", 1.0);
        int negativeFcfYears = (int) cfResult.getOrDefault("negative_fcf_years", 0);
        if (earningsQuality < 0.5) {
            redFlags.add(String.format("Poor earnings quality: CFO/PAT = %.2f", earningsQuality));
        }
        if (negativeFcfYears >= 3) {
            redFlags.add("Persistent negative FCF: " + negativeFcfYears + " years");
        }

        // 6. Leverage
        Map<String, Object> leverage = analyzeLeverage(balanceSheet, stockInfo);
        details.put("leverage", leverage);
        Double deRatio = (Double) leverage.get("debt_to_equity");
        if (deRatio != null && deRatio > MAX_DEBT_EQUITY) {
            warnings.add(String.format("High leverage: D/E = %.2f", deRatio));
        }

        // 7. Margins
        Map<String, Object> margins = analyzeMargins(incomeStmt, stockInfo);
        details.put("margins", margins);

        // Investable Universe Filter
        List<String> investableReasons = new ArrayList<>();
        int positiveFcfYears = (int) cfResult.getOrDefault("positive_fcf_years", 0);
        boolean hasCashflow = (boolean) cfResult.getOrDefault("has_cashflow", false);

        if (hasCashflow) {
            if (positiveFcfYears < MIN_POSITIVE_FCF_YEARS) {
                investableReasons
                        .add("Positive FCF only " + positiveFcfYears + " of last " + MIN_POSITIVE_FCF_YEARS + " years");
            }
            if (earningsQuality < MIN_EARNINGS_QUALITY) {
                investableReasons.add(String.format("Earnings quality below %.0f%%", MIN_EARNINGS_QUALITY * 100));
            }
        }
        boolean investable = investableReasons.isEmpty();

        // Overall Score
        double overallScore = calculateScore((double) revenue.get("score"), (double) profit.get("score"),
                (double) roceResult.get("score"), (double) cfResult.get("score"),
                (double) leverage.get("score"), (double) margins.get("score"));

        int coreMetricsPresent = 0;
        if (rev3y != null)
            coreMetricsPresent++;
        if (profit.get("pat_cagr_3y") instanceof Double)
            coreMetricsPresent++;
        if (currentRoce != null)
            coreMetricsPresent++;
        if (deRatio != null)
            coreMetricsPresent++;
        double coverageRatio = coreMetricsPresent / 4.0;
        details.put("coverage_ratio", coverageRatio);
        if (coverageRatio < 0.5) {
            warnings.add("Limited fundamental coverage; confidence in this score is reduced.");
        }
        overallScore = round1(overallScore * (0.85 + 0.15 * coverageRatio));

        return FinancialScore.builder()
                .overallScore(overallScore)
                .revenueCagr3y(rev3y)
                .revenueCagr5y((Double) revenue.get("cagr_5y"))
                .revenueCagr10y((Double) revenue.get("cagr_10y"))
                .patCagr3y((Double) profit.get("pat_cagr_3y"))
                .patCagr5y((Double) profit.get("pat_cagr_5y"))
                .roceCurrent(currentRoce)
                .roaCurrent((Double) roaResult.get("current"))
                .roceAvg5y((Double) roceResult.get("avg_5y"))
                .roceConsistency((double) roceResult.getOrDefault("consistency", 0.0))
                .fcfYield((Double) cfResult.get("fcf_yield"))
                .earningsQuality(earningsQuality)
                .debtToEquity(deRatio)
                .marginTrend((String) margins.get("trend"))
                .details(details)
                .warnings(warnings)
                .redFlags(redFlags)
                .investable(investable)
                .investableReasons(investableReasons)
                .build();
    }

    private Map<String, Object> analyzeRevenue(Table incomeStmt, Map<String, Object> stockInfo) {
        Map<String, Object> result = new HashMap<>();
        result.put("cagr_3y", null);
        result.put("cagr_5y", null);
        result.put("cagr_10y", null);
        result.put("score", 50.0);

        if (!incomeStmt.isEmpty()) {
            DoubleColumn revenue = getColumn(incomeStmt, "Total Revenue", "Revenue", "Net Sales");
            if (revenue != null && revenue.size() >= 2) {
                Double cagr3 = calculateCAGR(revenue, 3);
                Double cagr5 = calculateCAGR(revenue, 5);
                result.put("cagr_3y", cagr3);
                result.put("cagr_5y", cagr5);

                Double scoreBase = cagr5 != null ? cagr5 : cagr3;
                if (scoreBase != null) {
                    result.put("score", scoreRevenueGrowth(scoreBase));
                    return result;
                }
            }
        }

        // Fallback from provider metadata when financial table is sparse.
        Double revenueGrowth = getPercent(stockInfo, "revenueGrowth");
        if (revenueGrowth != null) {
            result.put("cagr_3y", revenueGrowth);
            result.put("score", scoreRevenueGrowth(revenueGrowth));
        }
        return result;
    }

    private Map<String, Object> analyzeProfitability(Table incomeStmt, Map<String, Object> stockInfo) {
        Map<String, Object> result = new HashMap<>();
        result.put("pat_cagr_3y", null);
        result.put("pat_cagr_5y", null);
        result.put("score", 50.0);

        if (!incomeStmt.isEmpty()) {
            DoubleColumn pat = getColumn(incomeStmt, "Net Income", "Profit After Tax", "PAT");
            if (pat != null && pat.size() >= 2) {
                Double cagr3 = calculateCAGR(pat, 3);
                Double cagr5 = calculateCAGR(pat, 5);
                result.put("pat_cagr_3y", cagr3);
                result.put("pat_cagr_5y", cagr5);

                Double scoreBase = cagr5 != null ? cagr5 : cagr3;
                if (scoreBase != null) {
                    result.put("score", scoreProfitGrowth(scoreBase));
                    return result;
                }
            }
        }

        Double earningsGrowth = getPercent(stockInfo, "earningsGrowth");
        if (earningsGrowth != null) {
            result.put("pat_cagr_3y", earningsGrowth);
            result.put("score", scoreProfitGrowth(earningsGrowth));
        }
        return result;
    }

    private Map<String, Object> analyzeRoce(Table incomeStmt, Table balanceSheet, Map<String, Object> stockInfo) {
        Map<String, Object> result = new HashMap<>();
        result.put("current", null);
        result.put("avg_5y", null);
        result.put("consistency", 0.0);
        result.put("score", 50.0);

        Double roe = getPercent(stockInfo, "returnOnEquity");
        Double roa = getPercent(stockInfo, "returnOnAssets");
        Double current = roe != null ? roe : (roa != null ? roa * 1.4 : null);
        if (current != null) {
            result.put("current", current);
            result.put("avg_5y", current);
            result.put("consistency", 0.6);
            result.put("score", scoreRoce(current));
        }
        return result;
    }

    private Map<String, Object> analyzeRoa(Table incomeStmt, Table balanceSheet) {
        Map<String, Object> result = new HashMap<>();
        result.put("current", null);
        return result;
    }

    private Map<String, Object> analyzeCashFlow(Table cashFlow, Table incomeStmt, Map<String, Object> stockInfo) {
        Map<String, Object> result = new HashMap<>();
        result.put("score", 50.0);
        result.put("has_cashflow", !cashFlow.isEmpty());
        result.put("positive_fcf_years", 0);
        result.put("negative_fcf_years", 0);
        result.put("earnings_quality", 1.0);
        result.put("fcf_yield", null);

        Double freeCashflow = getDouble(stockInfo, "freeCashflow");
        Double operatingCashflow = getDouble(stockInfo, "operatingCashflow");
        Double netIncome = getDouble(stockInfo, "netIncomeToCommon");
        Double marketCap = getDouble(stockInfo, "marketCap");

        boolean hasProxyCashData = freeCashflow != null || operatingCashflow != null;
        result.put("has_cashflow", !cashFlow.isEmpty() || hasProxyCashData);

        double score = 50.0;

        if (freeCashflow != null) {
            if (freeCashflow > 0) {
                score += 18;
                result.put("positive_fcf_years", 3);
            } else {
                score -= 20;
                result.put("negative_fcf_years", 3);
            }
            if (marketCap != null && marketCap > 0) {
                result.put("fcf_yield", (freeCashflow / marketCap) * 100.0);
            }
        }

        if (operatingCashflow != null && netIncome != null && Math.abs(netIncome) > 1e-6) {
            double earningsQuality = operatingCashflow / netIncome;
            result.put("earnings_quality", earningsQuality);
            if (earningsQuality >= 1.1) {
                score += 10;
            } else if (earningsQuality < 0.6) {
                score -= 18;
            }
        }

        result.put("score", clamp(score, 20, 95));
        return result;
    }

    private Map<String, Object> analyzeLeverage(Table balanceSheet, Map<String, Object> stockInfo) {
        Map<String, Object> result = new HashMap<>();
        result.put("debt_to_equity", null);
        result.put("score", 50.0);

        DoubleColumn debt = getColumn(balanceSheet, "Total Debt");
        DoubleColumn equity = getColumn(balanceSheet, "Total Equity", "Total Stockholder Equity");

        if (debt != null && equity != null && equity.size() > 0 && debt.size() > 0) {
            double d = debt.getDouble(debt.size() - 1);
            double e = equity.getDouble(equity.size() - 1);
            if (e != 0) {
                double ratio = d / e;
                result.put("debt_to_equity", ratio);
                result.put("score", scoreLeverage(ratio));
            }
        }

        if (result.get("debt_to_equity") == null) {
            Double deRatio = normalizeDebtToEquity(getDouble(stockInfo, "debtToEquity", "debt_to_equity"));
            if (deRatio != null) {
                result.put("debt_to_equity", deRatio);
                result.put("score", scoreLeverage(deRatio));
            }
        }
        return result;
    }

    private Map<String, Object> analyzeMargins(Table incomeStmt, Map<String, Object> stockInfo) {
        Map<String, Object> result = new HashMap<>();
        result.put("score", 50.0);
        result.put("trend", "stable");

        Double operatingMargin = getPercent(stockInfo, "operatingMargins");
        Double netMargin = getPercent(stockInfo, "profitMargins");
        if (operatingMargin != null || netMargin != null) {
            double avgMargin = averageAvailable(operatingMargin, netMargin);
            result.put("operating_margin", operatingMargin);
            result.put("net_margin", netMargin);
            result.put("score", scoreMargins(avgMargin));
            result.put("trend", avgMargin >= 15 ? "improving" : (avgMargin >= 8 ? "stable" : "weak"));
        }
        return result;
    }

    private double calculateScore(double... scores) {
        double sum = 0;
        for (double s : scores)
            sum += s;
        return scores.length > 0 ? sum / scores.length : 50.0;
    }

    private DoubleColumn getColumn(Table table, String... names) {
        if (table == null)
            return null;
        for (String name : names) {
            if (table.columnNames().contains(name)) {
                return (DoubleColumn) table.column(name);
            }
        }
        return null;
    }

    private Double calculateCAGR(DoubleColumn col, int years) {
        if (col.size() < years + 1)
            return null;
        double start = col.getDouble(col.size() - 1 - years);
        double end = col.getDouble(col.size() - 1);
        if (start <= 0)
            return null; // Simple handling
        return (Math.pow(end / start, 1.0 / years) - 1) * 100;
    }

    private double scoreRevenueGrowth(double growthPct) {
        if (growthPct >= 20)
            return 95;
        if (growthPct >= 15)
            return 85;
        if (growthPct >= 10)
            return 75;
        if (growthPct >= 5)
            return 60;
        if (growthPct >= 0)
            return 45;
        return 25;
    }

    private double scoreProfitGrowth(double growthPct) {
        if (growthPct >= 25)
            return 95;
        if (growthPct >= 15)
            return 85;
        if (growthPct >= 8)
            return 70;
        if (growthPct >= 0)
            return 55;
        return 30;
    }

    private double scoreRoce(double roce) {
        if (roce >= 22)
            return 90;
        if (roce >= 16)
            return 75;
        if (roce >= 12)
            return 60;
        if (roce >= 8)
            return 45;
        return 25;
    }

    private double scoreLeverage(double ratio) {
        if (ratio <= 0.5)
            return 90;
        if (ratio <= 1.0)
            return 75;
        if (ratio <= 1.5)
            return 60;
        if (ratio <= 2.0)
            return 45;
        if (ratio <= 3.0)
            return 30;
        return 20;
    }

    private double scoreMargins(double marginPct) {
        if (marginPct >= 25)
            return 90;
        if (marginPct >= 18)
            return 75;
        if (marginPct >= 12)
            return 60;
        if (marginPct >= 8)
            return 50;
        return 35;
    }

    private double averageAvailable(Double... values) {
        double sum = 0.0;
        int count = 0;
        for (Double v : values) {
            if (v != null) {
                sum += v;
                count++;
            }
        }
        return count == 0 ? 0.0 : sum / count;
    }

    private Double normalizeDebtToEquity(Double ratio) {
        if (ratio == null || ratio <= 0) {
            return null;
        }
        return ratio > 10 ? ratio / 100.0 : ratio;
    }

    private Double getPercent(Map<String, Object> source, String... keys) {
        Double raw = getDouble(source, keys);
        if (raw == null) {
            return null;
        }
        if (Math.abs(raw) <= 1.5) {
            return raw * 100.0;
        }
        return raw;
    }

    private Double getDouble(Map<String, Object> source, String... keys) {
        if (source == null || keys == null) {
            return null;
        }
        for (String key : keys) {
            Object value = source.get(key);
            if (value instanceof Number number) {
                return number.doubleValue();
            }
            if (value instanceof String text) {
                try {
                    return Double.parseDouble(text);
                } catch (NumberFormatException ignored) {
                    // Try next key
                }
            }
        }
        return null;
    }

    private double clamp(double value, double min, double max) {
        return Math.max(min, Math.min(max, value));
    }

    private double round1(double value) {
        return Math.round(value * 10.0) / 10.0;
    }
}
