package com.example.stockanalysis.service;

import com.example.stockanalysis.model.*;
import io.micrometer.common.util.StringUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import tech.tablesaw.api.Table;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class StockAnalysisService {

    private final MarketDataService marketDataService;
    private final MLClient mlClient;
    private final GovernanceService governanceService;
    private final FinancialService financialService;
    private final ValuationService valuationService;
    private final MarketService marketService;
    private final BuffettService buffettService;
    private final RedFlagsService redFlagsService;
    private final SignalGeneratorService signalGeneratorService;
    private final ExplainabilityService explainabilityService;
    private final SentimentContextService sentimentContextService;

    private static final String EXPLANATION_FALLBACK = "Explanation not available.";

    public AnalysisResult analyzeStock(String symbol, UserProfile userProfile, boolean includeML) {
        // 1. Fetch Data
        // Price History (Java MarketDataService)
        List<OHLCV> stockHistory = marketDataService.getPriceHistory(symbol, 5); // 5 years
        List<OHLCV> niftyHistory = marketDataService.getPriceHistory("^NSEI", 5);

        // Financials (Python ML Service)
        // We still fetch financials as they are needed for basic analysis
        MLClient.StockFinancials stockDetails = mlClient.getFinancials(symbol);
        Map<String, Table> financials = stockDetails.financials;
        Map<String, Object> mlInfo = stockDetails.info;

        // Shareholding (Python ML Service - not fully implemented in MLClient yet,
        // using Mock/Fallback or direct call if available)
        // Ideally MLClient should have getShareholding(symbol) returning
        // List<ShareholdingPattern>
        // For now, assuming RedFlagsService handles basic check or we pass empty list
        // if not available
        List<ShareholdingPattern> shareholding = Collections.emptyList(); // Todo: Implement fetching

        // Stock Info (Basic info from market data or constructing it)
        Stock stock = marketDataService.getStockDetails(symbol);
        Map<String, Object> stockInfo = new HashMap<>();
        stockInfo.put("symbol", stock.getSymbol());
        stockInfo.put("name", stock.getName());

        // Fetch detailed fundamentals from ML Service (Yahoo via Python)
        if (mlInfo != null) {
            stockInfo.putAll(mlInfo);
        }

        // Ensure defaults if missing from fundamentals
        stockInfo.putIfAbsent("sector", stock.getSector());
        stockInfo.putIfAbsent("industry", "Unknown");

        if (!stockHistory.isEmpty()) {
            stockInfo.put("current_price", stockHistory.get(stockHistory.size() - 1).getClose());
        }

        // Normalize common fundamentals to stable internal keys before defaults.
        Double peRatio = firstPositiveDouble(stockInfo, "pe_ratio", "trailingPE", "forwardPE", "priceEpsCurrentYear");
        if (peRatio != null) {
            stockInfo.put("pe_ratio", peRatio);
        }
        Double pbRatio = firstPositiveDouble(stockInfo, "pb_ratio", "priceToBook");
        if (pbRatio != null) {
            stockInfo.put("pb_ratio", pbRatio);
        }
        Double pegRatio = firstPositiveDouble(stockInfo, "peg_ratio", "trailingPegRatio");
        if (pegRatio != null) {
            stockInfo.put("peg_ratio", pegRatio);
        }

        // marketCap from Yahoo is in absolute currency units; convert to Crores for
        // downstream rules.
        if (!stockInfo.containsKey("market_cap_cr")) {
            Double rawMarketCap = firstPositiveDouble(stockInfo, "marketCap");
            if (rawMarketCap != null) {
                stockInfo.put("market_cap_cr", rawMarketCap / 1.0e7);
            }
        }

        // Conservative defaults only when no provider value is available.
        stockInfo.putIfAbsent("pe_ratio", 20.0);
        stockInfo.putIfAbsent("market_cap_cr", 5000.0);

        // 2. Dimension Analysis
        GovernanceScore gov = governanceService.analyze(stockInfo, shareholding);
        FinancialScore fin = financialService.analyze(symbol, financials, stockInfo);
        ValuationScore val = valuationService.analyze(stockInfo, financials);
        MarketScore mkt = marketService.analyze(symbol, stockHistory, niftyHistory);

        // 2.1 Event ingestion + Sentiment Context
        Map<String, Object> eventSignals = mlClient.getEventSignals(symbol, stockInfo);
        SentimentContext sentimentContext = sentimentContextService.analyze(
                symbol,
                stockInfo,
                stockHistory,
                niftyHistory,
                eventSignals
        );

        // 3. Rule-Based Analysis
        BuffettChecklistResult buffett = buffettService.analyze(stockInfo, financials);
        List<RedFlag> redFlags = redFlagsService.analyze(shareholding, financials);

        // 4. Signal Generation
        SignalResult signal = signalGeneratorService.generateSignal(userProfile, gov, fin, val, mkt, redFlags);

        // 5. Explainability (Rule-Based + LLM)
        ExplainabilityReport report = explainabilityService.generateExplanation(signal, userProfile, gov, fin, val, mkt,
                redFlags);

        // Attach sentiment rationale into explainability dimensions for ML Insight tab
        Map<String, String> dimensionBreakdown = report.getDimensionBreakdown() != null
                ? new HashMap<>(report.getDimensionBreakdown())
                : new HashMap<>();
        dimensionBreakdown.put("sentiment_context", sentimentContext.getForecastAdjustmentReason());
        report.setDimensionBreakdown(dimensionBreakdown);

        // Enhance with LLM explanation if available AND requested
        if (includeML) {
            Map<String, Object> scores = new HashMap<>();
            scores.put("governance", gov.getOverallScore());
            scores.put("financial", fin.getOverallScore());
            scores.put("valuation", val.getOverallScore());
            scores.put("market", mkt.getOverallScore());

            Map<String, Object> profileMap = new HashMap<>();
            profileMap.put("risk_appetite", userProfile.getRiskAppetite());
            profileMap.put("holding_period", userProfile.getHoldingPeriod());

            String aiExplanation = mlClient.getExplanation(
                    symbol,
                    signal.getSignal(),
                    scores,
                    profileMap,
                    signal.getConfidence()
            );
            String cleanedAiExplanation = normalizeAiExplanation(aiExplanation);
            String sentimentSummary = sentimentContextService.buildMlInsightSummary(sentimentContext);
            if (isUsableAiExplanation(cleanedAiExplanation)) {
                report.setSummary(appendSentimentSummary(cleanedAiExplanation, sentimentSummary));
            } else {
                report.setSummary(appendSentimentSummary(report.getSummary(), sentimentSummary));
            }
        } else {
            String sentimentSummary = sentimentContextService.buildMlInsightSummary(sentimentContext);
            report.setSummary(appendSentimentSummary(report.getSummary(), sentimentSummary));
        }

        // 6. Forecasting (Chronos-T5)
        ForecastResult forecast = null;
        if (includeML) {
            // Extract close prices from history for forecasting
            List<Double> closePrices = stockHistory.stream().map(OHLCV::getClose).collect(Collectors.toList());
            forecast = mlClient.getForecast(symbol, closePrices);
            forecast = sentimentContextService.applyToForecast(forecast, sentimentContext);
        } else {
            // Return empty/null forecast if ML is disabled
            forecast = new ForecastResult(symbol, new java.util.ArrayList<>(), new java.util.ArrayList<>(),
                    new java.util.ArrayList<>(), "ML Forecasting Disabled", null);
        }

        // 7. Build Result
        return AnalysisResult.builder()
                .symbol(symbol)
                .overallScore(signal.getCompositeScore())
                .signal(signal)
                .governance(gov)
                .financial(fin)
                .valuation(val)
                .market(mkt)
                .buffettChecklist(buffett)
                .redFlags(redFlags)
                .explanation(report)
                .forecast(forecast)
                .sentimentContext(sentimentContext)
                .userProfile(userProfile)
                .stockInfo(stockInfo)
                .priceHistory(stockHistory)
                .build();
    }

    private boolean isUsableAiExplanation(String text) {
        if (!StringUtils.isNotBlank(text)) {
            return false;
        }
        if (EXPLANATION_FALLBACK.equalsIgnoreCase(text.trim())) {
            return false;
        }
        String normalized = text.toLowerCase();
        return !normalized.contains("http 503")
                && !normalized.contains("model not loaded")
                && !normalized.contains("unavailable due to error");
    }

    private String normalizeAiExplanation(String text) {
        if (!StringUtils.isNotBlank(text)) {
            return "";
        }

        String cleaned = text
                .replace("```", " ")
                .replaceAll("(?m)^\\s{0,3}#{1,6}\\s*", "")
                .replaceAll("(?m)^\\s*[-*•]\\s+", "")
                .replaceAll("\\*\\*(.*?)\\*\\*", "$1")
                .replaceAll("\\*(.*?)\\*", "$1")
                .replaceAll("`([^`]*)`", "$1")
                .replaceAll("\\s+", " ")
                .replaceAll("(\\d)\\.\\s+(\\d)", "$1.$2")
                .trim();

        String lower = cleaned.toLowerCase(Locale.US);
        if (lower.startsWith("executive summary")) {
            cleaned = cleaned.substring("executive summary".length()).replaceFirst("^[\\s:\\-]+", "").trim();
        }
        return enforceCompleteSentences(cleaned);
    }

    private String enforceCompleteSentences(String text) {
        if (!StringUtils.isNotBlank(text)) {
            return "";
        }

        String normalized = text
                .replaceAll("[\\s,;:\\-]+$", "")
                .trim();
        if (!StringUtils.isNotBlank(normalized)) {
            return "";
        }

        if (normalized.matches(".*[.!?]$")) {
            return normalized;
        }

        int lastPeriod = normalized.lastIndexOf('.');
        int lastExclaim = normalized.lastIndexOf('!');
        int lastQuestion = normalized.lastIndexOf('?');
        int lastSentenceStop = Math.max(lastPeriod, Math.max(lastExclaim, lastQuestion));

        // If the trailing tail is very short, treat it as likely truncation and trim.
        if (lastSentenceStop >= 20) {
            String tail = normalized.substring(lastSentenceStop + 1).trim();
            int tailWords = tail.isEmpty() ? 0 : tail.split("\\s+").length;
            boolean tailLooksFragment = tailWords > 0 && tailWords <= 4 && !tail.matches(".*\\d.*");
            if (tailLooksFragment) {
                String trimmed = normalized.substring(0, lastSentenceStop + 1).trim();
                if (StringUtils.isNotBlank(trimmed)) {
                    return trimmed;
                }
            }
        }

        return normalized.endsWith(".") ? normalized : normalized + ".";
    }

    private String appendSentimentSummary(String baseText, String sentimentSummary) {
        String base = StringUtils.isNotBlank(baseText) ? baseText.trim() : "";
        String sentiment = StringUtils.isNotBlank(sentimentSummary) ? sentimentSummary.trim() : "";

        if (!StringUtils.isNotBlank(sentiment)) {
            return enforceCompleteSentences(base);
        }
        if (!StringUtils.isNotBlank(base)) {
            return enforceCompleteSentences(sentiment);
        }

        String lowerBase = base.toLowerCase(Locale.US);
        if (lowerBase.contains("sentiment context:") || lowerBase.contains("sentiment-adjusted forecast")) {
            return enforceCompleteSentences(base);
        }

        return enforceCompleteSentences((base + " " + sentiment).replaceAll("\\s+", " ").trim());
    }

    private Double firstPositiveDouble(Map<String, Object> map, String... keys) {
        if (map == null || keys == null) {
            return null;
        }
        for (String key : keys) {
            Object val = map.get(key);
            Double asDouble = asDouble(val);
            if (asDouble != null && asDouble > 0) {
                return asDouble;
            }
        }
        return null;
    }

    private Double asDouble(Object value) {
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        if (value instanceof String text) {
            try {
                return Double.parseDouble(text);
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }
}
