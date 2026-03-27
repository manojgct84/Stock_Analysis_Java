package com.example.stockanalysis.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Stock {
    private String symbol;
    private String name;
    private String exchange; // NSE, BSE
    private String sector;
    private String category;
    private String issuer;
    private String instrumentType;
    private String isin;
    private String listingDate;
    private String nav;

    public Stock(String symbol, String name, String exchange, String sector) {
        this.symbol = symbol;
        this.name = name;
        this.exchange = exchange;
        this.sector = sector;
    }
}
