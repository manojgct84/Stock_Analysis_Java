package com.example.stockanalysis.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ForecastResult {
    private String symbol;
    private List<Double> forecast;
    @com.fasterxml.jackson.annotation.JsonAlias("lower_bound")
    private List<Double> lowerBound;
    @com.fasterxml.jackson.annotation.JsonAlias("upper_bound")
    private List<Double> upperBound;
    private String error;
    @com.fasterxml.jackson.annotation.JsonProperty("sentiment_adjustment")
    private java.util.Map<String, Object> sentimentAdjustment;
}
