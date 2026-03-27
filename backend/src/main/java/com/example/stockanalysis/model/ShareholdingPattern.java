package com.example.stockanalysis.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.time.LocalDate;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ShareholdingPattern {
    private LocalDate date;
    private Double promoterHolding;
    private Double promoterPledge;
    private Double fiiHolding;
    private Double diiHolding;
    private Double publicHolding;
}
