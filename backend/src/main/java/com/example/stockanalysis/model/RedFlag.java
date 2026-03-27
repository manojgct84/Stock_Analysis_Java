package com.example.stockanalysis.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.time.LocalDate;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RedFlag {
    private String flagType;
    private String severity;
    private String description;
    private LocalDate dataDate;
    private Map<String, Object> details;
    private String actionRequired;
    private int penaltyScore;
}
