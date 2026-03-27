package com.example.stockanalysis.service;

import com.example.stockanalysis.model.AnalysisResult;
import com.example.stockanalysis.model.OHLCV;
import org.springframework.stereotype.Service;
import org.ta4j.core.BarSeries;
import org.ta4j.core.BaseBarSeriesBuilder;
import org.ta4j.core.indicators.MMAIndicator;
import org.ta4j.core.indicators.RSIIndicator;
import org.ta4j.core.indicators.SMAIndicator;
import org.ta4j.core.indicators.helpers.ClosePriceIndicator;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class TechnicalAnalysisService {

    public AnalysisResult analyze(String symbol, List<OHLCV> history) {
        if (history == null || history.isEmpty()) {
            com.example.stockanalysis.model.SignalResult emptySignal = com.example.stockanalysis.model.SignalResult
                    .builder()
                    .signal("Unknown")
                    .confidence(0.0)
                    .signalReasoning("Insufficient data for analysis.")
                    .build();

            return AnalysisResult.builder()
                    .symbol(symbol)
                    .overallScore(0)
                    .signal(emptySignal)
                    .build();
        }

        // 1. Convert to BarSeries
        BarSeries series = new BaseBarSeriesBuilder().withName(symbol).build();
        for (OHLCV item : history) {
            ZonedDateTime zdt = item.getDate().atStartOfDay(ZoneId.of("Asia/Kolkata"));
            series.addBar(zdt, item.getOpen(), item.getHigh(), item.getLow(), item.getClose(), item.getVolume());
        }

        ClosePriceIndicator closePrice = new ClosePriceIndicator(series);

        // 2. Calculate Indicators
        RSIIndicator rsi = new RSIIndicator(closePrice, 14);
        SMAIndicator sma50 = new SMAIndicator(closePrice, 50);
        SMAIndicator sma200 = new SMAIndicator(closePrice, 200);
        MMAIndicator macd = new MMAIndicator(closePrice, 12); // Using MMA as simple proxy or use MACDIndicator

        // Get latest values
        int endIndex = series.getEndIndex();
        double currentRsi = rsi.getValue(endIndex).doubleValue();
        double currentClose = closePrice.getValue(endIndex).doubleValue();
        double valSma50 = sma50.getValue(endIndex).doubleValue();
        double valSma200 = sma200.getValue(endIndex).doubleValue();

        // 3. Compute Scores
        double momentumScore = calculateMomentumScore(currentRsi);
        double trendScore = calculateTrendScore(currentClose, valSma50, valSma200);
        double volatilityScore = 70.0; // Stub: Calculate using StdDev if needed

        double overallScore = (momentumScore * 0.4) + (trendScore * 0.4) + (volatilityScore * 0.2);

        // 4. Determine Signal
        String signal = "HOLD";
        if (overallScore > 65)
            signal = "BUY";
        else if (overallScore < 35)
            signal = "SELL";

        String confidence = "MEDIUM";
        if (overallScore > 80 || overallScore < 20)
            confidence = "HIGH";

        // 5. Generate Summary
        String summary = String.format("RSI is %.1f. Price is %s 200 SMA. Trend is %s.",
                currentRsi,
                currentClose > valSma200 ? "above" : "below",
                currentClose > valSma50 ? "bullish" : "bearish");

        Map<String, Double> dimensionScores = new HashMap<>();
        dimensionScores.put("Momentum", momentumScore);
        dimensionScores.put("Trend", trendScore);
        dimensionScores.put("Volatility", volatilityScore);

        com.example.stockanalysis.model.SignalResult signalResult = com.example.stockanalysis.model.SignalResult
                .builder()
                .signal(signal)
                .confidence(confidence.equals("HIGH") ? 90.0 : 50.0)
                .compositeScore(overallScore)
                .dimensionScores(dimensionScores)
                .signalReasoning(summary)
                .build();

        return AnalysisResult.builder()
                .symbol(symbol)
                .overallScore(overallScore)
                .signal(signalResult)
                .build();
    }

    private double calculateMomentumScore(double rsi) {
        if (rsi > 70)
            return 40.0; // Overbought
        if (rsi < 30)
            return 80.0; // Oversold (Buy opportunity)
        if (rsi > 50)
            return 60.0; // Bullish
        return 40.0; // Bearish
    }

    private double calculateTrendScore(double close, double sma50, double sma200) {
        double score = 50.0;
        if (close > sma50)
            score += 20;
        if (close > sma200)
            score += 30;
        if (sma50 > sma200)
            score += 10; // Golden Cross alignment
        return Math.min(100, score);
    }
}
