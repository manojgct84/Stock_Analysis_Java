package com.example.stockanalysis.service;

import com.example.stockanalysis.model.ForecastResult;
import com.example.stockanalysis.model.OHLCV;
import com.example.stockanalysis.model.SentimentContext;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class SentimentContextService {

    private final MarketDataService marketDataService;

    private static final double MAX_FORECAST_ADJUSTMENT = 0.12; // +/-12%
    private static final double DRAWDOWN_THRESHOLD_PCT = -5.0;
    private static final double DRAWDOWN_RECOVERY_PCT = -2.0;
    private static final int DRAWDOWN_LOOKBACK_DAYS = 20;

    public SentimentContext analyze(String symbol,
                                    Map<String, Object> stockInfo,
                                    List<OHLCV> stockHistory,
                                    List<OHLCV> niftyHistory,
                                    Map<String, Object> eventSignals) {

        boolean bankingStock = isBankingStock(symbol, stockInfo);
        List<OHLCV> bankNifty = bankingStock ? marketDataService.getPriceHistory("^NSEBANK", 5) : List.of();

        // Use broader history so drawdown events can be analyzed with historical market context.
        List<OHLCV> spx = marketDataService.getPriceHistory("^GSPC", 5);
        List<OHLCV> nasdaq = marketDataService.getPriceHistory("^IXIC", 5);
        List<OHLCV> dow = marketDataService.getPriceHistory("^DJI", 5);
        List<OHLCV> vix = marketDataService.getPriceHistory("^VIX", 5);

        Double stockRet30 = calculateReturn(stockHistory, 30);
        Double stockRet90 = calculateReturn(stockHistory, 90);
        Double niftyRet30 = calculateReturn(niftyHistory, 30);
        Double niftyRet90 = calculateReturn(niftyHistory, 90);

        Double spxRet30 = calculateReturn(spx, 30);
        Double nasdaqRet30 = calculateReturn(nasdaq, 30);
        Double dowRet30 = calculateReturn(dow, 30);
        Double vixRet30 = calculateReturn(vix, 30);
        Double vixCurrent = getLatestClose(vix);
        Double bankNiftyRet30 = calculateReturn(bankNifty, 30);

        double internalSentiment = calculateInternalSentiment(stockRet30, stockRet90, stockHistory);
        double localSentiment = calculateLocalSentiment(niftyRet30, niftyRet90);
        double geopoliticsSentiment = calculateGeopoliticsSentiment(vixCurrent, vixRet30);
        double usSentiment = calculateUsSentiment(spxRet30, nasdaqRet30, dowRet30, geopoliticsSentiment);
        DrawdownContext drawdownContext = analyzeDrawdownContext(
                stockHistory,
                niftyHistory,
                spx,
                nasdaq,
                dow,
                vix,
                bankNifty,
                bankingStock
        );

        double currentSentimentComposite = clamp(
                0.40 * internalSentiment + 0.25 * localSentiment + 0.20 * usSentiment + 0.15 * geopoliticsSentiment,
                -1.0,
                1.0
        );

        double exportExposureScore = detectUsExportExposure(stockInfo);
        boolean usExportExposure = exportExposureScore >= 0.30;
        EventIngestionContext liveEvents = buildEventIngestionContext(eventSignals);
        double eventShockPenalty = clamp(drawdownContext.governanceShockEvents() * 0.04, 0.0, 0.16);
        double resilienceBonus = (drawdownContext.stockSpecificResilienceScore() - 0.5) * 0.06;
        double liveEventPenalty = liveEvents.riskScore() * 0.14;
        double liveRegulatoryPenalty = liveEvents.regulatoryPressureScore() * 0.08;
        double liveSeverityPenalty = clamp(liveEvents.highSeverityCount() * 0.02, 0.0, 0.10);
        double liveEventRecoveryBoost = Math.max(0.0, liveEvents.sentimentScore()) * 0.04;
        double liveEventImpact = -liveEventPenalty - liveRegulatoryPenalty - liveSeverityPenalty + liveEventRecoveryBoost;

        double overallRaw = 0.30 * internalSentiment
                + 0.25 * localSentiment
                + 0.20 * usSentiment
                + 0.15 * geopoliticsSentiment
                + 0.10 * drawdownContext.historicalMarketSentiment()
                - 0.15 * drawdownContext.drawdownPressure()
                - eventShockPenalty
                + resilienceBonus
                + liveEventImpact;

        if (usExportExposure) {
            overallRaw += exportExposureScore * 0.25 * ((usSentiment + geopoliticsSentiment) / 2.0);
        }
        overallRaw = clamp(overallRaw, -1.0, 1.0);

        double forecastAdjustmentPct = clamp(
                (overallRaw * 0.08)
                        + (drawdownContext.historicalMarketSentiment() * 0.02)
                        - (drawdownContext.drawdownPressure() * 0.03)
                        - (eventShockPenalty * 0.45)
                        + (resilienceBonus * 0.50)
                        + liveEvents.forecastAdjustmentPct()
                        + (usExportExposure ? usSentiment * exportExposureScore * 0.04 : 0.0),
                -MAX_FORECAST_ADJUSTMENT,
                MAX_FORECAST_ADJUSTMENT
        );

        List<String> drivers = buildDrivers(
                internalSentiment,
                localSentiment,
                usSentiment,
                geopoliticsSentiment,
                usExportExposure,
                exportExposureScore,
                drawdownContext,
                currentSentimentComposite,
                liveEvents
        );

        Map<String, Object> indicators = new HashMap<>();
        indicators.put("symbol", symbol);
        indicators.put("stock_return_30d_pct", toPct(stockRet30));
        indicators.put("stock_return_90d_pct", toPct(stockRet90));
        indicators.put("nifty_return_30d_pct", toPct(niftyRet30));
        indicators.put("sp500_return_30d_pct", toPct(spxRet30));
        indicators.put("nasdaq_return_30d_pct", toPct(nasdaqRet30));
        indicators.put("dow_return_30d_pct", toPct(dowRet30));
        indicators.put("vix_return_30d_pct", toPct(vixRet30));
        indicators.put("vix_current", vixCurrent);
        indicators.put("sector_benchmark", bankingStock ? "bank_nifty" : "nifty");
        indicators.put("bank_nifty_return_30d_pct", toPct(bankNiftyRet30));
        indicators.put("current_sentiment_score", round(currentSentimentComposite));
        indicators.put("current_sentiment_label", toLabel(currentSentimentComposite));
        indicators.put("current_drawdown_pct", round(drawdownContext.currentDrawdownPct()));
        indicators.put("worst_drawdown_pct", round(drawdownContext.worstDrawdownPct()));
        indicators.put("drawdown_events_below_5pct", drawdownContext.eventsBelowThreshold());
        indicators.put("drawdown_historical_sentiment", round(drawdownContext.historicalMarketSentiment()));
        indicators.put("drawdown_historical_sentiment_label", toLabel(drawdownContext.historicalMarketSentiment()));
        indicators.put("drawdown_pressure", round(drawdownContext.drawdownPressure()));
        indicators.put("event_shock_penalty", round(eventShockPenalty));
        indicators.put("stock_specific_events", drawdownContext.stockSpecificEvents());
        indicators.put("governance_shock_events", drawdownContext.governanceShockEvents());
        indicators.put("stock_specific_avg_recovery_days",
                drawdownContext.avgStockSpecificRecoveryDays() > 0 ? round(drawdownContext.avgStockSpecificRecoveryDays()) : null);
        indicators.put("stock_specific_resilience_score", round(drawdownContext.stockSpecificResilienceScore() * 100.0));
        indicators.put("drawdown_dominant_driver", drawdownContext.dominantDriver());
        indicators.put("drawdown_events", drawdownContext.events());
        indicators.put("event_ingestion_status", liveEvents.status());
        indicators.put("event_ingestion_sources", liveEvents.sources());
        indicators.put("event_news_count", liveEvents.eventCount());
        indicators.put("event_news_high_severity_count", liveEvents.highSeverityCount());
        indicators.put("event_news_risk_score", round(liveEvents.riskScore()));
        indicators.put("event_news_sentiment_score", round(liveEvents.sentimentScore()));
        indicators.put("event_news_regulatory_pressure", round(liveEvents.regulatoryPressureScore()));
        indicators.put("event_news_live_adjustment_pct", round(liveEvents.forecastAdjustmentPct() * 100.0));
        indicators.put("event_macro_count", liveEvents.macroEventCount());
        indicators.put("event_macro_risk_score", round(liveEvents.macroRiskScore() * 100.0));
        indicators.put("event_macro_adjustment_pct", round(liveEvents.macroAdjustmentPct() * 100.0));
        indicators.put("oil_input_sensitive", liveEvents.oilInputSensitive());
        indicators.put("oil_output_sensitive", liveEvents.oilOutputSensitive());
        indicators.put("supply_chain_sensitive", liveEvents.supplyChainSensitive());
        indicators.put("geopolitics_sensitive", liveEvents.geopoliticsSensitive());
        indicators.put("macro_relevance", round(liveEvents.macroRelevance() * 100.0));
        indicators.put("event_news_tag_counts", liveEvents.tagCounts());
        indicators.put("event_news_top_signals", liveEvents.topSignals());
        indicators.put("event_news_items", liveEvents.events());

        double overallScore = (overallRaw + 1.0) * 50.0;
        String overallLabel = toLabel(overallRaw);
        String recoveryContext = drawdownContext.avgStockSpecificRecoveryDays() > 0
                ? String.format(Locale.US, ", avg stock-specific recovery %.0f trading days", drawdownContext.avgStockSpecificRecoveryDays())
                : "";
        String liveEventContext = liveEvents.eventCount() > 0
                ? String.format(
                Locale.US,
                ", live-events=%d (high=%d, risk=%.0f/100, reg=%.0f/100, live-adj=%+.1f%%)",
                liveEvents.eventCount(),
                liveEvents.highSeverityCount(),
                liveEvents.riskScore() * 100.0,
                liveEvents.regulatoryPressureScore() * 100.0,
                liveEvents.forecastAdjustmentPct() * 100.0
        )
                : ", live-events=0";
        String macroContext = liveEvents.macroEventCount() > 0
                ? String.format(
                Locale.US,
                ", macro=%d (risk=%.0f/100, oil-input=%s)",
                liveEvents.macroEventCount(),
                liveEvents.macroRiskScore() * 100.0,
                liveEvents.oilInputSensitive() ? "yes" : "no"
        )
                : "";

        String reason = String.format(
                Locale.US,
                "Sentiment-adjusted forecast (%+.1f%%): internal=%s, local=%s, US=%s, geopolitics=%s, drawdown=%s (events=%d, worst=%+.1f%%, current=%+.1f%%, stock-specific=%d, governance-shocks=%d, resilience=%.0f/100%s%s%s)%s",
                forecastAdjustmentPct * 100.0,
                toLabel(internalSentiment),
                toLabel(localSentiment),
                toLabel(usSentiment),
                toLabel(geopoliticsSentiment),
                toLabel(drawdownContext.historicalMarketSentiment()),
                drawdownContext.eventsBelowThreshold(),
                drawdownContext.worstDrawdownPct(),
                drawdownContext.currentDrawdownPct(),
                drawdownContext.stockSpecificEvents(),
                drawdownContext.governanceShockEvents(),
                drawdownContext.stockSpecificResilienceScore() * 100.0,
                recoveryContext,
                liveEventContext,
                macroContext,
                usExportExposure ? ", US-export exposure enabled" : ""
        );

        return SentimentContext.builder()
                .overallScore(round(overallScore))
                .overallLabel(overallLabel)
                .internalSentiment(round(internalSentiment))
                .localMarketSentiment(round(localSentiment))
                .usMarketSentiment(round(usSentiment))
                .geopoliticsSentiment(round(geopoliticsSentiment))
                .usExportExposure(usExportExposure)
                .usExportExposureScore(round(exportExposureScore))
                .forecastAdjustmentPct(round(forecastAdjustmentPct))
                .forecastAdjustmentReason(reason)
                .keyDrivers(drivers)
                .indicators(indicators)
                .build();
    }

    public ForecastResult applyToForecast(ForecastResult original, SentimentContext sentiment) {
        if (original == null || sentiment == null) {
            return original;
        }

        double pct = sentiment.getForecastAdjustmentPct();
        double factor = 1.0 + pct;

        List<Double> adjustedForecast = applyFactor(original.getForecast(), factor);
        List<Double> adjustedLower = applyFactor(original.getLowerBound(), factor);
        List<Double> adjustedUpper = applyFactor(original.getUpperBound(), factor);

        Map<String, Object> adjustment = new HashMap<>();
        adjustment.put("applied", true);
        adjustment.put("adjustment_pct", round(pct * 100.0));
        adjustment.put("overall_label", sentiment.getOverallLabel());
        adjustment.put("overall_score", sentiment.getOverallScore());
        adjustment.put("us_export_exposure", sentiment.isUsExportExposure());
        adjustment.put("us_export_exposure_score", sentiment.getUsExportExposureScore());
        adjustment.put("reason", sentiment.getForecastAdjustmentReason());
        adjustment.put("drivers", sentiment.getKeyDrivers());

        Map<String, Object> indicators = sentiment.getIndicators() != null ? sentiment.getIndicators() : Map.of();
        Map<String, Object> components = new HashMap<>();
        components.put("internal", sentiment.getInternalSentiment());
        components.put("local", sentiment.getLocalMarketSentiment());
        components.put("us_market", sentiment.getUsMarketSentiment());
        components.put("geopolitics", sentiment.getGeopoliticsSentiment());
        components.put("drawdown_historical", getIndicatorDouble(indicators, "drawdown_historical_sentiment"));
        components.put("drawdown_pressure", getIndicatorDouble(indicators, "drawdown_pressure"));
        components.put("event_shock_penalty", getIndicatorDouble(indicators, "event_shock_penalty"));
        components.put("stock_specific_events", getIndicatorInt(indicators, "stock_specific_events"));
        components.put("governance_shock_events", getIndicatorInt(indicators, "governance_shock_events"));
        components.put("stock_specific_resilience", getIndicatorDouble(indicators, "stock_specific_resilience_score"));
        components.put("event_news_risk", getIndicatorDouble(indicators, "event_news_risk_score"));
        components.put("event_news_sentiment", getIndicatorDouble(indicators, "event_news_sentiment_score"));
        components.put("event_news_regulatory_pressure", getIndicatorDouble(indicators, "event_news_regulatory_pressure"));
        components.put("event_news_live_adjustment_pct", getIndicatorDouble(indicators, "event_news_live_adjustment_pct"));
        components.put("current_sentiment", getIndicatorDouble(indicators, "current_sentiment_score"));
        adjustment.put("components", components);

        Map<String, Object> drawdownContext = new HashMap<>();
        drawdownContext.put("current_drawdown_pct", getIndicatorDouble(indicators, "current_drawdown_pct"));
        drawdownContext.put("worst_drawdown_pct", getIndicatorDouble(indicators, "worst_drawdown_pct"));
        drawdownContext.put("events_below_5pct", getIndicatorInt(indicators, "drawdown_events_below_5pct"));
        drawdownContext.put("stock_specific_events", getIndicatorInt(indicators, "stock_specific_events"));
        drawdownContext.put("governance_shock_events", getIndicatorInt(indicators, "governance_shock_events"));
        drawdownContext.put("stock_specific_avg_recovery_days", getIndicatorDouble(indicators, "stock_specific_avg_recovery_days"));
        drawdownContext.put("stock_specific_resilience_score", getIndicatorDouble(indicators, "stock_specific_resilience_score"));
        drawdownContext.put("historical_sentiment_label", String.valueOf(indicators.getOrDefault("drawdown_historical_sentiment_label", "neutral")));
        drawdownContext.put("dominant_driver", String.valueOf(indicators.getOrDefault("drawdown_dominant_driver", "mixed factors")));
        Object events = indicators.get("drawdown_events");
        drawdownContext.put("events", events instanceof List<?> ? events : List.of());
        adjustment.put("drawdown_context", drawdownContext);

        Map<String, Object> eventContext = new HashMap<>();
        eventContext.put("status", String.valueOf(indicators.getOrDefault("event_ingestion_status", "unknown")));
        eventContext.put("sources", indicators.getOrDefault("event_ingestion_sources", List.of()));
        eventContext.put("event_count", getIndicatorInt(indicators, "event_news_count"));
        eventContext.put("high_severity_count", getIndicatorInt(indicators, "event_news_high_severity_count"));
        eventContext.put("risk_score", getIndicatorDouble(indicators, "event_news_risk_score"));
        eventContext.put("sentiment_score", getIndicatorDouble(indicators, "event_news_sentiment_score"));
        eventContext.put("regulatory_pressure", getIndicatorDouble(indicators, "event_news_regulatory_pressure"));
        eventContext.put("live_adjustment_pct", getIndicatorDouble(indicators, "event_news_live_adjustment_pct"));
        eventContext.put("macro_count", getIndicatorInt(indicators, "event_macro_count"));
        eventContext.put("macro_risk_score", getIndicatorDouble(indicators, "event_macro_risk_score"));
        eventContext.put("macro_adjustment_pct", getIndicatorDouble(indicators, "event_macro_adjustment_pct"));
        eventContext.put("oil_input_sensitive", indicators.getOrDefault("oil_input_sensitive", false));
        eventContext.put("oil_output_sensitive", indicators.getOrDefault("oil_output_sensitive", false));
        eventContext.put("supply_chain_sensitive", indicators.getOrDefault("supply_chain_sensitive", false));
        eventContext.put("geopolitics_sensitive", indicators.getOrDefault("geopolitics_sensitive", false));
        eventContext.put("macro_relevance", getIndicatorDouble(indicators, "macro_relevance"));
        eventContext.put("tag_counts", indicators.getOrDefault("event_news_tag_counts", Map.of()));
        eventContext.put("top_signals", indicators.getOrDefault("event_news_top_signals", List.of()));
        eventContext.put("events", indicators.getOrDefault("event_news_items", List.of()));
        adjustment.put("event_context", eventContext);

        return ForecastResult.builder()
                .symbol(original.getSymbol())
                .forecast(adjustedForecast)
                .lowerBound(adjustedLower)
                .upperBound(adjustedUpper)
                .error(original.getError())
                .sentimentAdjustment(adjustment)
                .build();
    }

    public String buildMlInsightSummary(SentimentContext sentiment) {
        if (sentiment == null) {
            return "";
        }
        Map<String, Object> indicators = sentiment.getIndicators() != null ? sentiment.getIndicators() : Map.of();
        Integer drawdownEventsVal = getIndicatorInt(indicators, "drawdown_events_below_5pct");
        int drawdownEvents = drawdownEventsVal != null ? drawdownEventsVal : 0;
        Double worstDrawdownVal = getIndicatorDouble(indicators, "worst_drawdown_pct");
        double worstDrawdown = worstDrawdownVal != null ? worstDrawdownVal : 0.0;
        Double currentDrawdownVal = getIndicatorDouble(indicators, "current_drawdown_pct");
        double currentDrawdown = currentDrawdownVal != null ? currentDrawdownVal : 0.0;
        Integer stockSpecificEventsVal = getIndicatorInt(indicators, "stock_specific_events");
        int stockSpecificEvents = stockSpecificEventsVal != null ? stockSpecificEventsVal : 0;
        Integer governanceShockEventsVal = getIndicatorInt(indicators, "governance_shock_events");
        int governanceShockEvents = governanceShockEventsVal != null ? governanceShockEventsVal : 0;
        Double avgRecoveryVal = getIndicatorDouble(indicators, "stock_specific_avg_recovery_days");
        double avgRecoveryDays = avgRecoveryVal != null ? avgRecoveryVal : 0.0;
        Double resilienceVal = getIndicatorDouble(indicators, "stock_specific_resilience_score");
        double resilienceScore = resilienceVal != null ? resilienceVal : 50.0;
        Integer eventCountVal = getIndicatorInt(indicators, "event_news_count");
        int eventCount = eventCountVal != null ? eventCountVal : 0;
        Integer eventHighVal = getIndicatorInt(indicators, "event_news_high_severity_count");
        int eventHigh = eventHighVal != null ? eventHighVal : 0;
        Double eventRiskVal = getIndicatorDouble(indicators, "event_news_risk_score");
        double eventRisk = eventRiskVal != null ? eventRiskVal : 0.0;
        Double eventRegVal = getIndicatorDouble(indicators, "event_news_regulatory_pressure");
        double eventReg = eventRegVal != null ? eventRegVal : 0.0;
        Double eventAdjVal = getIndicatorDouble(indicators, "event_news_live_adjustment_pct");
        double eventAdj = eventAdjVal != null ? eventAdjVal : 0.0;
        Integer macroCountVal = getIndicatorInt(indicators, "event_macro_count");
        int macroCount = macroCountVal != null ? macroCountVal : 0;
        Double macroRiskVal = getIndicatorDouble(indicators, "event_macro_risk_score");
        double macroRisk = macroRiskVal != null ? macroRiskVal : 0.0;
        boolean oilInputSensitive = Boolean.TRUE.equals(indicators.get("oil_input_sensitive"));
        boolean supplyChainSensitive = Boolean.TRUE.equals(indicators.get("supply_chain_sensitive"));
        boolean geopoliticsSensitive = Boolean.TRUE.equals(indicators.get("geopolitics_sensitive"));
        Double macroRelVal = getIndicatorDouble(indicators, "macro_relevance");
        double macroRelevance = macroRelVal != null ? macroRelVal : 0.0;
        String drawdownBackdrop = String.valueOf(
                indicators.getOrDefault("drawdown_historical_sentiment_label", toLabel(0.0))
        );

        String exportText = sentiment.isUsExportExposure()
                ? String.format(Locale.US, " US export exposure: enabled (%.0f%%).", sentiment.getUsExportExposureScore() * 100.0)
                : "";

        String eventText = stockSpecificEvents > 0
                ? String.format(
                Locale.US,
                " Event memory: %d stock-specific shocks (%d governance-like), resilience %.0f/100%s.",
                stockSpecificEvents,
                governanceShockEvents,
                resilienceScore,
                avgRecoveryDays > 0 ? String.format(Locale.US, ", avg recovery %.0f trading days", avgRecoveryDays) : ""
        )
                : "";

        String liveEventText = eventCount > 0
                ? String.format(
                Locale.US,
                " Live news events: %d (high %d), risk %.0f/100, regulatory pressure %.0f/100, live adjustment %+.1f%%.",
                eventCount,
                eventHigh,
                eventRisk * 100.0,
                eventReg * 100.0,
                eventAdj
        )
                : "";
        String macroText = macroCount > 0
                ? String.format(
                Locale.US,
                " Macro/geopolitics tension flagged (%d items, risk %.0f/100, relevance %.0f/100%s%s).",
                macroCount,
                macroRisk,
                macroRelevance,
                oilInputSensitive ? ", oil-input sensitive" : "",
                supplyChainSensitive ? ", supply-chain sensitive" : geopoliticsSensitive ? ", geo-sensitive" : ""
        )
                : "";

        return String.format(
                Locale.US,
                "Sentiment: %s (%.0f/100). Forecast impact: %+.1f%%. Components: internal %s, local %s, US %s, geopolitics %s. Drawdown context: %d events below -5%% (worst %+.1f%%, current %+.1f%%, backdrop %s).%s%s%s%s",
                sentiment.getOverallLabel(),
                sentiment.getOverallScore(),
                sentiment.getForecastAdjustmentPct() * 100.0,
                toLabel(sentiment.getInternalSentiment()),
                toLabel(sentiment.getLocalMarketSentiment()),
                toLabel(sentiment.getUsMarketSentiment()),
                toLabel(sentiment.getGeopoliticsSentiment()),
                drawdownEvents,
                worstDrawdown,
                currentDrawdown,
                drawdownBackdrop,
                eventText,
                liveEventText,
                macroText,
                exportText
        );
    }

    private List<Double> applyFactor(List<Double> values, double factor) {
        if (values == null || values.isEmpty()) {
            return values;
        }
        List<Double> adjusted = new ArrayList<>(values.size());
        for (Double value : values) {
            if (value == null) {
                adjusted.add(null);
            } else {
                adjusted.add(value * factor);
            }
        }
        return adjusted;
    }

    private List<String> buildDrivers(double internal,
                                      double local,
                                      double us,
                                      double geo,
                                      boolean usExportExposure,
                                      double exportScore,
                                      DrawdownContext drawdownContext,
                                      double currentSentiment,
                                      EventIngestionContext liveEvents) {
        List<String> drivers = new ArrayList<>();
        drivers.add(String.format(Locale.US, "Internal stock sentiment is %s.", toLabel(internal)));
        drivers.add(String.format(Locale.US, "Local market sentiment is %s.", toLabel(local)));
        drivers.add(String.format(Locale.US, "US market sentiment is %s.", toLabel(us)));
        drivers.add(String.format(Locale.US, "Geopolitical risk backdrop is %s.", toLabel(geo)));
        drivers.add(String.format(
                Locale.US,
                "Current combined sentiment is %s; current drawdown is %+.1f%% from peak.",
                toLabel(currentSentiment),
                drawdownContext.currentDrawdownPct()
        ));
        if (drawdownContext.eventsBelowThreshold() > 0) {
            drivers.add(String.format(
                    Locale.US,
                    "Detected %d historical drawdown episodes below -5%% (worst %+.1f%%), mostly %s.",
                    drawdownContext.eventsBelowThreshold(),
                    drawdownContext.worstDrawdownPct(),
                    drawdownContext.dominantDriver()
            ));
            drivers.add(String.format(
                    Locale.US,
                    "Historical market sentiment around drawdowns is %s.",
                    toLabel(drawdownContext.historicalMarketSentiment())
            ));

            if (drawdownContext.stockSpecificEvents() > 0) {
                String recoveryHint = drawdownContext.avgStockSpecificRecoveryDays() > 0
                        ? String.format(Locale.US, " Average recovery after stock-specific shocks: %.0f trading days.", drawdownContext.avgStockSpecificRecoveryDays())
                        : " Recovery window after stock-specific shocks is still unresolved in available history.";
                drivers.add(String.format(
                        Locale.US,
                        "Found %d stock-specific shock episodes with resilience %.0f/100.%s",
                        drawdownContext.stockSpecificEvents(),
                        drawdownContext.stockSpecificResilienceScore() * 100.0,
                        recoveryHint
                ));
            }
            if (drawdownContext.governanceShockEvents() > 0) {
                drivers.add(String.format(
                        Locale.US,
                        "Detected %d governance/event-shock style drawdowns where the stock fell much more than market/sector.",
                        drawdownContext.governanceShockEvents()
                ));
            }
        } else {
            drivers.add("No major historical drawdown episodes below -5% found in the available window.");
        }
        if (usExportExposure) {
            drivers.add(String.format(Locale.US, "US-export exposure detected (score %.2f), increasing US sensitivity.", exportScore));
        } else {
            drivers.add("No strong US-export dependency detected.");
        }
        if (liveEvents.macroEventCount() > 0) {
            String macroHeadline = extractMacroHeadline(liveEvents);
            String headlineText = macroHeadline != null && !macroHeadline.isBlank()
                    ? " Example: " + macroHeadline
                    : "";
            drivers.add(String.format(
                    Locale.US,
                    "Macro/geopolitical tension detected in live news (%d items, risk %.0f/100).%s",
                    liveEvents.macroEventCount(),
                    liveEvents.macroRiskScore() * 100.0,
                    headlineText
            ));
        }
        if (liveEvents.eventCount() > 0) {
            drivers.add(String.format(
                    Locale.US,
                    "Live event ingestion detected %d news/regulatory events (%d high severity) with risk %.0f/100 and regulatory pressure %.0f/100.",
                    liveEvents.eventCount(),
                    liveEvents.highSeverityCount(),
                    liveEvents.riskScore() * 100.0,
                    liveEvents.regulatoryPressureScore() * 100.0
            ));
            if (!liveEvents.topSignals().isEmpty()) {
                drivers.add("Top event signal: " + liveEvents.topSignals().get(0));
            }
            if (liveEvents.forecastAdjustmentPct() != 0.0) {
                drivers.add(String.format(
                        Locale.US,
                        "Live event layer applied a forecast adjustment of %+.1f%%.",
                        liveEvents.forecastAdjustmentPct() * 100.0
                ));
            }
        } else {
            drivers.add("No high-impact live regulatory/fraud event detected in current news ingestion window.");
        }
        return drivers;
    }

    private String extractMacroHeadline(EventIngestionContext liveEvents) {
        if (liveEvents == null || liveEvents.events() == null || liveEvents.events().isEmpty()) {
            return null;
        }
        List<String> macroTags = List.of("geopolitics", "oil", "supply_chain", "sanctions", "macro");
        for (Map<String, Object> event : liveEvents.events()) {
            List<String> tags = toStringList(event.get("tags"), 8);
            boolean isMacro = tags.stream().anyMatch(tag -> macroTags.contains(tag.toLowerCase(Locale.US)));
            if (!isMacro) {
                continue;
            }
            String title = String.valueOf(event.getOrDefault("title", "")).trim();
            if (title.isBlank()) {
                continue;
            }
            String tagText = tags.isEmpty() ? "" : " [" + String.join(",", tags) + "]";
            return (title + tagText).trim();
        }
        for (String signal : liveEvents.topSignals()) {
            String lower = signal.toLowerCase(Locale.US);
            if (lower.contains("geopolitics") || lower.contains("oil") || lower.contains("supply_chain") || lower.contains("sanctions")) {
                return signal;
            }
        }
        return null;
    }

    private double calculateInternalSentiment(Double ret30, Double ret90, List<OHLCV> stockHistory) {
        double r30 = normalizeReturn(ret30, 0.15);
        double r90 = normalizeReturn(ret90, 0.30);
        double volatilityPenalty = calculateVolatilityPenalty(stockHistory);
        return clamp(0.60 * r30 + 0.40 * r90 - volatilityPenalty, -1.0, 1.0);
    }

    private double calculateLocalSentiment(Double niftyRet30, Double niftyRet90) {
        double r30 = normalizeReturn(niftyRet30, 0.10);
        double r90 = normalizeReturn(niftyRet90, 0.20);
        return clamp(0.70 * r30 + 0.30 * r90, -1.0, 1.0);
    }

    private double calculateUsSentiment(Double spxRet30, Double nasdaqRet30, Double dowRet30, double geoSentiment) {
        List<Double> returns = new ArrayList<>();
        if (spxRet30 != null) returns.add(spxRet30);
        if (nasdaqRet30 != null) returns.add(nasdaqRet30);
        if (dowRet30 != null) returns.add(dowRet30);
        if (returns.isEmpty()) {
            return 0.0;
        }
        double avg = returns.stream().filter(Objects::nonNull).mapToDouble(d -> d).average().orElse(0.0);
        return clamp(normalizeReturn(avg, 0.10) + (0.20 * geoSentiment), -1.0, 1.0);
    }

    private double calculateGeopoliticsSentiment(Double vixCurrent, Double vixRet30) {
        if (vixCurrent == null) {
            return 0.0;
        }

        double base;
        if (vixCurrent <= 15) {
            base = 0.35;
        } else if (vixCurrent <= 22) {
            base = 0.10;
        } else if (vixCurrent <= 30) {
            base = -0.25;
        } else {
            base = -0.55;
        }

        double trendPenalty = 0.0;
        if (vixRet30 != null) {
            trendPenalty = clamp(vixRet30 / 0.30, -0.30, 0.30);
        }
        return clamp(base - trendPenalty, -1.0, 1.0);
    }

    private double detectUsExportExposure(Map<String, Object> stockInfo) {
        if (stockInfo == null || stockInfo.isEmpty()) {
            return 0.0;
        }

        String sector = toLowerString(stockInfo.get("sector"));
        String industry = toLowerString(stockInfo.get("industry"));
        String summary = toLowerString(stockInfo.get("longBusinessSummary"));
        String name = toLowerString(stockInfo.get("name"));
        String text = (sector + " " + industry + " " + name + " " + summary).toLowerCase(Locale.US);

        double score = 0.0;

        String[] strongSignals = {
                "exports", "export", "north america", "united states", "u.s.",
                "us market", "global delivery", "overseas revenue", "international clients", "usfda"
        };
        for (String keyword : strongSignals) {
            if (text.contains(keyword)) {
                score += 0.10;
            }
        }

        if (text.matches(".*(north america|united states|u\\.s\\.).*(revenue|sales).*")) {
            score += 0.20;
        }

        if (sector.contains("technology") || industry.contains("software") || industry.contains("it services")) {
            score += 0.30;
        } else if (sector.contains("pharma") || industry.contains("pharma") || industry.contains("specialty chemical")) {
            score += 0.25;
        } else if (industry.contains("auto") || industry.contains("textile") || industry.contains("metal")) {
            score += 0.15;
        }

        return clamp(score, 0.0, 1.0);
    }

    private boolean isBankingStock(String symbol, Map<String, Object> stockInfo) {
        String sector = toLowerString(stockInfo != null ? stockInfo.get("sector") : null);
        String industry = toLowerString(stockInfo != null ? stockInfo.get("industry") : null);
        String name = toLowerString(stockInfo != null ? stockInfo.get("name") : null);
        String ticker = symbol == null ? "" : symbol.toLowerCase(Locale.US);
        String text = String.join(" ", sector, industry, name, ticker);

        return text.contains("bank")
                || text.contains("financial services")
                || text.contains("private sector bank")
                || text.contains("public sector bank")
                || text.contains("nbfc");
    }

    private DrawdownContext analyzeDrawdownContext(List<OHLCV> stockHistory,
                                                   List<OHLCV> niftyHistory,
                                                   List<OHLCV> spx,
                                                   List<OHLCV> nasdaq,
                                                   List<OHLCV> dow,
                                                   List<OHLCV> vix,
                                                   List<OHLCV> bankNifty,
                                                   boolean bankingStock) {
        if (stockHistory == null || stockHistory.size() < 30) {
            return new DrawdownContext(0.0, 0.0, 0, 0.0, 0.0, 0, 0, 0.0, 0.50, "insufficient history", List.of());
        }

        double peak = stockHistory.get(0).getClose();
        double worstDrawdown = 0.0;
        double currentDrawdown = 0.0;
        boolean inEvent = false;
        int eventStart = -1;
        int eventWorst = -1;
        double eventWorstDrawdown = 0.0;
        double eventStartPeak = peak;
        List<Map<String, Object>> events = new ArrayList<>();

        for (int i = 0; i < stockHistory.size(); i++) {
            OHLCV bar = stockHistory.get(i);
            double close = bar.getClose();
            if (close <= 0) {
                continue;
            }
            if (close > peak) {
                peak = close;
            }

            double drawdownPct = ((close - peak) / peak) * 100.0;
            worstDrawdown = Math.min(worstDrawdown, drawdownPct);
            if (i == stockHistory.size() - 1) {
                currentDrawdown = drawdownPct;
            }

            if (drawdownPct <= DRAWDOWN_THRESHOLD_PCT) {
                if (!inEvent) {
                    inEvent = true;
                    eventStart = i;
                    eventWorst = i;
                    eventWorstDrawdown = drawdownPct;
                    eventStartPeak = peak;
                } else if (drawdownPct < eventWorstDrawdown) {
                    eventWorstDrawdown = drawdownPct;
                    eventWorst = i;
                }
            } else if (inEvent && drawdownPct >= DRAWDOWN_RECOVERY_PCT) {
                events.add(buildDrawdownEvent(
                        stockHistory,
                        niftyHistory,
                        spx,
                        nasdaq,
                        dow,
                        vix,
                        bankNifty,
                        bankingStock,
                        eventStart,
                        eventWorst,
                        i,
                        eventWorstDrawdown,
                        eventStartPeak
                ));
                inEvent = false;
            }
        }

        if (inEvent) {
            events.add(buildDrawdownEvent(
                    stockHistory,
                    niftyHistory,
                    spx,
                    nasdaq,
                    dow,
                    vix,
                    bankNifty,
                    bankingStock,
                    eventStart,
                    eventWorst,
                    -1,
                    eventWorstDrawdown,
                    eventStartPeak
            ));
        }

        double historicalSentiment = events.stream()
                .map(e -> getIndicatorDouble(e, "market_sentiment_score"))
                .filter(Objects::nonNull)
                .mapToDouble(Double::doubleValue)
                .average()
                .orElse(0.0);

        int stockSpecificEvents = 0;
        int governanceShockEvents = 0;
        List<Double> stockSpecificRecoveryDays = new ArrayList<>();
        for (Map<String, Object> event : events) {
            String eventType = String.valueOf(event.getOrDefault("event_type", "mixed_factors"));
            if ("stock_specific".equals(eventType) || "governance_shock".equals(eventType)) {
                stockSpecificEvents++;
                Double recoveryDays = getIndicatorDouble(event, "recovery_days_to_near_peak");
                if (recoveryDays != null && recoveryDays > 0) {
                    stockSpecificRecoveryDays.add(recoveryDays);
                }
            }
            if ("governance_shock".equals(eventType)) {
                governanceShockEvents++;
            }
        }

        double avgRecoveryDays = stockSpecificRecoveryDays.stream()
                .mapToDouble(Double::doubleValue)
                .average()
                .orElse(0.0);
        double stockSpecificResilienceScore = estimateStockSpecificResilience(
                stockSpecificEvents,
                governanceShockEvents,
                avgRecoveryDays,
                stockSpecificRecoveryDays.size()
        );

        String dominantDriver = detectDominantDriver(events);

        double currentDrawdownPressure = Math.max(0.0, (Math.abs(Math.min(0.0, currentDrawdown)) - 2.0) / 20.0);
        double worstDrawdownPressure = Math.max(0.0, (Math.abs(Math.min(0.0, worstDrawdown)) - 5.0) / 35.0);
        double eventFrequencyPressure = Math.max(0.0, events.size() - 1) * 0.06;
        double stockSpecificPressure = Math.max(0.0, stockSpecificEvents - 1) * 0.08 + governanceShockEvents * 0.10;
        double drawdownPressure = clamp(
                currentDrawdownPressure + (0.5 * worstDrawdownPressure) + eventFrequencyPressure + stockSpecificPressure,
                0.0,
                1.0
        );

        return new DrawdownContext(
                round(currentDrawdown),
                round(worstDrawdown),
                events.size(),
                round(historicalSentiment),
                round(drawdownPressure),
                stockSpecificEvents,
                governanceShockEvents,
                round(avgRecoveryDays),
                round(stockSpecificResilienceScore),
                dominantDriver,
                events
        );
    }

    private Map<String, Object> buildDrawdownEvent(List<OHLCV> stockHistory,
                                                   List<OHLCV> niftyHistory,
                                                   List<OHLCV> spx,
                                                   List<OHLCV> nasdaq,
                                                   List<OHLCV> dow,
                                                   List<OHLCV> vix,
                                                   List<OHLCV> bankNifty,
                                                   boolean bankingStock,
                                                   int eventStartIndex,
                                                   int eventWorstIndex,
                                                   int eventEndIndex,
                                                   double worstDrawdownPct,
                                                   double eventStartPeak) {
        Map<String, Object> event = new HashMap<>();
        if (eventWorstIndex < 0 || eventWorstIndex >= stockHistory.size()) {
            event.put("driver", "mixed factors");
            event.put("event_type", "mixed_factors");
            event.put("drawdown_pct", round(worstDrawdownPct));
            return event;
        }

        LocalDate eventDate = stockHistory.get(eventWorstIndex).getDate();
        int durationDays = eventStartIndex >= 0 && eventStartIndex <= eventWorstIndex
                ? (eventWorstIndex - eventStartIndex + 1)
                : 1;

        Double stockRet20 = calculateReturnAt(stockHistory, eventDate, DRAWDOWN_LOOKBACK_DAYS);
        Double niftyRet20 = calculateReturnAt(niftyHistory, eventDate, DRAWDOWN_LOOKBACK_DAYS);
        Double spxRet20 = calculateReturnAt(spx, eventDate, DRAWDOWN_LOOKBACK_DAYS);
        Double nasdaqRet20 = calculateReturnAt(nasdaq, eventDate, DRAWDOWN_LOOKBACK_DAYS);
        Double dowRet20 = calculateReturnAt(dow, eventDate, DRAWDOWN_LOOKBACK_DAYS);
        Double usRet20 = averageNonNull(spxRet20, nasdaqRet20, dowRet20);
        Double vixRet20 = calculateReturnAt(vix, eventDate, DRAWDOWN_LOOKBACK_DAYS);
        Double sectorRet20 = bankingStock ? calculateReturnAt(bankNifty, eventDate, DRAWDOWN_LOOKBACK_DAYS) : null;

        double eventMarketSentiment = clamp(
                0.45 * normalizeReturn(niftyRet20, 0.10)
                        + 0.35 * normalizeReturn(usRet20, 0.10)
                        - 0.20 * normalizeReturn(vixRet20, 0.30),
                -1.0,
                1.0
        );

        String driver = classifyDrawdownDriver(stockRet20, niftyRet20, usRet20, vixRet20, sectorRet20, bankingStock);
        String eventType = classifyEventType(driver);
        Integer recoveryDays = calculateRecoveryDaysToNearPeak(stockHistory, eventWorstIndex, eventStartPeak);
        Double rebound60 = calculateForwardReturn(stockHistory, eventWorstIndex, 60);
        int totalDurationDays = eventEndIndex >= eventStartIndex && eventStartIndex >= 0
                ? (eventEndIndex - eventStartIndex + 1)
                : (eventStartIndex >= 0 ? (stockHistory.size() - eventStartIndex) : durationDays);

        event.put("date", eventDate != null ? eventDate.toString() : null);
        event.put("drawdown_pct", round(worstDrawdownPct));
        event.put("duration_days_to_trough", durationDays);
        event.put("duration_days_total", totalDurationDays);
        event.put("driver", driver);
        event.put("event_type", eventType);
        event.put("market_sentiment_score", round(eventMarketSentiment));
        event.put("market_sentiment_label", toLabel(eventMarketSentiment));
        event.put("stock_20d_return_pct", toPct(stockRet20));
        event.put("nifty_20d_return_pct", toPct(niftyRet20));
        event.put("us_20d_return_pct", toPct(usRet20));
        event.put("vix_20d_change_pct", toPct(vixRet20));
        event.put("sector_20d_return_pct", toPct(sectorRet20));
        event.put("sector_benchmark", bankingStock ? "bank_nifty" : "nifty");
        event.put("recovered_to_near_peak", recoveryDays != null);
        event.put("recovery_days_to_near_peak", recoveryDays);
        event.put("rebound_60d_pct", toPct(rebound60));
        return event;
    }

    private String classifyDrawdownDriver(Double stockRet20,
                                          Double niftyRet20,
                                          Double usRet20,
                                          Double vixRet20,
                                          Double sectorRet20,
                                          boolean bankingStock) {
        boolean usRiskOff = usRet20 != null && usRet20 <= -0.05;
        boolean localRiskOff = niftyRet20 != null && niftyRet20 <= -0.04;
        boolean volatilitySpike = vixRet20 != null && vixRet20 >= 0.20;
        boolean sectorRiskOff = bankingStock && sectorRet20 != null && sectorRet20 <= -0.04;

        if (usRiskOff || localRiskOff || volatilitySpike) {
            if (usRiskOff && (niftyRet20 == null || usRet20 < (niftyRet20 - 0.02))) {
                return "US-led risk-off";
            }
            return "market-wide risk-off";
        }

        if (sectorRiskOff) {
            return "sector-wide risk-off";
        }

        boolean stockSpecific = stockRet20 != null && stockRet20 <= -0.10
                && (niftyRet20 == null || stockRet20 < (niftyRet20 - 0.06))
                && (usRet20 == null || stockRet20 < (usRet20 - 0.06))
                && (!bankingStock || sectorRet20 == null || stockRet20 < (sectorRet20 - 0.06));

        if (stockSpecific) {
            boolean calmBackdrop = (!usRiskOff && !localRiskOff && !volatilitySpike && !sectorRiskOff)
                    && (niftyRet20 == null || niftyRet20 > -0.03)
                    && (usRet20 == null || usRet20 > -0.03)
                    && (!bankingStock || sectorRet20 == null || sectorRet20 > -0.03);

            if (calmBackdrop) {
                return "possible governance/event shock";
            }
            return "stock-specific correction";
        }

        return "mixed factors";
    }

    private String detectDominantDriver(List<Map<String, Object>> events) {
        if (events == null || events.isEmpty()) {
            return "mixed factors";
        }
        Map<String, Integer> counts = new HashMap<>();
        for (Map<String, Object> event : events) {
            String driver = String.valueOf(event.getOrDefault("driver", "mixed factors"));
            counts.put(driver, counts.getOrDefault(driver, 0) + 1);
        }

        String dominant = "mixed factors";
        int maxCount = 0;
        for (Map.Entry<String, Integer> entry : counts.entrySet()) {
            if (entry.getValue() > maxCount) {
                dominant = entry.getKey();
                maxCount = entry.getValue();
            }
        }
        return dominant;
    }

    private String classifyEventType(String driver) {
        if (driver == null) {
            return "mixed_factors";
        }
        String normalized = driver.toLowerCase(Locale.US);
        if (normalized.contains("governance/event shock")) {
            return "governance_shock";
        }
        if (normalized.contains("stock-specific")) {
            return "stock_specific";
        }
        if (normalized.contains("sector-wide")) {
            return "sector_shock";
        }
        if (normalized.contains("risk-off")) {
            return "market_shock";
        }
        return "mixed_factors";
    }

    private Integer calculateRecoveryDaysToNearPeak(List<OHLCV> history, int troughIndex, double eventStartPeak) {
        if (history == null || history.isEmpty() || troughIndex < 0 || troughIndex >= history.size() || eventStartPeak <= 0) {
            return null;
        }
        double recoveryPrice = eventStartPeak * 0.98; // near-complete recovery
        for (int i = troughIndex; i < history.size(); i++) {
            OHLCV point = history.get(i);
            if (point != null && point.getClose() >= recoveryPrice) {
                return i - troughIndex;
            }
        }
        return null;
    }

    private Double calculateForwardReturn(List<OHLCV> history, int startIndex, int forwardDays) {
        if (history == null || history.isEmpty() || startIndex < 0 || startIndex >= history.size()) {
            return null;
        }
        OHLCV start = history.get(startIndex);
        if (start == null || start.getClose() <= 0) {
            return null;
        }
        int endIndex = Math.min(history.size() - 1, startIndex + Math.max(1, forwardDays));
        OHLCV end = history.get(endIndex);
        if (end == null || end.getClose() <= 0) {
            return null;
        }
        return (end.getClose() / start.getClose()) - 1.0;
    }

    private double estimateStockSpecificResilience(int stockSpecificEvents,
                                                   int governanceShockEvents,
                                                   double avgRecoveryDays,
                                                   int recoveredEvents) {
        double base;
        if (stockSpecificEvents == 0) {
            base = 0.60;
        } else if (recoveredEvents == 0 || avgRecoveryDays <= 0) {
            base = 0.25;
        } else {
            base = clamp(1.0 - (avgRecoveryDays / 240.0), 0.20, 0.90);
        }
        base -= governanceShockEvents * 0.10;
        return clamp(base, 0.0, 1.0);
    }

    private Double calculateReturnAt(List<OHLCV> history, LocalDate asOfDate, int lookbackDays) {
        if (history == null || history.isEmpty() || asOfDate == null || lookbackDays <= 0) {
            return null;
        }

        int asOfIndex = findIndexOnOrBefore(history, asOfDate);
        if (asOfIndex < 0 || asOfIndex < lookbackDays) {
            return null;
        }

        OHLCV currentBar = history.get(asOfIndex);
        OHLCV previousBar = history.get(asOfIndex - lookbackDays);
        if (currentBar == null || previousBar == null) {
            return null;
        }

        double currentPrice = currentBar.getClose();
        double previousPrice = previousBar.getClose();
        if (currentPrice <= 0 || previousPrice <= 0) {
            return null;
        }
        return (currentPrice / previousPrice) - 1.0;
    }

    private int findIndexOnOrBefore(List<OHLCV> history, LocalDate asOfDate) {
        if (history == null || history.isEmpty() || asOfDate == null) {
            return -1;
        }
        for (int i = history.size() - 1; i >= 0; i--) {
            LocalDate d = history.get(i).getDate();
            if (d != null && (d.isEqual(asOfDate) || d.isBefore(asOfDate))) {
                return i;
            }
        }
        return -1;
    }

    private Double averageNonNull(Double... values) {
        if (values == null || values.length == 0) {
            return null;
        }
        double sum = 0.0;
        int count = 0;
        for (Double value : values) {
            if (value != null) {
                sum += value;
                count++;
            }
        }
        if (count == 0) {
            return null;
        }
        return sum / count;
    }

    private Double calculateReturn(List<OHLCV> history, int days) {
        if (history == null || history.size() <= days) {
            return null;
        }
        int latest = history.size() - 1;
        int previous = latest - days;
        Double currentPrice = history.get(latest).getClose();
        Double previousPrice = history.get(previous).getClose();
        if (currentPrice == null || previousPrice == null || previousPrice <= 0) {
            return null;
        }
        return (currentPrice / previousPrice) - 1.0;
    }

    private Double getLatestClose(List<OHLCV> history) {
        if (history == null || history.isEmpty()) {
            return null;
        }
        return history.get(history.size() - 1).getClose();
    }

    private double calculateVolatilityPenalty(List<OHLCV> history) {
        if (history == null || history.size() < 40) {
            return 0.0;
        }
        int start = Math.max(1, history.size() - 60);
        List<Double> returns = new ArrayList<>();
        for (int i = start; i < history.size(); i++) {
            Double prev = history.get(i - 1).getClose();
            Double curr = history.get(i).getClose();
            if (prev != null && curr != null && prev > 0) {
                returns.add(Math.log(curr / prev));
            }
        }
        if (returns.size() < 20) {
            return 0.0;
        }
        double mean = returns.stream().mapToDouble(d -> d).average().orElse(0.0);
        double variance = returns.stream().mapToDouble(d -> Math.pow(d - mean, 2)).average().orElse(0.0);
        double annualizedVolPct = Math.sqrt(variance) * Math.sqrt(252) * 100.0;
        return clamp((annualizedVolPct - 35.0) / 50.0, 0.0, 0.45);
    }

    private double normalizeReturn(Double ret, double denominator) {
        if (ret == null || denominator <= 0) {
            return 0.0;
        }
        return clamp(ret / denominator, -1.0, 1.0);
    }

    private String toLabel(double score) {
        if (score >= 0.35) return "bullish";
        if (score <= -0.35) return "bearish";
        return "neutral";
    }

    private String toLowerString(Object value) {
        if (value == null) {
            return "";
        }
        return String.valueOf(value).toLowerCase(Locale.US);
    }

    private Double toPct(Double value) {
        if (value == null) {
            return null;
        }
        return round(value * 100.0);
    }

    private Double getIndicatorDouble(Map<String, Object> indicators, String key) {
        if (indicators == null || key == null || !indicators.containsKey(key)) {
            return null;
        }
        Object value = indicators.get(key);
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        try {
            return Double.parseDouble(String.valueOf(value));
        } catch (Exception e) {
            return null;
        }
    }

    private Integer getIndicatorInt(Map<String, Object> indicators, String key) {
        if (indicators == null || key == null || !indicators.containsKey(key)) {
            return null;
        }
        Object value = indicators.get(key);
        if (value instanceof Number number) {
            return number.intValue();
        }
        try {
            return Integer.parseInt(String.valueOf(value));
        } catch (Exception e) {
            return null;
        }
    }

    private EventIngestionContext buildEventIngestionContext(Map<String, Object> payload) {
        if (payload == null || payload.isEmpty()) {
            return EventIngestionContext.empty();
        }

        String status = String.valueOf(payload.getOrDefault("status", "unknown"));
        int eventCount = toInt(payload.get("event_count"), 0);
        int highSeverityCount = toInt(payload.get("high_severity_count"), 0);
        double riskScore = clamp(toDouble(payload.get("composite_risk_score"), 0.0), 0.0, 1.0);
        double sentimentScore = clamp(toDouble(payload.get("composite_sentiment_score"), 0.0), -1.0, 1.0);
        double regulatoryPressure = clamp(toDouble(payload.get("regulatory_pressure_score"), 0.0), 0.0, 1.0);
        double forecastAdjustmentPct = clamp(toDouble(payload.get("forecast_adjustment_pct"), 0.0), -0.15, 0.10);
        int macroEventCount = toInt(payload.get("macro_event_count"), 0);
        double macroRiskScore = clamp(toDouble(payload.get("macro_risk_score"), 0.0), 0.0, 1.0);
        double macroAdjustmentPct = clamp(toDouble(payload.get("macro_adjustment_pct"), 0.0), -0.15, 0.10);
        boolean oilInputSensitive = toBoolean(payload.get("oil_input_sensitive"), false);
        boolean oilOutputSensitive = toBoolean(payload.get("oil_output_sensitive"), false);
        boolean supplyChainSensitive = toBoolean(payload.get("supply_chain_sensitive"), false);
        boolean geopoliticsSensitive = toBoolean(payload.get("geopolitics_sensitive"), false);
        double macroRelevance = clamp(toDouble(payload.get("macro_relevance"), 0.0), 0.0, 1.0);

        List<String> sources = toStringList(payload.get("sources"), 6);
        Map<String, Integer> tagCounts = toStringIntMap(payload.get("tag_counts"), 16);
        List<String> topSignals = toStringList(payload.get("top_signals"), 8);
        List<Map<String, Object>> events = toMapList(payload.get("events"), 12);

        return new EventIngestionContext(
                status,
                sources,
                eventCount,
                highSeverityCount,
                riskScore,
                sentimentScore,
                regulatoryPressure,
                forecastAdjustmentPct,
                macroEventCount,
                macroRiskScore,
                macroAdjustmentPct,
                oilInputSensitive,
                oilOutputSensitive,
                supplyChainSensitive,
                geopoliticsSensitive,
                macroRelevance,
                tagCounts,
                topSignals,
                events
        );
    }

    private int toInt(Object value, int fallback) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        try {
            return Integer.parseInt(String.valueOf(value));
        } catch (Exception e) {
            return fallback;
        }
    }

    private double toDouble(Object value, double fallback) {
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        try {
            return Double.parseDouble(String.valueOf(value));
        } catch (Exception e) {
            return fallback;
        }
    }

    private boolean toBoolean(Object value, boolean fallback) {
        if (value instanceof Boolean bool) {
            return bool;
        }
        if (value instanceof Number number) {
            return number.intValue() != 0;
        }
        if (value != null) {
            String text = String.valueOf(value).toLowerCase(Locale.US).trim();
            if ("true".equals(text) || "yes".equals(text) || "1".equals(text)) {
                return true;
            }
            if ("false".equals(text) || "no".equals(text) || "0".equals(text)) {
                return false;
            }
        }
        return fallback;
    }

    private List<String> toStringList(Object value, int limit) {
        if (!(value instanceof List<?> list) || list.isEmpty()) {
            return List.of();
        }
        List<String> out = new ArrayList<>();
        for (Object item : list) {
            if (item == null) {
                continue;
            }
            String text = String.valueOf(item).trim();
            if (!text.isEmpty()) {
                out.add(text);
            }
            if (out.size() >= limit) {
                break;
            }
        }
        return out;
    }

    private Map<String, Integer> toStringIntMap(Object value, int limit) {
        if (!(value instanceof Map<?, ?> map) || map.isEmpty()) {
            return Map.of();
        }
        Map<String, Integer> out = new HashMap<>();
        int count = 0;
        for (Map.Entry<?, ?> entry : map.entrySet()) {
            if (entry.getKey() == null) {
                continue;
            }
            String key = String.valueOf(entry.getKey()).trim();
            if (key.isEmpty()) {
                continue;
            }
            int v = toInt(entry.getValue(), 0);
            out.put(key, v);
            count++;
            if (count >= limit) {
                break;
            }
        }
        return out;
    }

    private List<Map<String, Object>> toMapList(Object value, int limit) {
        if (!(value instanceof List<?> list) || list.isEmpty()) {
            return List.of();
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object item : list) {
            if (item instanceof Map<?, ?> itemMap) {
                Map<String, Object> normalized = new HashMap<>();
                for (Map.Entry<?, ?> entry : itemMap.entrySet()) {
                    if (entry.getKey() != null) {
                        normalized.put(String.valueOf(entry.getKey()), entry.getValue());
                    }
                }
                out.add(normalized);
            }
            if (out.size() >= limit) {
                break;
            }
        }
        return out;
    }

    private double clamp(double value, double min, double max) {
        return Math.max(min, Math.min(max, value));
    }

    private double round(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private record EventIngestionContext(String status,
                                         List<String> sources,
                                         int eventCount,
                                         int highSeverityCount,
                                         double riskScore,
                                         double sentimentScore,
                                         double regulatoryPressureScore,
                                         double forecastAdjustmentPct,
                                         int macroEventCount,
                                         double macroRiskScore,
                                         double macroAdjustmentPct,
                                         boolean oilInputSensitive,
                                         boolean oilOutputSensitive,
                                         boolean supplyChainSensitive,
                                         boolean geopoliticsSensitive,
                                         double macroRelevance,
                                         Map<String, Integer> tagCounts,
                                         List<String> topSignals,
                                         List<Map<String, Object>> events) {
        private static EventIngestionContext empty() {
            return new EventIngestionContext(
                    "unavailable",
                    List.of(),
                    0,
                    0,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    0,
                    0.0,
                    0.0,
                    false,
                    false,
                    false,
                    false,
                    0.0,
                    Map.of(),
                    List.of(),
                    List.of()
            );
        }
    }

    private record DrawdownContext(double currentDrawdownPct,
                                   double worstDrawdownPct,
                                   int eventsBelowThreshold,
                                   double historicalMarketSentiment,
                                   double drawdownPressure,
                                   int stockSpecificEvents,
                                   int governanceShockEvents,
                                   double avgStockSpecificRecoveryDays,
                                   double stockSpecificResilienceScore,
                                   String dominantDriver,
                                   List<Map<String, Object>> events) {
    }
}
