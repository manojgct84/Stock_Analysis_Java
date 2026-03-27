package com.example.stockanalysis.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GovernanceScore {
    private double overallScore;
    private int yearsListed;
    private double promoterHolding;
    private String promoterHoldingTrend;
    private double pledgeRatio;
    private String pledgeTrend;
    private double dividendConsistency;
    private String auditorStability;
    private String relatedPartyRisk;
    private Map<String, Object> details;
    private List<String> warnings;
    private List<String> redFlags;
}
