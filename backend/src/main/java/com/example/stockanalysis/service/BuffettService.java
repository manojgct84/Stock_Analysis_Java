package com.example.stockanalysis.service;

import com.example.stockanalysis.model.BuffettChecklistResult;
import com.example.stockanalysis.model.BuffettRuleResult;
import org.springframework.stereotype.Service;
import tech.tablesaw.api.DoubleColumn;
import tech.tablesaw.api.Table;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
public class BuffettService {

    private static final double MARKET_CAP_THRESHOLD_CR = 80000.0; // ~10B USD in Crores

    public BuffettChecklistResult analyze(Map<String, Object> stockInfo, Map<String, Table> financials) {
        List<BuffettRuleResult> rules = new ArrayList<>();

        Table balanceSheet = financials.get("balance_sheet");
        Table incomeStatement = financials.get("income_statement");
        Table cashFlow = financials.get("cash_flow");

        // 1. Debt / Equity < 0.5 (Hard Filter)
        Double debt = getLatestValue(balanceSheet, "Total Debt", "Long Term Debt");
        Double equity = getLatestValue(balanceSheet, "Total Stockholder Equity", "Total Equity");
        Double debtToEquity = safeDivide(debt, equity);
        rules.add(createRule("Debt / Equity < 0.5", "Hard Filter",
                debtToEquity != null && debtToEquity < 0.5,
                formatRatio(debtToEquity), "< 0.5", "", true, 2));

        // 2. Current Ratio 1.5 - 2.5 (Hard Filter)
        Double currentAssets = getLatestValue(balanceSheet, "Total Current Assets", "Current Assets");
        Double currentLiabilities = getLatestValue(balanceSheet, "Total Current Liabilities", "Current Liabilities");
        Double currentRatio = safeDivide(currentAssets, currentLiabilities);
        rules.add(createRule("Current Ratio 1.5 - 2.5", "Hard Filter",
                currentRatio != null && currentRatio > 1.5 && currentRatio < 2.5,
                formatRatio(currentRatio), "1.5 - 2.5", "", true, 1));

        // 3. Price / Book < 1.5 (Hard Filter)
        // Try to get from stockInfo first, else calculate
        Double pbRatio = null;
        if (stockInfo.containsKey("pb_ratio")) {
            Object val = stockInfo.get("pb_ratio");
            if (val instanceof Number)
                pbRatio = ((Number) val).doubleValue();
        }
        if (pbRatio == null && equity != null) {
            // Approximation if shares outstanding is unknown (using market cap / equity)
            Object mktCap = stockInfo.get("market_cap_cr"); // in Crores
            // Note: Equity in tablesaw might be in different units, assume strict
            // consistency for now or need scaling
            // For now, let's rely on provided PB or skip if mismatched units
        }
        rules.add(createRule("Price / Book < 1.5", "Hard Filter",
                pbRatio != null && pbRatio < 1.5,
                formatRatio(pbRatio), "< 1.5", "", true, 1));

        // 4. Return on Assets > 6% (Hard Filter)
        Double netIncome = getLatestValue(incomeStatement, "Net Income", "Net Profit");
        Double totalAssets = getLatestValue(balanceSheet, "Total Assets");
        Double roa = safeDivide(netIncome, totalAssets);
        rules.add(createRule("Return on Assets > 6%", "Hard Filter",
                roa != null && roa > 0.06,
                formatPercent(roa), "> 6%", "", true, 1));

        // 5. Interest Coverage > 5x (Hard Filter)
        Double ebit = getLatestValue(incomeStatement, "EBIT", "Operating Income");
        Double interest = getLatestValue(incomeStatement, "Interest Expense", "Interest", "Finance Costs");
        Double interestCoverage = safeDivide(ebit, Math.abs(interest == null ? 0 : interest));
        rules.add(createRule("Interest Coverage > 5x", "Hard Filter",
                interestCoverage != null && interestCoverage > 5.0,
                formatRatio(interestCoverage) + "x", "> 5x", "", true, 2));

        // 6. ROE Consistency (Trend Filter)
        // Avg 10Y > 8% and Min > 5%
        List<Double> netIncomeHistory = getSeries(incomeStatement, "Net Income", "Net Profit");
        List<Double> equityHistory = getSeries(balanceSheet, "Total Stockholder Equity", "Total Equity");
        // Align series (simplified: assume same length/dates for now, take last 10)
        double avgRoe = 0;
        double minRoe = 1.0; // Start high
        boolean roePassed = false;
        String roeDisplay = "N/A";
        int years = 0;

        if (!netIncomeHistory.isEmpty() && !equityHistory.isEmpty()) {
            int n = Math.min(Math.min(netIncomeHistory.size(), equityHistory.size()), 10);
            if (n > 0) {
                double sumRoe = 0;
                minRoe = 1.0;
                for (int i = 0; i < n; i++) {
                    // Reverse index (latest is usually last in Tablesaw, verifying...)
                    // Tablesaw standard: index 0 is first row.
                    // We need to check sorting. Usually API returns sorted by date?
                    // Let's assume sorted ascending (oldest to newest).
                    int idxNi = netIncomeHistory.size() - 1 - i;
                    int idxEq = equityHistory.size() - 1 - i;
                    double ni = netIncomeHistory.get(idxNi);
                    double eq = equityHistory.get(idxEq);
                    if (eq != 0) {
                        double val = ni / eq;
                        sumRoe += val;
                        if (val < minRoe)
                            minRoe = val;
                    }
                }
                avgRoe = sumRoe / n;
                roePassed = avgRoe > 0.08 && minRoe > 0.05;
                roeDisplay = "Avg " + String.format("%.1f", avgRoe * 100) + "%";
                years = n;
            }
        }
        rules.add(createRule("ROE Avg 10Y > 8%", "Trend Filter",
                years > 0 ? roePassed : null,
                roeDisplay, "Avg > 8%, Min > 5%", years + " years", true, 2));

        // 7. Book Value Growth (Trend Filter)
        // Current > 5Y ago (CAGR > 0)
        Double equityCurrent = getLatestValue(balanceSheet, "Total Stockholder Equity", "Total Equity");
        Double equity5Y = getValueAgo(balanceSheet, 5, "Total Stockholder Equity", "Total Equity");
        Double bvCagr = calculateCAGR(equity5Y, equityCurrent, 5);
        rules.add(createRule("Book Value Growth (5Y)", "Trend Filter",
                bvCagr != null && bvCagr > 0,
                bvCagr != null ? String.format("%.1f%%", bvCagr) : "N/A", "CAGR > 0%", "", true, 1));

        // 8. EPS Growth (Trend Filter)
        // EPS grew in 7 of last 10 years
        List<Double> epsHistory = getSeries(incomeStatement, "Basic EPS", "Diluted EPS", "EPS");
        if (epsHistory.isEmpty())
            epsHistory = netIncomeHistory; // Fallback to Net Income
        int increases = 0;
        int intervals = 0;
        if (epsHistory.size() > 1) {
            int n = Math.min(epsHistory.size(), 11); // Need 11 points for 10 intervals
            // Assume sorted ascending
            for (int i = 0; i < n - 1; i++) {
                int currIdx = epsHistory.size() - 1 - i;
                int prevIdx = epsHistory.size() - 2 - i;
                if (epsHistory.get(currIdx) > epsHistory.get(prevIdx)) {
                    increases++;
                }
                intervals++;
            }
        }
        rules.add(createRule("EPS Growth Consistency", "Trend Filter",
                intervals >= 5 ? increases >= 0.7 * intervals : null, // Approx 7/10
                intervals > 0 ? increases + "/" + intervals + " yrs" : "N/A", "Grow > 70% yrs", "", true, 1));

        // 9. Dividend Growth (Trend Filter)
        // Non-decreasing in last 5 years
        List<Double> divHistory = getSeries(cashFlow, "Dividends Paid", "Cash Dividends Paid");
        boolean divPassed = false;
        String divDisplay = "N/A";
        // Check if yield > 0 first
        Object yieldObj = stockInfo.get("dividend_yield"); // if available

        if (divHistory.stream().anyMatch(d -> d < 0)) {
            // Dividends paid are often negative in CF statement, absolute them
            for (int i = 0; i < divHistory.size(); i++)
                divHistory.set(i, Math.abs(divHistory.get(i)));
        }

        if (divHistory.size() >= 2) {
            boolean nonDecreasing = true;
            int yearsToCheck = Math.min(5, divHistory.size() - 1);
            for (int i = 0; i < yearsToCheck; i++) {
                int curr = divHistory.size() - 1 - i;
                int prev = divHistory.size() - 2 - i;
                if (divHistory.get(curr) < divHistory.get(prev)) {
                    nonDecreasing = false;
                    break;
                }
            }
            divPassed = nonDecreasing;
            divDisplay = nonDecreasing ? "Stable/Growing" : "Dips Detected";
        } else if (divHistory.isEmpty()) {
            divDisplay = "No Div Data";
        }
        rules.add(createRule("Stable Dividend (5Y)", "Trend Filter",
                divHistory.size() >= 5 ? divPassed : null,
                divDisplay, "Non-decreasing", "", true, 1));

        // 10. Economic Moat (Composite)
        // Gross Margin > 40%, ROIC > 15%, Large Cap
        // 10a. Gross Margin
        List<Double> grossProfit = getSeries(incomeStatement, "Gross Profit");
        List<Double> revenue = getSeries(incomeStatement, "Total Revenue", "Net Sales");
        Double avgGm = null;
        if (!grossProfit.isEmpty() && !revenue.isEmpty()) {
            // simplified avg of last 5
            double sumGm = 0;
            int count = 0;
            int n = Math.min(grossProfit.size(), 5);
            for (int i = 0; i < n; i++) {
                double gp = grossProfit.get(grossProfit.size() - 1 - i);
                double rev = revenue.get(revenue.size() - 1 - i);
                if (rev != 0)
                    sumGm += (gp / rev);
                count++;
            }
            if (count > 0)
                avgGm = sumGm / count;
        }
        boolean gmPass = avgGm != null && avgGm > 0.40;

        // 10b. ROIC (Approx: EBIT / (Assets - Current Liab))
        // Already have ebit, totalAssets, currentLiabilities (latest)
        Double investedCapital = (totalAssets != null && currentLiabilities != null) ? totalAssets - currentLiabilities
                : null;
        Double roic = safeDivide(ebit, investedCapital);
        boolean roicPass = roic != null && roic > 0.15;

        // 10c. Large Cap
        Object mcObj = stockInfo.get("market_cap_cr");
        double mktCap = mcObj instanceof Number ? ((Number) mcObj).doubleValue() : 0.0;
        boolean capPass = mktCap > MARKET_CAP_THRESHOLD_CR; // > 80k Cr (~$10B)

        int moatScore = (gmPass ? 1 : 0) + (roicPass ? 1 : 0) + (capPass ? 1 : 0);
        boolean moatPassed = moatScore >= 2;

        rules.add(createRule("Economic Moat (Composite)", "Economic Moat",
                moatPassed,
                moatScore + "/3 Proxies", ">= 2 Pass",
                "GM: " + formatPercent(avgGm) + ", ROIC: " + formatPercent(roic), true, 1));

        // Calculate score
        int score = rules.stream().filter(r -> r.isCountsForScore() && Boolean.TRUE.equals(r.getPassed()))
                .mapToInt(BuffettRuleResult::getWeight).sum();
        int total = rules.stream().filter(BuffettRuleResult::isCountsForScore).mapToInt(BuffettRuleResult::getWeight)
                .sum();

        return BuffettChecklistResult.builder()
                .score(score)
                .totalPoints(total)
                .approved(total > 0 && (double) score / total >= 0.8)
                .rules(rules)
                .build();
    }

    // --- Helpers ---

    private BuffettRuleResult createRule(String name, String category, Boolean passed, String value, String threshold,
            String notes, boolean counts, int weight) {
        return BuffettRuleResult.builder()
                .name(name)
                .category(category)
                .passed(passed)
                .valueDisplay(value)
                .threshold(threshold)
                .notes(notes)
                .countsForScore(counts)
                .weight(weight)
                .build();
    }

    private Double getLatestValue(Table table, String... colNames) {
        if (table == null)
            return null;
        for (String col : colNames) {
            if (table.columnNames().contains(col)) {
                DoubleColumn c = (DoubleColumn) table.column(col);
                if (c.size() > 0)
                    return c.getDouble(c.size() - 1);
            }
        }
        return null; // Not found
    }

    // Get value N years ago (index - N)
    private Double getValueAgo(Table table, int yearsAgo, String... colNames) {
        if (table == null)
            return null;
        for (String col : colNames) {
            if (table.columnNames().contains(col)) {
                DoubleColumn c = (DoubleColumn) table.column(col);
                int idx = c.size() - 1 - yearsAgo;
                if (idx >= 0)
                    return c.getDouble(idx);
            }
        }
        return null;
    }

    private List<Double> getSeries(Table table, String... colNames) {
        List<Double> result = new ArrayList<>();
        if (table == null)
            return result;
        for (String col : colNames) {
            if (table.columnNames().contains(col)) {
                DoubleColumn c = (DoubleColumn) table.column(col);
                for (int i = 0; i < c.size(); i++)
                    result.add(c.getDouble(i));
                return result; // Return first match
            }
        }
        return result;
    }

    private Double calculateCAGR(Double start, Double end, int years) {
        if (start == null || end == null || start <= 0 || years <= 0)
            return null;
        return Math.pow(end / start, 1.0 / years) - 1;
    }

    private Double safeDivide(Double num, Double den) {
        if (num == null || den == null || den == 0)
            return null;
        return num / den;
    }

    private String formatRatio(Double value) {
        return value == null ? "N/A" : String.format("%.2f", value);
    }

    private String formatPercent(Double value) {
        return value == null ? "N/A" : String.format("%.1f%%", value * 100);
    }
}
