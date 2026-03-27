export interface Stock {
    symbol: string;
    name: string;
    sector: string;
    industry: string;
    currentPrice: number;
    marketCap: number;
    peRatio: number;
    dividendYield: number;
    category?: string;
    issuer?: string;
    instrumentType?: string;
    isin?: string;
    listingDate?: string;
    nav?: string;
}

export interface ForecastResult {
    symbol: string;
    forecast: number[];
    lowerBound: number[];
    upperBound: number[];
    error?: string | null;
    sentiment_adjustment?: {
        applied: boolean;
        adjustment_pct: number;
        overall_label: string;
        overall_score: number;
        us_export_exposure: boolean;
        us_export_exposure_score: number;
        reason: string;
        drivers: string[];
        components: {
            internal: number;
            local: number;
            us_market: number;
            geopolitics: number;
        };
    };
}

export interface SentimentContext {
    overallScore: number;
    overallLabel: string;
    internalSentiment: number;
    localMarketSentiment: number;
    usMarketSentiment: number;
    geopoliticsSentiment: number;
    usExportExposure: boolean;
    usExportExposureScore: number;
    forecastAdjustmentPct: number;
    forecastAdjustmentReason: string;
    keyDrivers: string[];
    indicators: Record<string, unknown>;
}

export interface AnalysisResult {
    symbol: string;
    signal: SignalResult;
    governance: GovernanceResult;
    financial: FinancialResult;
    valuation: ValuationResult;
    market: MarketResult;
    red_flags?: RedFlag[];
    redFlags?: RedFlag[];
    buffettChecklist: BuffettAnalysisResult;
    explanation: ExplainabilityReport;
    forecast?: ForecastResult;
    stock_info?: StockInfo;
    price_history?: any[];
    sentiment_context?: SentimentContext;
    user_profile?: UserProfile;
    userProfile?: UserProfile;
    overallScore: number;
}

export interface Fundamentals {
    market_cap?: number;
    pe_ratio?: number;
    forward_pe?: number;
    peg_ratio?: number;
    price_to_book?: number;
    book_value?: number;
    eps?: number;
    dividend_yield?: number;
    beta?: number;
    "52_week_high"?: number;
    "52_week_low"?: number;
    avg_volume?: number;
    current_price?: number;
    target_mean_price?: number;
    recommendation_mean?: number;
    recommendation_key?: string;
    total_revenue?: number;
    debt_to_equity?: number;
    return_on_equity?: number;
    profit_margins?: number;
    sector?: string;
    industry?: string;
    currency?: string;
    exchange?: string;
    error?: string;
    [key: string]: any;
}

export interface Indicators {
    rsi_14?: number;
    macd?: number;
    macd_signal?: number;
    macd_hist?: number;
    sma_50?: number;
    sma_200?: number;
    ema_20?: number;
    bb_upper?: number;
    bb_middle?: number;
    bb_lower?: number;
    trend?: string;
    [key: string]: any;
}

export interface StockInfo {
    symbol: string;
    name?: string;
    current_price: number;
    market_cap_cr: number;
    pe_ratio: number;
    sector: string;
    industry: string;
    city?: string;
    longBusinessSummary?: string;
}

export interface SignalResult {
    signal: string; // BUY, HOLD, AVOID, SELL
    confidence: number;
    composite_score?: number;
    compositeScore?: number;
    key_positives?: string[];
    keyPositives?: string[];
    key_negatives?: string[];
    keyNegatives?: string[];
    dimension_scores?: Record<string, number>;
    dimensionScores?: Record<string, number>;
}

export interface GovernanceResult {
    governance_score: number;
    overallScore: number;
    promoter_holding: number;
    pledge_ratio: number;
    // Add other fields as needed
}

export interface FinancialResult {
    financial_score: number;
    overallScore: number;
    revenue_cagr_5y?: number;
    revenue_cagr_3y?: number;
    pat_cagr_5y?: number;
    roe?: number;
    debt_to_equity?: number;
    investable: boolean;
    investable_reasons: string[];
    details?: any; // Flexible for detailed metrics
}

export interface ValuationResult {
    valuation_score: number;
    overallScore: number;
    current_pe?: number;
    fair_value?: number;
    notes?: string;
}

export interface MarketResult {
    market_score: number;
    overallScore: number;
    beta?: number;
}

export interface RedFlag {
    severity: 'high' | 'medium' | 'low';
    description: string;
    flagType?: string;
    actionRequired?: string;
}

export interface BuffettAnalysisResult {
    score: number;
    total_points?: number;
    totalPoints?: number;
    approved: boolean;
    coverage?: number;
    rules: BuffettRuleResult[];
}

export interface BuffettRuleResult {
    name: string;
    category: string;
    passed?: boolean | null;
    status?: string;
    value_display?: string;
    valueDisplay?: string;
    threshold: string;
    notes?: string;
    countsForScore?: boolean;
    weight?: number;
}

export interface ExplainabilityReport {
    summary: string;
    why_not_buy?: string[];
    whyNotBuy?: string[];
    risk_factors?: string[];
    riskFactors?: string[];
    thesis_invalidators?: string[];
    thesisInvalidators?: string[];
    key_positives?: string[];
    keyPositives?: string[];
    key_negatives?: string[];
    keyNegatives?: string[];
    ml_explanation?: string;
    shap_contributions?: any;
}

export interface MLPredictionResult {
    ml_signal: string;
    ml_score: number;
    ml_confidence: number;
    price_trend: string;
    summary: string;
    key_insights: string[];
    price_prediction_5d?: number;
    price_prediction_30d?: number;
    forecast?: any;
    classification?: any;
    layers_used: string[];
    total_inference_time_ms: number;
    errors?: string[];
    success: boolean;
}

export interface UserProfile {
    expectedReturn: number;
    riskAppetite: string;
    holdingPeriod: number;
    marketCapPreference: string;
}
