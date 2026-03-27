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
public class BuffettChecklistResult {
    private int score;
    private int totalPoints;
    private boolean approved;
    private List<BuffettRuleResult> rules;
}
