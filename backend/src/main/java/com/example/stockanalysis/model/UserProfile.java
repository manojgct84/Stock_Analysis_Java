package com.example.stockanalysis.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserProfile {
    private double expectedReturn; // CAGR %
    private String riskAppetite; // "low", "medium", "high"
    private int holdingPeriod; // Years
    private String marketCapPreference; // "Large Cap", "Mid Cap", "Small Cap", "Any"
}
