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
public class ValuationScore {
    private double overallScore;
    private Double peRatio;
    private Double pbRatio;
    private Double evEbitda; // Estimated or calculated
    private Double pegRatio;
    private String peZone; // Undervalued/Fair/Overvalued
    private double historicalPePercentile;
    private Map<String, Object> details;
    private List<String> warnings;
    private List<String> redFlags; // e.g. PE > 100
}
