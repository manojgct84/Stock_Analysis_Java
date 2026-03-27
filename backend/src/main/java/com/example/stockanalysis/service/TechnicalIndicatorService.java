package com.example.stockanalysis.service;

import com.example.stockanalysis.model.OHLCV;
import org.springframework.stereotype.Service;
import org.ta4j.core.BarSeries;
import org.ta4j.core.BaseBarSeriesBuilder;
import org.ta4j.core.indicators.EMAIndicator;
import org.ta4j.core.indicators.MACDIndicator;
import org.ta4j.core.indicators.RSIIndicator;
import org.ta4j.core.indicators.SMAIndicator;
import org.ta4j.core.indicators.bollinger.BollingerBandsLowerIndicator;
import org.ta4j.core.indicators.bollinger.BollingerBandsMiddleIndicator;
import org.ta4j.core.indicators.bollinger.BollingerBandsUpperIndicator;
import org.ta4j.core.indicators.helpers.ClosePriceIndicator;
import org.ta4j.core.indicators.statistics.StandardDeviationIndicator;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class TechnicalIndicatorService {

    public Map<String, Object> calculateIndicators(List<OHLCV> history) {
        if (history == null || history.isEmpty()) {
            return new HashMap<>();
        }

        // 1. Build BarSeries
        BarSeries series = new BaseBarSeriesBuilder().withName("Stock").build();
        for (OHLCV ohlcv : history) {
            ZonedDateTime zdt = ohlcv.getDate().atStartOfDay(ZoneId.of("Asia/Kolkata"));
            series.addBar(zdt, ohlcv.getOpen(), ohlcv.getHigh(), ohlcv.getLow(), ohlcv.getClose(), ohlcv.getVolume());
        }

        ClosePriceIndicator closePrice = new ClosePriceIndicator(series);

        // 2. Indicators
        // RSI (14)
        RSIIndicator rsi = new RSIIndicator(closePrice, 14);

        // MACD (12, 26)
        MACDIndicator macd = new MACDIndicator(closePrice, 12, 26);
        EMAIndicator macdSignal = new EMAIndicator(macd, 9);

        // SMA (50, 200)
        SMAIndicator sma20 = new SMAIndicator(closePrice, 20); // Added SMA 20
        SMAIndicator sma50 = new SMAIndicator(closePrice, 50);
        SMAIndicator sma200 = new SMAIndicator(closePrice, 200);

        // EMA (20)
        EMAIndicator ema20 = new EMAIndicator(closePrice, 20);

        // Bollinger Bands (20, 2)
        BollingerBandsMiddleIndicator bbMiddle = new BollingerBandsMiddleIndicator(sma20); // SMA 20
        StandardDeviationIndicator sd = new StandardDeviationIndicator(closePrice, 20);
        BollingerBandsUpperIndicator bbUpper = new BollingerBandsUpperIndicator(bbMiddle, sd, series.numOf(2));
        BollingerBandsLowerIndicator bbLower = new BollingerBandsLowerIndicator(bbMiddle, sd, series.numOf(2));

        // 3. Get latest values
        int endIndex = series.getEndIndex();
        Map<String, Object> results = new LinkedHashMap<>();

        results.put("rsi_14", rsi.getValue(endIndex).doubleValue());

        results.put("macd", macd.getValue(endIndex).doubleValue());
        results.put("macd_signal", macdSignal.getValue(endIndex).doubleValue());
        results.put("macd_hist", macd.getValue(endIndex).minus(macdSignal.getValue(endIndex)).doubleValue());

        results.put("sma_50", sma50.getValue(endIndex).doubleValue());
        results.put("sma_200", sma200.getValue(endIndex).doubleValue());
        results.put("ema_20", ema20.getValue(endIndex).doubleValue());

        results.put("bb_upper", bbUpper.getValue(endIndex).doubleValue());
        results.put("bb_middle", bbMiddle.getValue(endIndex).doubleValue());
        results.put("bb_lower", bbLower.getValue(endIndex).doubleValue());

        // Trend Analysis
        String trend = "NEUTRAL";
        double price = closePrice.getValue(endIndex).doubleValue();
        double sma200Val = sma200.getValue(endIndex).doubleValue();
        double sma50Val = sma50.getValue(endIndex).doubleValue();

        if (price > sma200Val && sma50Val > sma200Val) {
            trend = "BULLISH";
        } else if (price < sma200Val && sma50Val < sma200Val) {
            trend = "BEARISH";
        }
        results.put("trend", trend);

        return results;
    }
}
