package com.example.stockanalysis.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BuffettRuleResult {
    private String name;
    private String category;
    private Boolean passed;
    private String valueDisplay;
    private String threshold;
    private String notes;
    private boolean countsForScore;
    private int weight;
}
