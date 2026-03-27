package com.example.stockanalysis.service;

import com.example.stockanalysis.model.*;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class SignalGeneratorService {

    private static final double GOVERNANCE_WEIGHT = 0.25;
    private static final double FINANCIAL_WEIGHT = 0.30;
    private static final double VALUATION_WEIGHT = 0.25;
    private static final double MARKET_WEIGHT = 0.20;

    private final MLClient mlClient;

    public SignalGeneratorService(MLClient mlClient) {
        this.mlClient = mlClient;
    }

    public SignalResult generateSignal(UserProfile userProfile,
            GovernanceScore gov,
            FinancialScore fin,
            ValuationScore val,
            MarketScore mkt,
            List<RedFlag> redFlags) {

        // 1. Calculate weighted base score (Java calculation kept for dimension scores)
        double baseScore = (gov.getOverallScore() * GOVERNANCE_WEIGHT) +
                (fin.getOverallScore() * FINANCIAL_WEIGHT) +
                (val.getOverallScore() * VALUATION_WEIGHT) +
                (mkt.getOverallScore() * MARKET_WEIGHT);

        // 2. Adjust for User Profile
        String riskAppetite = normalizeRisk(userProfile.getRiskAppetite());
        double profileMatch = calculateProfileMatch(userProfile, gov, fin, val, mkt);
        double adjustedScore = baseScore;

        // Apply a continuous profile-fit nudge so risk profile visibly affects output.
        adjustedScore += (profileMatch - 70.0) * 0.45;
        if (profileMatch < 50)
            adjustedScore *= 0.82; // Penalty for mismatch
        else if (profileMatch > 80)
            adjustedScore *= 1.08; // Bonus for match

        // 3. Apply Penalties (Red Flags)
        int criticalFlags = 0;
        if (redFlags != null) {
            for (RedFlag flag : redFlags) {
                adjustedScore -= flag.getPenaltyScore();
                if ("critical".equalsIgnoreCase(flag.getSeverity()))
                    criticalFlags++;
            }
        }
        int warningsCount = countWarnings(gov, fin, val, mkt);

        // 4. Increase score dispersion so not everything collapses into HOLD
        double weakestDimension = minDimensionScore(gov, fin, val, mkt);
        int strongDimensions = strongDimensionCount(gov, fin, val, mkt);
        if (weakestDimension < 35) {
            adjustedScore -= (35 - weakestDimension) * 0.45;
        }
        if (strongDimensions >= 3) {
            adjustedScore += 4.0;
        }
        if (warningsCount >= 6) {
            adjustedScore -= 8.0;
        }

        // 5. Cap score
        adjustedScore = Math.min(100, Math.max(0, adjustedScore));

        // 6. Determine Signal using profile-aware thresholds
        double buyThreshold = buyThresholdForRisk(riskAppetite);
        double sellThreshold = sellThresholdForRisk(riskAppetite);
        double avoidThreshold = avoidThresholdForRisk(riskAppetite);

        String signal = "HOLD";
        boolean avoidDueToRisk = adjustedScore <= avoidThreshold
                || (warningsCount >= 7 && adjustedScore < 55 && "low".equalsIgnoreCase(riskAppetite));
        boolean buyByStrength = adjustedScore >= buyThreshold
                && strongDimensions >= 2
                && warningsCount <= 3;
        boolean sellByWeakness = adjustedScore <= sellThreshold
                || (warningsCount >= 5 && adjustedScore < 52)
                || (weakestDimension < 30 && adjustedScore < 58);
        if (criticalFlags > 0 || avoidDueToRisk) {
            signal = "AVOID";
        } else if (buyByStrength) {
            signal = "BUY";
        } else if (sellByWeakness) {
            signal = "SELL";
        }

        double confidence = confidenceForSignal(
                signal,
                adjustedScore,
                buyThreshold,
                sellThreshold,
                criticalFlags,
                warningsCount);
        String reasoning = "Mixed signals.";
        if ("AVOID".equals(signal)) {
            reasoning = criticalFlags > 0
                    ? "Critical red flags detected."
                    : "Risk and warning profile is too elevated for this portfolio setting.";
        } else if ("BUY".equals(signal)) {
            reasoning = "Strong cross-dimension score with portfolio fit.";
        } else if ("SELL".equals(signal)) {
            reasoning = "Weak cross-dimension score after risk and warning penalties.";
        }

        // Preserve Java-calibrated signal as baseline
        String javaSignal = signal;
        double javaConfidence = confidence;
        double javaAdjustedScore = adjustedScore;

        // 7. PYTHON SIGNAL as secondary opinion (do not always override)
        List<String> positives = new ArrayList<>();
        List<String> negatives = new ArrayList<>();

        try {
            Map<String, Object> scores = new HashMap<>();
            scores.put("governance", sanitize(gov.getOverallScore()));
            scores.put("financial", sanitize(fin.getOverallScore()));
            scores.put("valuation", sanitize(val.getOverallScore()));
            scores.put("market", sanitize(mkt.getOverallScore()));

            Map<String, Object> profileMap = new HashMap<>();
            profileMap.put("risk_appetite", userProfile.getRiskAppetite());
            profileMap.put("holding_period", userProfile.getHoldingPeriod());

            Map<String, Object> pySignal = mlClient.getSignal(scores, profileMap);
            if (pySignal != null) {
                String pySignalLabel = pySignal.containsKey("signal") ? String.valueOf(pySignal.get("signal")) : null;
                Double pyConfidence = asDouble(pySignal.get("confidence"));
                Double pyScore = asDouble(pySignal.get("score"));

                boolean trustedPySignal = pySignalLabel != null
                        && pyConfidence != null
                        && pyScore != null
                        && pyConfidence >= 72
                        && pyScore >= 0
                        && pyScore <= 100;

                if (trustedPySignal) {
                    signal = pySignalLabel;
                    confidence = pyConfidence;
                    adjustedScore = pyScore;
                } else {
                    signal = javaSignal;
                    confidence = javaConfidence;
                    adjustedScore = javaAdjustedScore;
                }

                if (pySignal.containsKey("reasoning")) {
                    List<String> reasons = (List<String>) pySignal.get("reasoning");
                    if (reasons != null && !reasons.isEmpty()) {
                        String pyReasoning = String.join(" ", reasons);
                        reasoning = trustedPySignal ? pyReasoning : (reasoning + " " + pyReasoning);
                    }
                }

                // Extract Lists from Python
                if (pySignal.containsKey("key_positives")) {
                    List<String> pyPos = (List<String>) pySignal.get("key_positives");
                    if (pyPos != null)
                        positives.addAll(pyPos);
                }
                if (pySignal.containsKey("key_negatives")) {
                    List<String> pyNeg = (List<String>) pySignal.get("key_negatives");
                    if (pyNeg != null)
                        negatives.addAll(pyNeg);
                }
            }
        } catch (Exception e) {
            reasoning = reasoning + " Python signal unavailable.";
            System.err.println("Failed to get Python signal, using Java fallback: " + e.getMessage());
        }

        // If lists empty (Python failed or didn't return them), use Java logic
        if (positives.isEmpty()) {
            positives = extractPositives(gov, fin, val, mkt);
        }
        if (negatives.isEmpty()) {
            negatives = extractNegatives(gov, fin, val, mkt, redFlags);
        }

        Map<String, Double> dimScores = new HashMap<>();
        dimScores.put("governance", gov.getOverallScore());
        dimScores.put("financial", fin.getOverallScore());
        dimScores.put("valuation", val.getOverallScore());
        dimScores.put("market", mkt.getOverallScore());

        return SignalResult.builder()
                .signal(signal)
                .confidence(confidence)
                .compositeScore(adjustedScore)
                .dimensionScores(dimScores)
                .signalReasoning(reasoning)
                .keyPositives(positives)
                .keyNegatives(negatives)
                .userProfileMatch(profileMatch)
                .redFlagsCount(redFlags == null ? 0 : redFlags.size())
                .warningsCount(warningsCount)
                .build();
    }

    private double calculateProfileMatch(UserProfile profile, GovernanceScore gov, FinancialScore fin,
            ValuationScore val, MarketScore mkt) {
        String risk = normalizeRisk(profile.getRiskAppetite());
        double match = "low".equals(risk) ? 64.0 : ("high".equals(risk) ? 76.0 : 70.0);
        Double vol = mkt.getVolatility1y();

        if ("low".equals(risk)) {
            match += gov.getOverallScore() >= 70 ? 12 : 0;
            if (vol != null && vol > 25)
                match -= 25;
            if (mkt.getMaxDrawdown() > 35)
                match -= 20;
            if (val.getOverallScore() < 55)
                match -= 12;
        } else if ("high".equals(risk)) {
            match += fin.getOverallScore() >= 65 ? 10 : 0;
            if (vol != null && vol < 18)
                match -= 8;
            if (fin.getRevenueCagr3y() != null && fin.getRevenueCagr3y() < 8)
                match -= 12;
        } else { // medium
            match += 6;
            if (vol != null && vol > 40)
                match -= 12;
            if (val.getOverallScore() < 45)
                match -= 8;
        }

        if (profile.getExpectedReturn() >= 22) {
            if (fin.getRevenueCagr3y() == null || fin.getRevenueCagr3y() < 12)
                match -= 20;
            else
                match += 6;
        } else if (profile.getExpectedReturn() <= 12 && val.getOverallScore() < 50) {
            match += 5;
        }

        if (profile.getHoldingPeriod() >= 10 && gov.getOverallScore() >= 70)
            match += 6;
        if (profile.getHoldingPeriod() <= 3 && vol != null && vol > 35)
            match -= 15;

        return Math.max(0, match);
    }

    private String normalizeRisk(String riskAppetite) {
        if (riskAppetite == null) {
            return "medium";
        }
        String normalized = riskAppetite.trim().toLowerCase();
        if ("low".equals(normalized) || "high".equals(normalized)) {
            return normalized;
        }
        return "medium";
    }

    private double buyThresholdForRisk(String risk) {
        if ("low".equalsIgnoreCase(risk))
            return 78;
        if ("high".equalsIgnoreCase(risk))
            return 63;
        return 70;
    }

    private double sellThresholdForRisk(String risk) {
        if ("low".equalsIgnoreCase(risk))
            return 45;
        if ("high".equalsIgnoreCase(risk))
            return 35;
        return 42;
    }

    private double avoidThresholdForRisk(String risk) {
        if ("low".equalsIgnoreCase(risk))
            return 28;
        if ("high".equalsIgnoreCase(risk))
            return 20;
        return 24;
    }

    private double minDimensionScore(GovernanceScore gov, FinancialScore fin, ValuationScore val, MarketScore mkt) {
        return Math.min(
                Math.min(gov.getOverallScore(), fin.getOverallScore()),
                Math.min(val.getOverallScore(), mkt.getOverallScore()));
    }

    private int strongDimensionCount(GovernanceScore gov, FinancialScore fin, ValuationScore val, MarketScore mkt) {
        int count = 0;
        if (gov.getOverallScore() >= 70)
            count++;
        if (fin.getOverallScore() >= 70)
            count++;
        if (val.getOverallScore() >= 70)
            count++;
        if (mkt.getOverallScore() >= 70)
            count++;
        return count;
    }

    private double confidenceForSignal(String signal,
            double adjustedScore,
            double buyThreshold,
            double sellThreshold,
            int criticalFlags,
            int warningsCount) {
        if ("AVOID".equalsIgnoreCase(signal)) {
            return Math.min(97, 82 + criticalFlags * 4 + Math.max(0, warningsCount - 4));
        }
        if ("BUY".equalsIgnoreCase(signal)) {
            return Math.min(95, 60 + (adjustedScore - buyThreshold) * 1.3);
        }
        if ("SELL".equalsIgnoreCase(signal)) {
            return Math.min(95, 60 + (sellThreshold - adjustedScore) * 1.4);
        }
        // HOLD confidence rises as score sits farther away from edges.
        double midpoint = (buyThreshold + sellThreshold) / 2.0;
        return Math.min(85, 52 + Math.abs(adjustedScore - midpoint) * 0.7);
    }

    private Double asDouble(Object value) {
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        if (value instanceof String text) {
            try {
                return Double.parseDouble(text);
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private List<String> extractPositives(GovernanceScore gov, FinancialScore fin, ValuationScore val,
            MarketScore mkt) {
        List<String> pos = new ArrayList<>();
        if (gov.getPromoterHolding() > 50)
            pos.add(String.format("Strong promoter holding: %.1f%%", gov.getPromoterHolding()));
        if (gov.getPledgeRatio() == 0)
            pos.add("No promoter pledge");
        if (fin.getRoceCurrent() != null && fin.getRoceCurrent() > 18)
            pos.add(String.format("High ROCE: %.1f%%", fin.getRoceCurrent()));
        if (fin.getRevenueCagr5y() != null && fin.getRevenueCagr5y() > 15)
            pos.add(String.format("Strong growth: %.1f%% revenue CAGR (5Y)", fin.getRevenueCagr5y()));
        if ("Undervalued".equalsIgnoreCase(val.getPeZone()))
            pos.add("Trading at attractive valuations");
        if ("low".equalsIgnoreCase(mkt.getVolatilityRegime()))
            pos.add("Low volatility stock");

        // Cap at 6
        return pos.subList(0, Math.min(pos.size(), 6));
    }

    private List<String> extractNegatives(GovernanceScore gov, FinancialScore fin, ValuationScore val, MarketScore mkt,
            List<RedFlag> redFlags) {
        List<String> neg = new ArrayList<>();

        // Add top 2 warnings from each dimension
        if (gov.getWarnings() != null)
            neg.addAll(gov.getWarnings().stream().limit(2).toList());
        if (fin.getWarnings() != null)
            neg.addAll(fin.getWarnings().stream().limit(2).toList());
        if (val.getWarnings() != null)
            neg.addAll(val.getWarnings().stream().limit(2).toList());
        if (mkt.getWarnings() != null)
            neg.addAll(mkt.getWarnings().stream().limit(2).toList());

        // Add Red Flags
        if (redFlags != null) {
            for (RedFlag f : redFlags)
                neg.add("Red Flag: " + f.getDescription());
        }

        // Specific checks if not already covered
        if ("Very Expensive".equalsIgnoreCase(val.getPeZone()))
            neg.add("Valuation appears stretched");
        if (fin.getRevenueCagr3y() != null && fin.getRevenueCagr3y() < 5)
            neg.add("Sluggish revenue growth (< 5%)");

        // Cap at 8
        return neg.subList(0, Math.min(neg.size(), 8));
    }

    private int countWarnings(GovernanceScore gov, FinancialScore fin, ValuationScore val, MarketScore mkt) {
        int count = 0;
        if (gov.getWarnings() != null)
            count += gov.getWarnings().size();
        if (fin.getWarnings() != null)
            count += fin.getWarnings().size();
        if (val.getWarnings() != null)
            count += val.getWarnings().size();
        if (mkt.getWarnings() != null)
            count += mkt.getWarnings().size();
        return count;
    }

    private double sanitize(Double val) {
        if (val == null || Double.isNaN(val) || Double.isInfinite(val))
            return 0.0;
        return val;
    }
}
