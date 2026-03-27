import React, { useState, useEffect } from 'react';
import { Box, Typography, Button, CircularProgress, Alert, Paper, Divider } from '@mui/material';
// @ts-ignore
import Plot from 'react-plotly.js';
import { api } from '../../api/client';
import type { AnalysisResult } from '../../types';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { cleanSummaryText } from '../../utils/textFormat';

interface MLInsightTabProps {
    analysis: AnalysisResult;
}

const MLInsightTab: React.FC<MLInsightTabProps> = ({ analysis }) => {
    const symbol = analysis.symbol;
    const [history, setHistory] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [chartType, setChartType] = useState<'line' | 'candlestick'>('candlestick');

    useEffect(() => {
        let isMounted = true;
        const fetchHistory = async () => {
            setLoading(true);
            setError(null);
            try {
                // Fetch 5 years of history by default for detailed charts
                const data = await api.getStockHistory(symbol, 5);
                if (isMounted) {
                    if (Array.isArray(data)) {
                        setHistory(data);
                    } else {
                        // Handle potential object response if backend wraps it
                        setHistory([]);
                        console.error("Unexpected history format:", data);
                        setError("Invalid data format received from server");
                    }
                }
            } catch (err) {
                if (isMounted) {
                    setError("Failed to load price history.");
                    console.error(err);
                }
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        if (symbol) {
            fetchHistory();
        }

        return () => { isMounted = false; };
    }, [symbol]);

    if (loading) return <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}><CircularProgress /></Box>;
    if (error) return <Alert severity="error">{error}</Alert>;
    if (history.length === 0) return <Alert severity="info">No price history available.</Alert>;

    const sentiment = analysis.sentiment_context;
    const fallbackAdjustmentPct = analysis.forecast?.sentiment_adjustment?.adjustment_pct;
    const adjustmentPct =
        sentiment?.forecastAdjustmentPct != null
            ? sentiment.forecastAdjustmentPct * 100
            : typeof fallbackAdjustmentPct === 'number'
                ? fallbackAdjustmentPct
                : 0;

    const overallScore = sentiment?.overallScore ?? analysis.forecast?.sentiment_adjustment?.overall_score ?? 50;
    const overallLabel = (sentiment?.overallLabel ?? analysis.forecast?.sentiment_adjustment?.overall_label ?? 'neutral').toUpperCase();

    const formatSignedPct = (value: number): string => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;

    const forecastError = analysis.forecast?.error?.trim() ?? '';
    const isMlForecastDisabled = forecastError.toLowerCase() === 'ml forecasting disabled';
    const summaryText = cleanSummaryText(analysis.explanation?.summary, 'Analysis complete.');
    const adjustedForecastPct = typeof analysis.forecast?.sentiment_adjustment?.adjustment_pct === 'number'
        ? analysis.forecast.sentiment_adjustment.adjustment_pct
        : adjustmentPct;

    const toNumber = (value: unknown): number | null => {
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value === 'string' && value.trim()) {
            const parsed = Number(value);
            if (Number.isFinite(parsed)) return parsed;
        }
        return null;
    };

    const sentimentLabel = (value: number | null | undefined): string => {
        if (value == null) return 'NEUTRAL';
        if (value >= 0.35) return 'BULLISH';
        if (value <= -0.35) return 'BEARISH';
        return 'NEUTRAL';
    };

    const railPercent = (value: number | null | undefined): number => {
        if (value == null) return 50;
        const normalized = ((value + 1) / 2) * 100;
        return Math.max(0, Math.min(100, normalized));
    };

    const indicators = (sentiment?.indicators ?? {}) as Record<string, unknown>;
    const drawdownEvents = toNumber(indicators.drawdown_events_below_5pct) ?? 0;
    const worstDrawdown = toNumber(indicators.worst_drawdown_pct) ?? 0;
    const currentDrawdown = toNumber(indicators.current_drawdown_pct) ?? 0;
    const drawdownSentimentScore = toNumber(indicators.drawdown_historical_sentiment);
    const drawdownSentimentLabelRaw = indicators.drawdown_historical_sentiment_label;
    const drawdownSentimentLabel = typeof drawdownSentimentLabelRaw === 'string'
        ? drawdownSentimentLabelRaw.toUpperCase()
        : sentimentLabel(drawdownSentimentScore);
    const eventNewsCount = toNumber(indicators.event_news_count) ?? 0;
    const eventNewsRiskScore = toNumber(indicators.event_news_risk_score);
    const eventNewsRegPressure = toNumber(indicators.event_news_regulatory_pressure);
    const eventNewsLiveAdjustmentPct = toNumber(indicators.event_news_live_adjustment_pct);
    const macroEventCount = toNumber(indicators.event_macro_count) ?? 0;
    const macroRiskScore = toNumber(indicators.event_macro_risk_score);
    const macroAdjustmentPct = toNumber(indicators.event_macro_adjustment_pct);
    const macroRelevance = toNumber(indicators.macro_relevance);
    const oilInputSensitive = Boolean(indicators.oil_input_sensitive);
    const oilOutputSensitive = Boolean(indicators.oil_output_sensitive);
    const supplyChainSensitive = Boolean(indicators.supply_chain_sensitive);
    const geopoliticsSensitive = Boolean(indicators.geopolitics_sensitive);
    const exposureLabels = [
        oilInputSensitive ? 'OIL INPUT' : null,
        oilOutputSensitive ? 'OIL OUTPUT' : null,
        supplyChainSensitive ? 'SUPPLY CHAIN' : null,
        geopoliticsSensitive ? 'GEO' : null
    ].filter(Boolean) as string[];
    const eventTagEntries = (() => {
        const raw = indicators.event_news_tag_counts;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [] as Array<{ tag: string; count: number }>;
        return Object.entries(raw as Record<string, unknown>)
            .map(([tag, count]) => ({
                tag: tag.replace(/_/g, ' ').toUpperCase(),
                count: toNumber(count) ?? 0
            }))
            .filter((item) => item.count > 0)
            .sort((a, b) => b.count - a.count);
    })();
    const eventTopSignals = Array.isArray(indicators.event_news_top_signals)
        ? (indicators.event_news_top_signals as unknown[])
            .map((item) => String(item ?? '').trim())
            .filter((item) => item.length > 0)
            .slice(0, 3)
        : [];

    const summaryFirstSentence = summaryText.match(/^[^.!?]+[.!?]/)?.[0]?.trim();
    const riskProfile = summaryText.match(/\b(low|medium|high)\s+risk profile\b/i)?.[1]?.toLowerCase() ?? 'medium';
    const summaryNarrative = summaryFirstSentence
        ? summaryFirstSentence
        : `Based on a ${riskProfile} risk profile, the stock maintains a ${overallLabel.toLowerCase()} stance.`;
    const drawdownNarrative = Math.abs(currentDrawdown) > 20
        ? 'Current drawdown metrics remain elevated versus historical norms.'
        : 'Current drawdown metrics are within historical standard deviations.';
    const primarySignal = analysis.signal?.signal ?? 'HOLD';
    const compositeScoreValue = analysis.signal?.compositeScore ?? analysis.signal?.composite_score ?? analysis.overallScore ?? 0;
    const compositeScore = Math.round(compositeScoreValue);

    const sentimentRails = sentiment ? [
        { label: 'Internal', value: sentiment.internalSentiment, valueLabel: sentimentLabel(sentiment.internalSentiment) },
        { label: 'Local', value: sentiment.localMarketSentiment, valueLabel: sentimentLabel(sentiment.localMarketSentiment) },
        { label: 'US Market', value: sentiment.usMarketSentiment, valueLabel: sentimentLabel(sentiment.usMarketSentiment) },
        { label: 'Geopolitics', value: sentiment.geopoliticsSentiment, valueLabel: sentimentLabel(sentiment.geopoliticsSentiment) },
        { label: 'Drawdown', value: drawdownSentimentScore, valueLabel: drawdownSentimentLabel }
    ] : [];

    // Prepare data for Plotly
    const dates = history.map(item => item.date);
    const opens = history.map(item => item.open);
    const highs = history.map(item => item.high);
    const lows = history.map(item => item.low);
    const closes = history.map(item => item.close);

    const priceTrace: any = {
        x: dates,
        type: chartType === 'candlestick' ? 'candlestick' : 'scatter',
        name: symbol,
        showlegend: true
    };

    if (chartType === 'candlestick') {
        priceTrace.open = opens;
        priceTrace.high = highs;
        priceTrace.low = lows;
        priceTrace.close = closes;
    } else {
        priceTrace.y = closes;
        priceTrace.mode = 'lines';
    }

    const traces = [priceTrace];

    // Add Forecast Trace if available
    if (analysis.forecast && analysis.forecast.forecast && analysis.forecast.forecast.length > 0) {
        const lastDate = new Date(dates[dates.length - 1]);
        const forecastDates = analysis.forecast.forecast.map((_, i) => {
            const d = new Date(lastDate);
            d.setDate(d.getDate() + i + 1);
            return d.toISOString().split('T')[0];
        });

        const forecastTrace: any = {
            x: forecastDates,
            y: analysis.forecast.forecast,
            type: 'scatter',
            mode: 'lines',
            name: 'ML Forecast',
            line: { color: '#6366f1', dash: 'dot', width: 2.5 }
        };

        // Confidence Interval (Upper/Lower Bound)
        // Note: Plotly filled area requires a specific order or separate traces
        // Simple implementation: Just lines for now or a filled area if data exists
        if (analysis.forecast.upperBound && analysis.forecast.lowerBound) {
            const upperTrace: any = {
                x: forecastDates,
                y: analysis.forecast.upperBound,
                type: 'scatter',
                mode: 'lines',
                marker: { color: "444" },
                showlegend: false,
                line: { width: 0 },
                name: 'Upper Bound'
            };
            const lowerTrace: any = {
                x: forecastDates,
                y: analysis.forecast.lowerBound,
                type: 'scatter',
                mode: 'lines',
                marker: { color: "444" },
                line: { width: 0 },
                fill: 'tonexty',
                fillcolor: 'rgba(99, 102, 241, 0.15)',
                name: 'Confidence Interval'
            };
            traces.push(upperTrace);
            traces.push(lowerTrace);
        }

        traces.push(forecastTrace);
    }

    return (
        <Box sx={{ py: 2, px: { xs: 0, md: 0.5 } }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2.25 }}>
                <Typography variant="h6" fontWeight={800} sx={{ display: 'flex', alignItems: 'center', gap: 1, color: '#1f2937' }}>
                    <AutoAwesomeIcon sx={{ color: '#f97316', fontSize: 20 }} />
                    ML Insights & Forecast
                </Typography>

                <Box sx={{ display: 'inline-flex', p: 0.5, bgcolor: '#eef1f6', borderRadius: 2, gap: 0.5 }}>
                    <Button
                        size="small"
                        variant={chartType === 'line' ? 'contained' : 'text'}
                        onClick={() => setChartType('line')}
                        sx={{
                            minWidth: 54,
                            borderRadius: 1.5,
                            textTransform: 'none',
                            fontWeight: 700,
                            color: chartType === 'line' ? '#ffffff' : '#64748b',
                            bgcolor: chartType === 'line' ? '#5b61f6' : 'transparent'
                        }}
                    >
                        Line
                    </Button>
                    <Button
                        size="small"
                        variant={chartType === 'candlestick' ? 'contained' : 'text'}
                        onClick={() => setChartType('candlestick')}
                        sx={{
                            minWidth: 62,
                            borderRadius: 1.5,
                            textTransform: 'none',
                            fontWeight: 700,
                            color: chartType === 'candlestick' ? '#ffffff' : '#64748b',
                            bgcolor: chartType === 'candlestick' ? '#5b61f6' : 'transparent'
                        }}
                    >
                        Candle
                    </Button>
                </Box>
            </Box>

            {analysis.explanation?.summary && (
                <Paper
                    elevation={0}
                    sx={{
                        p: { xs: 2, md: 2.8 },
                        mb: 2.25,
                        bgcolor: '#f3f1fa',
                        border: '1px solid #e4e0f0',
                        borderRadius: 3
                    }}
                >
                    <Typography
                        variant="subtitle2"
                        sx={{ color: '#f97316', letterSpacing: 1.1, fontSize: 12, mb: 1.4 }}
                        fontWeight={800}
                    >
                        AI ANALYSIS SUMMARY
                    </Typography>

                    {sentiment ? (
                        <>
                            <Box
                                sx={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'flex-start',
                                    gap: 2,
                                    flexWrap: 'wrap',
                                    mb: 2.25
                                }}
                            >
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.8, flexWrap: 'wrap' }}>
                                    <Box
                                        sx={{
                                            px: 2.1,
                                            py: 0.8,
                                            borderRadius: 1.6,
                                            border: '1px solid #fdc58a',
                                            bgcolor: '#ffe5cc'
                                        }}
                                    >
                                        <Typography sx={{ fontSize: 36, lineHeight: 1, fontWeight: 900, color: '#f97316' }}>
                                            {primarySignal}
                                        </Typography>
                                    </Box>
                                    <Box>
                                        <Typography sx={{ fontSize: 48, lineHeight: 1, fontWeight: 900, color: '#101828' }}>
                                            {compositeScore}
                                            <Box component="span" sx={{ color: '#98a2b3', fontSize: 36, fontWeight: 700 }}>/100</Box>
                                        </Typography>
                                        <Typography sx={{ color: '#667085', fontSize: 18, fontWeight: 600 }}>
                                            Composite Score
                                        </Typography>
                                    </Box>
                                </Box>

                                <Box sx={{ display: 'flex', gap: 1.1, flexWrap: 'wrap' }}>
                                    {[
                                        { label: 'SENTIMENT', value: `${Math.round(overallScore)}/100`, tone: '#344054' },
                                        { label: 'FORECAST BIAS', value: formatSignedPct(adjustmentPct), tone: adjustmentPct < 0 ? '#ef4444' : '#16a34a' },
                                        { label: 'ADJ. FORECAST', value: formatSignedPct(adjustedForecastPct), tone: adjustedForecastPct < 0 ? '#ef4444' : '#16a34a' }
                                    ].map((item) => (
                                        <Box
                                            key={item.label}
                                            sx={{
                                                borderRadius: 1.8,
                                                border: '1px solid #d6deeb',
                                                bgcolor: '#f0f2f8',
                                                px: 1.8,
                                                py: 1.1,
                                                minWidth: 130
                                            }}
                                        >
                                            <Typography sx={{ fontSize: 12, letterSpacing: 1, color: '#94a3b8', fontWeight: 800 }}>
                                                {item.label}
                                            </Typography>
                                            <Typography sx={{ fontSize: 32, lineHeight: 1, color: item.tone, fontWeight: 900, mt: 0.3 }}>
                                                {item.value}
                                            </Typography>
                                        </Box>
                                    ))}
                                </Box>
                            </Box>

                            <Box
                                sx={{
                                    display: 'grid',
                                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0,1fr))', lg: 'repeat(5, minmax(0,1fr))' },
                                    gap: 1.4,
                                    mb: 2
                                }}
                            >
                                {sentimentRails.map((metric) => (
                                    <Box key={metric.label}>
                                        <Typography sx={{ color: '#66768f', fontSize: 22, fontWeight: 700, mb: 0.7 }}>
                                            {metric.label}
                                        </Typography>
                                        <Box sx={{ height: 10, borderRadius: 999, bgcolor: '#d7dfeb', overflow: 'hidden' }}>
                                            <Box
                                                sx={{
                                                    height: '100%',
                                                    width: `${railPercent(metric.value)}%`,
                                                    bgcolor: '#91a0b8'
                                                }}
                                            />
                                        </Box>
                                        <Typography
                                            sx={{
                                                textAlign: 'center',
                                                mt: 0.6,
                                                color: '#97a4ba',
                                                fontSize: 15,
                                                fontWeight: 800,
                                                letterSpacing: 0.8
                                            }}
                                        >
                                            {metric.valueLabel}
                                        </Typography>
                                    </Box>
                                ))}
                            </Box>

                            <Divider sx={{ my: 1.8, borderColor: '#dddbea' }} />

                            <Box
                                sx={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'flex-start',
                                    gap: 1.5,
                                    flexWrap: 'wrap'
                                }}
                            >
                                <Typography sx={{ color: '#5f7088', fontSize: 24, lineHeight: 1.55, flex: 1, minWidth: 260 }}>
                                    {summaryNarrative} {drawdownNarrative}
                                </Typography>

                                <Box
                                    sx={{
                                        borderRadius: 1.8,
                                        border: '1px solid #f5c5be',
                                        bgcolor: '#fce8e5',
                                        px: 1.8,
                                        py: 1.1,
                                        minWidth: 250
                                    }}
                                >
                                    <Typography sx={{ fontSize: 14, fontWeight: 800, color: '#ef4444', letterSpacing: 0.2 }}>
                                        Drawdown Events: {Math.round(drawdownEvents)}
                                        <Box component="span" sx={{ color: '#f59f98', px: 1 }}>|</Box>
                                        Worst: {worstDrawdown > 0 ? '+' : ''}{worstDrawdown.toFixed(1)}%
                                    </Typography>
                                </Box>
                            </Box>

                            <Box
                                sx={{
                                    mt: 2.2,
                                    borderRadius: 1.8,
                                    border: '1px solid #d4caea',
                                    bgcolor: '#ede6fb',
                                    px: 1.6,
                                    py: 1.4
                                }}
                            >
                                <Typography sx={{ fontSize: 12, letterSpacing: 1, color: '#6d28d9', fontWeight: 900 }}>
                                    LIVE EVENT TAGS
                                </Typography>
                                <Typography sx={{ mt: 0.5, color: '#55417c', fontSize: 13, fontWeight: 700 }}>
                                    News Events: {Math.round(eventNewsCount)}
                                    <Box component="span" sx={{ color: '#9b86cc', px: 0.8 }}>|</Box>
                                    Risk: {eventNewsRiskScore != null ? `${Math.round(eventNewsRiskScore * 100)}%` : '--'}
                                    <Box component="span" sx={{ color: '#9b86cc', px: 0.8 }}>|</Box>
                                    Regulatory Pressure: {eventNewsRegPressure != null ? `${Math.round(eventNewsRegPressure * 100)}%` : '--'}
                                    <Box component="span" sx={{ color: '#9b86cc', px: 0.8 }}>|</Box>
                                    Live Adjustment: {eventNewsLiveAdjustmentPct != null ? formatSignedPct(eventNewsLiveAdjustmentPct) : '--'}
                                </Typography>
                                {(macroEventCount > 0 || (macroRelevance != null && macroRelevance > 0)) && (
                                    <Typography sx={{ mt: 0.4, color: '#6a4fa3', fontSize: 12.5, fontWeight: 700 }}>
                                        Macro Events: {Math.round(macroEventCount)}
                                        <Box component="span" sx={{ color: '#9b86cc', px: 0.8 }}>|</Box>
                                        Macro Risk: {macroRiskScore != null ? `${Math.round(macroRiskScore)}%` : '--'}
                                        <Box component="span" sx={{ color: '#9b86cc', px: 0.8 }}>|</Box>
                                        Macro Adjustment: {macroAdjustmentPct != null ? formatSignedPct(macroAdjustmentPct) : '--'}
                                        {exposureLabels.length > 0 && (
                                            <>
                                                <Box component="span" sx={{ color: '#9b86cc', px: 0.8 }}>|</Box>
                                                Exposure: {exposureLabels.join(', ')}
                                            </>
                                        )}
                                    </Typography>
                                )}

                                <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap', mt: 1 }}>
                                    {eventTagEntries.length > 0 ? eventTagEntries.map((item) => (
                                        <Box
                                            key={item.tag}
                                            sx={{
                                                borderRadius: 999,
                                                border: '1px solid #c8b8ec',
                                                bgcolor: '#f7f3ff',
                                                px: 1,
                                                py: 0.35,
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: 0.6
                                            }}
                                        >
                                            <Typography sx={{ fontSize: 11, color: '#6b21a8', fontWeight: 800 }}>
                                                {item.tag}
                                            </Typography>
                                            <Typography sx={{ fontSize: 11, color: '#8b5cf6', fontWeight: 900 }}>
                                                {item.count}
                                            </Typography>
                                        </Box>
                                    )) : (
                                        <Typography sx={{ color: '#7d6c9f', fontSize: 12, fontWeight: 600 }}>
                                            No live event tags detected in the current ingestion window.
                                        </Typography>
                                    )}
                                </Box>

                                {eventTopSignals.length > 0 && (
                                    <Box sx={{ mt: 1.2 }}>
                                        {eventTopSignals.map((signal, idx) => (
                                            <Typography
                                                key={`${idx}-${signal}`}
                                                sx={{ color: '#654b96', fontSize: 12.5, lineHeight: 1.5 }}
                                            >
                                                {idx + 1}. {signal}
                                            </Typography>
                                        ))}
                                    </Box>
                                )}
                            </Box>
                        </>
                    ) : (
                        <Typography variant="body1" sx={{ color: '#334155', fontWeight: 600 }}>
                            {summaryText}
                        </Typography>
                    )}
                </Paper>
            )}

            {analysis.forecast?.sentiment_adjustment?.applied && !analysis.sentiment_context && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    Forecast includes sentiment adjustment: {analysis.forecast.sentiment_adjustment.adjustment_pct > 0 ? '+' : ''}
                    {analysis.forecast.sentiment_adjustment.adjustment_pct.toFixed(1)}%
                    {' '}({analysis.forecast.sentiment_adjustment.overall_label})
                </Alert>
            )}

            <Paper
                elevation={0}
                sx={{
                    p: 1.25,
                    border: '1px solid #e6ebf3',
                    borderRadius: 2.5,
                    mb: 2
                }}
            >
                <Box sx={{ height: { xs: 360, md: 500 }, width: '100%', borderRadius: 2, overflow: 'hidden' }}>
                    <Plot
                        data={traces}
                        layout={{
                            autosize: true,
                            margin: { l: 48, r: 20, t: 18, b: 40 },
                            xaxis: { rangeslider: { visible: false }, type: 'date' },
                            yaxis: { title: 'Price (Rs)' },
                            showlegend: true,
                            legend: { orientation: 'h', y: 1.1 },
                            dragmode: 'pan',
                            hovermode: 'x unified',
                            paper_bgcolor: '#ffffff',
                            plot_bgcolor: '#ffffff'
                        }}
                        useResizeHandler
                        style={{ width: '100%', height: '100%' }}
                        config={{ responsive: true, scrollZoom: true }}
                    />
                </Box>
            </Paper>

            {!analysis.forecast || isMlForecastDisabled ? (
                <Alert severity="info">
                    ML forecasting is currently disabled. Enable "Use ML Analysis" and run analysis again.
                </Alert>
            ) : analysis.forecast.error ? (
                <Alert severity="warning">
                    Forecast generation encountered an issue: {analysis.forecast.error}
                </Alert>
            ) : null}
        </Box>
    );
};

export default MLInsightTab;
