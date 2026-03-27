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
public class FinancialScore {
    private double overallScore;
    private Double revenueCagr3y;
    private Double revenueCagr5y;
    private Double revenueCagr10y;
    private Double patCagr3y;
    private Double patCagr5y;
    private Double roceCurrent;
    private Double roaCurrent;
    private Double roceAvg5y;
    private double roceConsistency;
    private Double fcfYield;
    private double earningsQuality;
    private Double debtToEquity;
    private String marginTrend;
    private Map<String, Object> details;
    private List<String> warnings;
    private List<String> redFlags;
    private boolean investable;
    private List<String> investableReasons;
}
