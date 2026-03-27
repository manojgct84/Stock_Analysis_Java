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
public class MarketScore {
    private double overallScore;
    private double maxDrawdown;
    private Double avgRecoveryMonths;
    private Double volatility1y;
    private Double volatility3y;
    private Double beta;
    private Double sharpeRatio;
    private Double vsNifty1y;
    private Double vsNifty3y;
    private Double vsNifty5y;
    private String volatilityRegime;
    private String trend30d;
    private Map<String, Object> details;
    private List<String> warnings;
}
