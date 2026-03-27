package com.example.stockanalysis.model;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDate;

@Entity
@Table(name = "stock_financials", indexes = {
        @Index(name = "idx_fin_symbol_date", columnList = "symbol, date", unique = true)
})
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class StockFinancials {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String symbol;

    @Column(nullable = false)
    private LocalDate date;

    // Core Metrics
    private Double revenue;
    private Double netProfit;
    private Double totalAssets;
    private Double totalLiabilities;
    private Double netWorth;
    private Double operatingCashFlow;

    // Ratios
    private Double roce;
    private Double roe;
    private Double debtToEquity;

    private String source;
    private java.time.LocalDateTime updatedAt;
}
