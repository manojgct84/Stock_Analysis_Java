package com.example.stockanalysis.service;

import com.example.stockanalysis.model.GovernanceScore;
import com.example.stockanalysis.model.ShareholdingPattern;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class GovernanceService {

    private static final int MIN_YEARS_LISTED = 5;
    private static final double MIN_PROMOTER_HOLDING = 25.0;
    private static final double MAX_PLEDGE_RATIO = 20.0;
    private static final int DEFAULT_YEARS_LISTED = 10;
    private static final long EPOCH_SECONDS_UPPER_BOUND = 10_000_000_000L;
    private static final long EPOCH_MICROS_LOWER_BOUND = 10_000_000_000_000L;

    public GovernanceScore analyze(Map<String, Object> stockInfo, List<ShareholdingPattern> shareholdingHistory) {
        List<String> warnings = new ArrayList<>();
        List<String> redFlags = new ArrayList<>();
        Map<String, Object> details = new HashMap<>();

        // 1. Years Listed Analysis
        int yearsListed = estimateYearsListed(stockInfo);
        double listingScore = yearsListed >= MIN_YEARS_LISTED
                ? Math.min(100, 55 + (yearsListed - MIN_YEARS_LISTED) * 3)
                : Math.max(20, yearsListed * 10);
        details.put("years_listed", yearsListed);
        if (yearsListed < MIN_YEARS_LISTED) {
            warnings.add("Company listed for only " + yearsListed + " years (minimum: " + MIN_YEARS_LISTED + ")");
        }

        // 2. Promoter Holding Analysis
        Map<String, Object> promoterAnalysis = analyzePromoterHolding(shareholdingHistory, stockInfo);
        details.put("promoter_analysis", promoterAnalysis);
        double currentHolding = (double) promoterAnalysis.getOrDefault("current_holding", 0.0);
        if (currentHolding < MIN_PROMOTER_HOLDING) {
            warnings.add(String.format("Low promoter holding: %.1f%%", currentHolding));
        }
        String promoterTrend = (String) promoterAnalysis.get("trend");
        double promoterChange5y = (double) promoterAnalysis.get("change_5y");
        if ("decreasing".equals(promoterTrend) && promoterChange5y < -10) {
            redFlags.add(String.format("Significant promoter stake reduction: %.1f%%", promoterChange5y));
        }

        // 3. Pledge Analysis
        Map<String, Object> pledgeAnalysis = analyzePledge(shareholdingHistory);
        details.put("pledge_analysis", pledgeAnalysis);
        double currentPledge = (double) pledgeAnalysis.getOrDefault("current_pledge", 0.0);
        if (currentPledge > MAX_PLEDGE_RATIO) {
            redFlags.add(String.format("High promoter pledge: %.1f%%", currentPledge));
        }
        boolean shareholdingMissing = shareholdingHistory == null || shareholdingHistory.isEmpty();
        String promoterSource = String.valueOf(promoterAnalysis.getOrDefault("source", "history"));
        if (shareholdingMissing && "fallback".equalsIgnoreCase(promoterSource)) {
            warnings.add("Shareholding history unavailable; governance confidence is reduced.");
        } else if (shareholdingMissing) {
            details.put("shareholding_source", "insider_snapshot_proxy");
        }

        // 4. Dividend analysis from metadata
        Double dividendYield = getPercent(stockInfo, "dividendYield");
        Double payoutRatio = getPercent(stockInfo, "payoutRatio");
        double dividendScore = scoreDividend(dividendYield, payoutRatio);
        double dividendConsistency = dividendScore;
        details.put("dividend_yield", dividendYield);
        details.put("payout_ratio", payoutRatio);

        // 5. Risk-based governance proxy (auditor/board/shareholder rights)
        Map<String, Object> riskSignals = analyzeGovernanceRiskSignals(stockInfo);
        details.put("risk_signals", riskSignals);
        double auditorScore = (double) riskSignals.getOrDefault("score", 70.0);
        String auditorStatus = String.valueOf(riskSignals.getOrDefault("status", "stable"));
        String relatedPartyRisk = String.valueOf(riskSignals.getOrDefault("related_party_risk", "medium"));
        if ("elevated".equalsIgnoreCase(String.valueOf(riskSignals.get("severity")))) {
            warnings.add("Corporate governance risk indicators are elevated.");
        }

        // Calculate Overall Score
        double promoterScore = (double) promoterAnalysis.get("score");
        double pledgeScore = (double) pledgeAnalysis.get("score");

        double overallScore = calculateScore(listingScore, promoterScore, pledgeScore, dividendScore, auditorScore);

        return GovernanceScore.builder()
                .overallScore(overallScore)
                .yearsListed(yearsListed)
                .promoterHolding(currentHolding)
                .promoterHoldingTrend(promoterTrend)
                .pledgeRatio(currentPledge)
                .pledgeTrend((String) pledgeAnalysis.get("trend"))
                .dividendConsistency(dividendConsistency)
                .auditorStability(auditorStatus)
                .relatedPartyRisk(relatedPartyRisk)
                .details(details)
                .warnings(warnings)
                .redFlags(redFlags)
                .build();
    }

    private Map<String, Object> analyzePromoterHolding(List<ShareholdingPattern> history, Map<String, Object> stockInfo) {
        Map<String, Object> result = new HashMap<>();
        if (history == null || history.isEmpty()) {
            Double insiders = getPercent(stockInfo, "heldPercentInsiders");
            double proxyHolding = insiders != null ? clamp(insiders, 5.0, 85.0) : 35.0;
            double uncertaintyPenalty = insiders != null ? 4.0 : 8.0;
            result.put("current_holding", proxyHolding);
            result.put("trend", "unknown");
            result.put("change_5y", 0.0);
            result.put("score", clamp(scorePromoterHolding(proxyHolding) - uncertaintyPenalty, 20.0, 95.0));
            result.put("source", insiders != null ? "insider_proxy" : "fallback");
            return result;
        }

        List<ShareholdingPattern> sorted = history.stream()
                .sorted(Comparator.comparing(ShareholdingPattern::getDate))
                .collect(Collectors.toList());

        ShareholdingPattern current = sorted.get(sorted.size() - 1);
        double currentHolding = current.getPromoterHolding() != null ? current.getPromoterHolding() : 0.0;

        LocalDate fiveYearsAgo = LocalDate.now().minusYears(5);
        ShareholdingPattern past = sorted.stream()
                .filter(p -> !p.getDate().isAfter(fiveYearsAgo))
                .max(Comparator.comparing(ShareholdingPattern::getDate))
                .orElse(current); // Fallback

        double pastHolding = past.getPromoterHolding() != null ? past.getPromoterHolding() : currentHolding;
        double change5y = currentHolding - pastHolding;

        String trend = "stable";
        if (change5y > 5)
            trend = "increasing";
        else if (change5y < -5)
            trend = "decreasing";

        double score = scorePromoterHolding(currentHolding);
        if ("decreasing".equals(trend)) {
            score = Math.max(0, score - 15);
        }

        result.put("current_holding", currentHolding);
        result.put("trend", trend);
        result.put("change_5y", change5y);
        result.put("score", score);
        return result;
    }

    private Map<String, Object> analyzePledge(List<ShareholdingPattern> history) {
        Map<String, Object> result = new HashMap<>();
        if (history == null || history.isEmpty()) {
            result.put("current_pledge", 0.0);
            result.put("trend", "unknown");
            // Unknown pledge should not be treated as perfect.
            result.put("score", 65.0);
            return result;
        }

        List<ShareholdingPattern> sorted = history.stream()
                .sorted(Comparator.comparing(ShareholdingPattern::getDate))
                .collect(Collectors.toList());

        ShareholdingPattern current = sorted.get(sorted.size() - 1);
        double currentPledge = current.getPromoterPledge() != null ? current.getPromoterPledge() : 0.0;

        double score;
        if (currentPledge == 0)
            score = 100.0;
        else if (currentPledge <= 10)
            score = 80.0;
        else if (currentPledge <= 20)
            score = 60.0;
        else if (currentPledge <= 50)
            score = 30.0;
        else
            score = 10.0;

        result.put("current_pledge", currentPledge);
        result.put("trend", "stable"); // Simplified for now
        result.put("score", score);
        return result;
    }

    private Map<String, Object> analyzeGovernanceRiskSignals(Map<String, Object> stockInfo) {
        Map<String, Object> result = new HashMap<>();

        List<Double> risks = new ArrayList<>();
        addRisk(risks, getDouble(stockInfo, "auditRisk"));
        addRisk(risks, getDouble(stockInfo, "boardRisk"));
        addRisk(risks, getDouble(stockInfo, "compensationRisk"));
        addRisk(risks, getDouble(stockInfo, "shareHolderRightsRisk"));
        addRisk(risks, getDouble(stockInfo, "overallRisk"));

        if (risks.isEmpty()) {
            result.put("score", 70.0);
            result.put("status", "stable");
            result.put("related_party_risk", "medium");
            result.put("severity", "normal");
            return result;
        }

        double avgRisk = risks.stream().mapToDouble(v -> v).average().orElse(5.0);
        double score = clamp(100.0 - (avgRisk * 8.0), 20.0, 95.0);
        String status = score >= 75 ? "stable" : (score >= 55 ? "watch" : "elevated");

        Double rightsRisk = getDouble(stockInfo, "shareHolderRightsRisk");
        String relatedPartyRisk = "medium";
        if (rightsRisk != null) {
            relatedPartyRisk = rightsRisk >= 7 ? "high" : (rightsRisk <= 3 ? "low" : "medium");
        }

        result.put("avg_risk", avgRisk);
        result.put("score", score);
        result.put("status", status);
        result.put("related_party_risk", relatedPartyRisk);
        result.put("severity", avgRisk >= 7.5 ? "elevated" : "normal");
        return result;
    }

    private double calculateScore(double listing, double promoter, double pledge, double dividend, double auditor) {
        return Math.round((listing * 0.15 + promoter * 0.30 + pledge * 0.25 + dividend * 0.15 + auditor * 0.15) * 10.0)
                / 10.0;
    }

    private int estimateYearsListed(Map<String, Object> stockInfo) {
        Double firstTrade = getDouble(stockInfo, "firstTradeDateMilliseconds", "firstTradeDate", "ipoDate");
        if (firstTrade == null || firstTrade <= 0) {
            return DEFAULT_YEARS_LISTED;
        }

        long epochMillis = Math.round(firstTrade);
        // Distinguish seconds from milliseconds safely for older listings.
        if (epochMillis > 0 && epochMillis < EPOCH_SECONDS_UPPER_BOUND) {
            epochMillis *= 1000;
        } else if (epochMillis > EPOCH_MICROS_LOWER_BOUND) {
            // Some providers can send microseconds; normalize back to milliseconds.
            epochMillis /= 1000;
        }
        try {
            LocalDate firstDate = Instant.ofEpochMilli(epochMillis).atZone(ZoneId.systemDefault()).toLocalDate();
            LocalDate today = LocalDate.now();
            if (firstDate.isAfter(today)) {
                return DEFAULT_YEARS_LISTED;
            }
            int years = today.getYear() - firstDate.getYear();
            return Math.max(1, Math.min(60, years));
        } catch (Exception ignored) {
            return DEFAULT_YEARS_LISTED;
        }
    }

    private double scorePromoterHolding(double holdingPct) {
        if (holdingPct >= 60)
            return 95;
        if (holdingPct >= 50)
            return 85;
        if (holdingPct >= 40)
            return 75;
        if (holdingPct >= MIN_PROMOTER_HOLDING)
            return 60;
        if (holdingPct >= 15)
            return 40;
        return 20;
    }

    private double scoreDividend(Double dividendYieldPct, Double payoutRatioPct) {
        if (dividendYieldPct == null && payoutRatioPct == null) {
            return 55.0;
        }

        double score = 55.0;
        if (dividendYieldPct != null) {
            if (dividendYieldPct >= 1.0 && dividendYieldPct <= 5.0)
                score += 20.0;
            else if (dividendYieldPct > 5.0)
                score += 10.0;
            else if (dividendYieldPct < 0.3)
                score -= 5.0;
        }
        if (payoutRatioPct != null) {
            if (payoutRatioPct >= 20.0 && payoutRatioPct <= 70.0)
                score += 15.0;
            else if (payoutRatioPct > 90.0)
                score -= 15.0;
        }
        return clamp(score, 20.0, 90.0);
    }

    private void addRisk(List<Double> risks, Double value) {
        if (value != null && value >= 0 && value <= 10) {
            risks.add(value);
        }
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
}
