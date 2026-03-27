export interface Stock {
    symbol: string;
    name: string;
    exchange: string;
    sector: string;
    category?: string;
    issuer?: string;
    instrumentType?: string;
    isin?: string;
    listingDate?: string;
    nav?: string;
}

export interface AnalysisResult {
    symbol: string;
    overallScore: number;
    signal: 'BUY' | 'SELL' | 'HOLD';
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    summary: string;
    dimensionScores: Record<string, number>;
}

export interface GlobalIndexRegion {
    id: string;
    label: string;
    name: string;
    ticker: string;
    timezone: string;
    tradingHours: string;
    marketOpen: boolean;
    value: number | null;
    change: number | null;
    changePct: number | null;
    currency: string | null;
    marketState: string | null;
    asOf: string | null;
    error?: string;
}

export interface GlobalIndicesResponse {
    fetchedAt: string;
    anyMarketOpen: boolean;
    regions: GlobalIndexRegion[];
}

export interface MarketIndexOption {
    label: string;
    value: string;
}
