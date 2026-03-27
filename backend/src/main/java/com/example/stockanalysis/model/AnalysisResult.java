package com.example.stockanalysis.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AnalysisResult {
    private String symbol;
    private SignalResult signal;
    private GovernanceScore governance;
    private FinancialScore financial;
    private ValuationScore valuation;
    private MarketScore market;
    private ExplainabilityReport explanation;
    private BuffettChecklistResult buffettChecklist;
    private List<RedFlag> redFlags;
    private ForecastResult forecast;
    @com.fasterxml.jackson.annotation.JsonProperty("price_history")
    private List<OHLCV> priceHistory;
    private double overallScore;

    @com.fasterxml.jackson.annotation.JsonProperty("stock_info")
    private Map<String, Object> stockInfo;

    @com.fasterxml.jackson.annotation.JsonProperty("sentiment_context")
    private SentimentContext sentimentContext;

    @com.fasterxml.jackson.annotation.JsonProperty("user_profile")
    private UserProfile userProfile;
}
