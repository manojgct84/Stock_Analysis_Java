package com.example.stockanalysis.controller;

import com.example.stockanalysis.model.UserProfile; // Assuming this exists
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/analysis")
@RequiredArgsConstructor
public class AnalysisController {

    private final com.example.stockanalysis.service.StockAnalysisService stockAnalysisService;
    private final com.example.stockanalysis.service.MarketDataService marketDataService;
    private final com.example.stockanalysis.service.TechnicalIndicatorService technicalIndicatorService;

    @GetMapping("/{symbol}")
    public org.springframework.http.ResponseEntity<?> analyzeStock(
            @PathVariable String symbol,
            @RequestParam(defaultValue = "15") double expectedReturn,
            @RequestParam(defaultValue = "medium") String riskAppetite,
            @RequestParam(defaultValue = "5") int holdingPeriod,
            @RequestParam(defaultValue = "Any") String marketCapPreference,
            @RequestParam(defaultValue = "false") boolean includeML) {
        try {
            UserProfile profile = UserProfile.builder()
                    .expectedReturn(expectedReturn)
                    .riskAppetite(riskAppetite)
                    .holdingPeriod(holdingPeriod)
                    .marketCapPreference(marketCapPreference)
                    .build();

            return org.springframework.http.ResponseEntity
                    .ok(stockAnalysisService.analyzeStock(symbol.toUpperCase(), profile, includeML));
        } catch (Exception e) {
            e.printStackTrace();
            java.io.StringWriter sw = new java.io.StringWriter();
            java.io.PrintWriter pw = new java.io.PrintWriter(sw);
            e.printStackTrace(pw);
            return org.springframework.http.ResponseEntity.status(500)
                    .body("Error: " + e.getMessage() + "\nStack: " + sw.toString());
        }
    }

    @GetMapping("/{symbol}/fundamentals")
    public Map<String, Object> getFundamentals(@PathVariable String symbol) {
        return marketDataService.getFundamentals(symbol.toUpperCase());
    }

    @GetMapping("/{symbol}/indicators")
    public Map<String, Object> getIndicators(@PathVariable String symbol) {
        var history = marketDataService.getPriceHistory(symbol.toUpperCase(), 2); // 2 years enough for moving averages
        return technicalIndicatorService.calculateIndicators(history);
    }
}
