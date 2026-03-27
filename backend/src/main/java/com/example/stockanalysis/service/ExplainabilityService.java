package com.example.stockanalysis.service;

import com.example.stockanalysis.model.*;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class ExplainabilityService {

    public ExplainabilityReport generateExplanation(SignalResult signalResult,
            UserProfile userProfile,
            GovernanceScore gov,
            FinancialScore fin,
            ValuationScore val,
            MarketScore mkt,
            List<RedFlag> redFlags) {

        // 1. Generate "Why NOT to Buy" (Mandatory)
        List<String> whyNotBuy = generateWhyNotBuy(userProfile, gov, fin, val, mkt, signalResult, redFlags);

        // 2. Generate Summary
        String summary = String.format("Based on %s risk profile, %s is rated %s with a composite score of %.0f/100.",
                userProfile.getRiskAppetite(), "Stock", signalResult.getSignal(), signalResult.getCompositeScore());

        // 3. Signal Explanation
        String signalExplanation = signalResult.getSignalReasoning();

        // 4. Dimension Breakdown
        Map<String, String> dimensionBreakdown = new HashMap<>();
        dimensionBreakdown.put("governance", explainGovernance(gov));
        dimensionBreakdown.put("financial", explainFinancial(fin));
        dimensionBreakdown.put("valuation", explainValuation(val));
        dimensionBreakdown.put("market", explainMarket(mkt));

        return ExplainabilityReport.builder()
                .summary(summary)
                .signalExplanation(signalExplanation)
                .whyNotBuy(whyNotBuy)
                .keyPositives(signalResult.getKeyPositives())
                .keyNegatives(signalResult.getKeyNegatives())
                .dimensionBreakdown(dimensionBreakdown)
                .featureImportance(new HashMap<>()) // Placeholder for ML features
                .build();
    }

    private List<String> generateWhyNotBuy(UserProfile profile, GovernanceScore gov, FinancialScore fin,
            ValuationScore val, MarketScore mkt, SignalResult result, List<RedFlag> redFlags) {
        List<String> reasons = new ArrayList<>();

        // Profile Mismatch
        if ("low".equalsIgnoreCase(profile.getRiskAppetite()) && mkt.getVolatility1y() != null
                && mkt.getVolatility1y() > 30) {
            reasons.add("High volatility mismatch for Low Risk profile.");
        }

        // Return Gap
        if (profile.getExpectedReturn() > 20 && fin.getRevenueCagr3y() != null && fin.getRevenueCagr3y() < 15) {
            reasons.add("Growth may be too slow to meet >20% return target.");
        }

        // Valuation Risks
        if (val.getPeRatio() != null && val.getPeRatio() > 50) {
            reasons.add("Valuation is very expensive (PE > 50). Margin of safety is low.");
        }

        // Financial Risks
        if (fin.getDebtToEquity() != null && fin.getDebtToEquity() > 1.5) {
            reasons.add("High leverage (D/E > 1.5) increases insolvency risk.");
        }
        if (fin.getRoceCurrent() != null && fin.getRoceCurrent() < 10) {
            reasons.add("Capital allocation is inefficient (ROCE < 10%).");
        }

        // Red Flags
        if (redFlags != null) {
            for (RedFlag f : redFlags) {
                reasons.add("⚠️ " + f.getFlagType().toUpperCase() + ": " + f.getDescription());
            }
        }

        if (reasons.isEmpty() && !"BUY".equals(result.getSignal())) {
            reasons.add("Overall score is insufficient for a confident BUY rating.");
        }

        return reasons;
    }

    private String explainGovernance(GovernanceScore gov) {
        if (gov.getOverallScore() > 70)
            return "Governance is strong and promoter interests align with shareholders.";
        if (gov.getOverallScore() < 40)
            return "Governance concerns exist (pledging, stake reduction, or low holding).";
        return "Governance is average.";
    }

    private String explainFinancial(FinancialScore fin) {
        if (fin.getOverallScore() > 70)
            return "Financials are robust with healthy growth and profitability.";
        return "Financial performance is mixed or weak.";
    }

    private String explainValuation(ValuationScore val) {
        if (val.getPeZone().equals("Undervalued"))
            return "Stock appears undervalued relative to earnings.";
        if (val.getPeZone().equals("Very Expensive"))
            return "Stock is trading at a premium valuation.";
        return "Valuation is fair.";
    }

    private String explainMarket(MarketScore mkt) {
        if (mkt.getOverallScore() < 40)
            return "Market sentiment is bearish or high risk (volatility/drawdown).";
        return "Market behavior is neutral to positive.";
    }
}
