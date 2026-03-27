package com.example.stockanalysis.service;

import com.example.stockanalysis.model.MarketScore;
import com.example.stockanalysis.model.OHLCV;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class MarketService {

    private static final double MAX_DD_THRESHOLD = 50.0;

    public MarketScore analyze(String symbol, List<OHLCV> history, List<OHLCV> benchmarkHistory) {
        List<String> warnings = new ArrayList<>();
        Map<String, Object> details = new HashMap<>();

        if (history == null || history.size() < 30) {
            return emptyResult();
        }

        // Avoid mutating/unmodifiable input lists.
        List<OHLCV> sortedHistory = new ArrayList<>(history);
        List<OHLCV> sortedBenchmarkHistory = benchmarkHistory == null ? null : new ArrayList<>(benchmarkHistory);

        // Sort by date
        sortedHistory.sort((a, b) -> a.getDate().compareTo(b.getDate()));
        if (sortedBenchmarkHistory != null) {
            sortedBenchmarkHistory.sort((a, b) -> a.getDate().compareTo(b.getDate()));
        }

        List<Double> closes = sortedHistory.stream().map(OHLCV::getClose).collect(Collectors.toList());

        // 1. Drawdown
        double maxDrawdown = calculateMaxDrawdown(closes);
        details.put("max_drawdown", maxDrawdown);
        if (maxDrawdown > MAX_DD_THRESHOLD) {
            warnings.add(String.format("Large drawdown: %.1f%%", maxDrawdown));
        }

        // 2. Volatility (Annualized)
        double vol1y = calculateVolatility(closes, 252);
        details.put("volatility_1y", vol1y);
        String volRegime = vol1y > 40 ? "high" : (vol1y > 20 ? "medium" : "low");
        if ("high".equals(volRegime)) {
            warnings.add(String.format("High volatility: %.1f%%", vol1y));
        }

        // 3. Beta (Need benchmark)
        Double beta = null;
        if (sortedBenchmarkHistory != null && !sortedBenchmarkHistory.isEmpty()) {
            beta = calculateBeta(sortedHistory, sortedBenchmarkHistory);
            details.put("beta", beta);
            if (beta != null && beta > 1.5) {
                warnings.add(String.format("High beta: %.2f", beta));
            }
        }

        // 4. Relative Performance
        Double vsNifty1y = calculateRelativePerformance(sortedHistory, sortedBenchmarkHistory, 1);

        // 5. Trend
        String trend30d = "neutral";
        if (sortedHistory.size() >= 30) {
            double curr = closes.get(closes.size() - 1);
            double prev = closes.get(closes.size() - 30);
            if (curr > prev * 1.05)
                trend30d = "bullish";
            else if (curr < prev * 0.95)
                trend30d = "bearish";
        }

        // Score Calculation (Simplified)
        double ddScore = maxDrawdown <= 20 ? 90 : (maxDrawdown <= 50 ? 55 : 20);
        double volScore = vol1y <= 30 ? 75 : 40;
        double betaScore = (beta == null || beta <= 1.2) ? 70 : 40;
        double overallScore = (ddScore + volScore + betaScore) / 3.0;

        return MarketScore.builder()
                .overallScore(overallScore)
                .maxDrawdown(maxDrawdown)
                .volatility1y(vol1y)
                .beta(beta)
                .vsNifty1y(vsNifty1y)
                .volatilityRegime(volRegime)
                .trend30d(trend30d)
                .details(details)
                .warnings(warnings)
                .build();
    }

    private MarketScore emptyResult() {
        return MarketScore.builder().overallScore(50).maxDrawdown(0)
                .warnings(Collections.singletonList("Insufficient data")).build();
    }

    private double calculateMaxDrawdown(List<Double> prices) {
        double maxDd = 0;
        double peak = prices.get(0);
        for (Double p : prices) {
            if (p > peak)
                peak = p;
            double dd = (peak - p) / peak * 100;
            if (dd > maxDd)
                maxDd = dd;
        }
        return maxDd;
    }

    private double calculateVolatility(List<Double> prices, int lookback) {
        if (prices.size() < 2)
            return 0;
        int start = Math.max(0, prices.size() - lookback);
        List<Double> subset = prices.subList(start, prices.size());

        List<Double> returns = new ArrayList<>();
        for (int i = 1; i < subset.size(); i++) {
            returns.add(Math.log(subset.get(i) / subset.get(i - 1)));
        }

        double mean = returns.stream().mapToDouble(d -> d).average().orElse(0.0);
        double variance = returns.stream().mapToDouble(d -> Math.pow(d - mean, 2)).sum() / returns.size();
        return Math.sqrt(variance) * Math.sqrt(252) * 100; // Annualized
    }

    private Double calculateBeta(List<OHLCV> stock, List<OHLCV> benchmark) {
        // Simplified alignment by date (assuming no missing dates for now, real prod
        // code needs strict alignment)
        // This is a placeholder for the complex covariance calculation
        // For MVP, we can return a default or simple ratio of volatilities *
        // correlation
        return 1.0; // Placeholder
    }

    private Double calculateRelativePerformance(List<OHLCV> stock, List<OHLCV> benchmark, int years) {
        if (stock.isEmpty() || benchmark == null || benchmark.isEmpty())
            return null;
        // Logic to compare annual returns
        return 0.0; // Placeholder
    }
}
