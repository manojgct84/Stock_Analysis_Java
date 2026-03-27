package com.example.stockanalysis.controller;

import com.example.stockanalysis.model.Stock;
import com.example.stockanalysis.service.MarketDataService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/market-data")
public class MarketDataController {

    @Autowired
    private MarketDataService marketDataService;

    @GetMapping("/search")
    public List<Stock> search(@RequestParam String query,
            @RequestParam(defaultValue = "Any") String marketCap) {
        return marketDataService.searchStocks(query, marketCap);
    }

    @GetMapping("/etfs")
    public List<Stock> searchEtfs(@RequestParam(defaultValue = "") String query) {
        return marketDataService.searchEtfs(query);
    }

    @GetMapping("/history")
    public List<com.example.stockanalysis.model.OHLCV> getHistory(@RequestParam String symbol,
            @RequestParam(defaultValue = "1") int years) {
        return marketDataService.getPriceHistory(symbol, years);
    }

    @GetMapping("/indices")
    public java.util.Map<String, Object> getGlobalIndices() {
        return marketDataService.getGlobalIndicesSnapshot();
    }

    @GetMapping("/available-indices")
    public List<java.util.Map<String, String>> getAvailableIndices() {
        return marketDataService.getAvailableIndices();
    }
}
