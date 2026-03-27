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
public class SentimentContext {
    private double overallScore; // 0-100
    private String overallLabel;

    // Component scores in range [-1, 1]
    private double internalSentiment;
    private double localMarketSentiment;
    private double usMarketSentiment;
    private double geopoliticsSentiment;

    private boolean usExportExposure;
    private double usExportExposureScore; // 0-1

    // Applied to forecast: +0.05 means +5%
    private double forecastAdjustmentPct;
    private String forecastAdjustmentReason;

    private List<String> keyDrivers;
    private Map<String, Object> indicators;
}
