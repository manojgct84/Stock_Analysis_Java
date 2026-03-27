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
public class ExplainabilityReport {
    private String summary;
    private String signalExplanation;
    private List<String> whyNotBuy; // Mandatory warnings
    private List<String> keyPositives; // For bullet points
    private List<String> keyNegatives; // For bullet points
    private Map<String, String> dimensionBreakdown; // Text explanation for each dimension
    private Map<String, Double> featureImportance; // Optional for ML
}
