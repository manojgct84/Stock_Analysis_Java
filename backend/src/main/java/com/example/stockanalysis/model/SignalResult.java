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
public class SignalResult {
    private String signal; // BUY, HOLD, AVOID, SELL
    private double confidence; // 0-100
    private double compositeScore;
    private Map<String, Double> dimensionScores;
    private String signalReasoning;
    private List<String> keyPositives;
    private List<String> keyNegatives;
    private double userProfileMatch; // 0-100
    private int redFlagsCount;
    private int warningsCount;
}
