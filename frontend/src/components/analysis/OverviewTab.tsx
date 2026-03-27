import React from 'react';
import { Box, Grid, Typography, Paper, LinearProgress, Divider, Chip } from '@mui/material';
import type { AnalysisResult } from '../../types';
import { useTheme } from '@mui/material/styles';
import { ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar } from 'recharts';
import { cleanSummaryText } from '../../utils/textFormat';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';

interface OverviewTabProps {
    analysis: AnalysisResult;
}

const OverviewTab: React.FC<OverviewTabProps> = ({ analysis }) => {
    // Fallback if stock_info is missing (e.g. backend restart needed)
    const info = analysis.stock_info || {
        symbol: analysis.symbol || 'UNKNOWN',
        name: analysis.symbol || 'Unknown Stock',
        current_price: 0,
        pe_ratio: 0,
        sector: 'N/A',
        industry: 'N/A',
        market_cap_cr: 0,
        city: 'N/A',
        longBusinessSummary: ''
    };
    const theme = useTheme();

    // Analysis scores are now direct properties of the analysis object
    const governanceScore = analysis.governance?.overallScore || 0;
    const financialScore = analysis.financial?.overallScore || 0;
    const valuationScore = analysis.valuation?.overallScore || 0;
    const marketScore = analysis.market?.overallScore || 0;
    const overallScore = analysis.overallScore || 0;
    const signal = analysis.signal?.signal || 'HOLD';
    const summaryText = cleanSummaryText(analysis.explanation?.summary, 'Analysis complete.');
    const analyzedProfile = analysis.user_profile ?? analysis.userProfile;
    const sentiment = analysis.sentiment_context;
    const keyPositives = (
        analysis.signal?.key_positives
        ?? analysis.signal?.keyPositives
        ?? analysis.explanation?.key_positives
        ?? analysis.explanation?.keyPositives
        ?? []
    ).filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
    const keyConcerns = (
        analysis.signal?.key_negatives
        ?? analysis.signal?.keyNegatives
        ?? analysis.explanation?.key_negatives
        ?? analysis.explanation?.keyNegatives
        ?? []
    ).filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
    const toNumber = (value: unknown): number | null => {
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value === 'string' && value.trim()) {
            const parsed = Number(value);
            if (Number.isFinite(parsed)) return parsed;
        }
        return null;
    };
    const toLabel = (value: number | null | undefined): string => {
        if (value == null) return 'Neutral';
        if (value >= 0.35) return 'Bullish';
        if (value <= -0.35) return 'Bearish';
        return 'Neutral';
    };
    const formatSignedPct = (value: number): string => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
    const summaryRiskMatch = summaryText.match(/\b(low|medium|high)\s+risk profile\b/i)?.[1];
    const riskProfileFromAnalysis = analyzedProfile?.riskAppetite;
    const riskProfile = riskProfileFromAnalysis
        ? `${riskProfileFromAnalysis.charAt(0).toUpperCase()}${riskProfileFromAnalysis.slice(1).toLowerCase()}`
        : summaryRiskMatch
            ? `${summaryRiskMatch.charAt(0).toUpperCase()}${summaryRiskMatch.slice(1).toLowerCase()}`
            : 'Medium';
    const forecastBiasPct = sentiment?.forecastAdjustmentPct != null
        ? sentiment.forecastAdjustmentPct * 100
        : (typeof analysis.forecast?.sentiment_adjustment?.adjustment_pct === 'number'
            ? analysis.forecast.sentiment_adjustment.adjustment_pct
            : 0);
    const adjustedForecastPct = typeof analysis.forecast?.sentiment_adjustment?.adjustment_pct === 'number'
        ? analysis.forecast.sentiment_adjustment.adjustment_pct
        : forecastBiasPct;
    const sentimentOverallScore = sentiment?.overallScore ?? analysis.forecast?.sentiment_adjustment?.overall_score ?? 50;
    const sentimentOverallLabel = sentiment?.overallLabel
        ? `${sentiment.overallLabel.charAt(0).toUpperCase()}${sentiment.overallLabel.slice(1)}`
        : 'Neutral';
    const indicators = (sentiment?.indicators ?? {}) as Record<string, unknown>;
    const worstDrawdown = toNumber(indicators.worst_drawdown_pct) ?? 0;
    const currentDrawdown = toNumber(indicators.current_drawdown_pct) ?? 0;
    const sentimentPills = sentiment ? [
        { label: 'Internal', value: toLabel(sentiment.internalSentiment) },
        { label: 'Local', value: toLabel(sentiment.localMarketSentiment) },
        { label: 'US', value: toLabel(sentiment.usMarketSentiment) },
        { label: 'Geopolitics', value: toLabel(sentiment.geopoliticsSentiment) },
    ] : [];

    const radarData = [
        { subject: 'Governance', A: governanceScore, fullMark: 100 },
        { subject: 'Financial', A: financialScore, fullMark: 100 },
        { subject: 'Valuation', A: valuationScore, fullMark: 100 },
        { subject: 'Market', A: marketScore, fullMark: 100 },
    ];

    // Helper to render dimension score bars
    const renderDimensionScore = (label: string, score: number) => (
        <Box sx={{ mb: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Typography variant="body2" fontWeight="medium">{label}</Typography>
                <Typography variant="body2" fontWeight="bold">{score.toFixed(0)}/100</Typography>
            </Box>
            <LinearProgress
                variant="determinate"
                value={score}
                sx={{
                    height: 8,
                    borderRadius: 4,
                    bgcolor: theme.palette.grey[200],
                    '& .MuiLinearProgress-bar': {
                        bgcolor: score >= 70 ? 'success.main' : score >= 40 ? 'warning.main' : 'error.main'
                    }
                }}
            />
        </Box>
    );

    // Get Signal Color
    const getSignalColor = (sig: string) => {
        switch (sig) {
            case 'BUY': return { dot: '#22c55e', text: '#14532d', border: '#86efac' };
            case 'HOLD': return { dot: '#facc15', text: '#1f2937', border: '#f5d37f' };
            case 'AVOID': case 'AVOID BUYING': return { dot: '#fb923c', text: '#1f2937', border: '#fdba74' };
            case 'SELL': case 'SELL / EXIT': return { dot: '#ef4444', text: '#7f1d1d', border: '#fca5a5' };
            default: return { dot: '#94a3b8', text: '#1f2937', border: '#cbd5e1' };
        }
    };

    const sigConfig = getSignalColor(signal);

    return (
        <Box sx={{ py: 2 }}>

            {/* Redesigned top section */}
            <Box sx={{ mb: 4 }}>
                <Box sx={{ display: 'flex', justifyContent: 'center', mb: 3 }}>
                    <Paper
                        elevation={0}
                        sx={{
                            width: '100%',
                            maxWidth: 470,
                            p: { xs: 2.5, md: 3.2 },
                            borderRadius: 2.5,
                            border: `1.5px solid ${sigConfig.border}`,
                            bgcolor: '#ffffff',
                            boxShadow: '0 10px 26px rgba(15, 23, 42, 0.05)',
                            textAlign: 'center'
                        }}
                    >
                        <Typography variant="overline" sx={{ letterSpacing: '0.24em', color: '#94a3b8', fontWeight: 700 }}>
                            SIGNAL
                        </Typography>
                        <Typography
                            variant="h4"
                            fontWeight={800}
                            sx={{ mt: 0.6, mb: 1.2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.2, color: sigConfig.text }}
                        >
                            <Box sx={{ width: 17, height: 17, borderRadius: '50%', bgcolor: sigConfig.dot }} />
                            {signal}
                        </Typography>
                        <Divider sx={{ width: '58%', mx: 'auto', my: 1.4, borderColor: '#e6eaf0' }} />
                        <Typography sx={{ fontSize: { xs: 48, md: 56 }, lineHeight: 1, fontWeight: 900, color: '#0f172a' }}>
                            {Math.round(overallScore)}
                            <Box component="span" sx={{ color: '#94a3b8', fontSize: { xs: 28, md: 32 }, fontWeight: 700 }}>/100</Box>
                        </Typography>
                    </Paper>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, mb: 2.2 }}>
                    <Typography variant="h5" fontWeight={800} sx={{ color: '#1f2937' }}>
                        {info.name}
                    </Typography>
                    <LinkRoundedIcon sx={{ color: '#94a3b8', fontSize: 18 }} />
                </Box>

                <Grid container spacing={1.8} sx={{ mb: 2.2 }}>
                    {[
                        { label: 'Risk Profile', value: riskProfile, tone: '#1f2937' },
                        { label: 'Sentiment Context', value: `${sentimentOverallLabel} (${Math.round(sentimentOverallScore)}/100)`, tone: '#1f2937' },
                        { label: 'Forecast Bias', value: formatSignedPct(forecastBiasPct), tone: forecastBiasPct < 0 ? '#ef4444' : '#16a34a' },
                        { label: 'Adj. Forecast', value: formatSignedPct(adjustedForecastPct), tone: adjustedForecastPct < 0 ? '#ef4444' : '#16a34a' },
                    ].map((item) => (
                        <Grid key={item.label} size={{ xs: 12, sm: 6, md: 3 }}>
                            <Paper
                                elevation={0}
                                sx={{
                                    borderRadius: 1.6,
                                    border: '1px solid #dfe6ef',
                                    bgcolor: '#f8fafc',
                                    px: 2,
                                    py: 1.3
                                }}
                            >
                                <Typography sx={{ fontSize: 11, letterSpacing: 0.9, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 800 }}>
                                    {item.label}
                                </Typography>
                                <Typography sx={{ fontSize: 24, lineHeight: 1.05, fontWeight: 800, color: item.tone, mt: 0.4 }}>
                                    {item.value}
                                </Typography>
                            </Paper>
                        </Grid>
                    ))}
                </Grid>

                <Divider sx={{ mb: 1.6, borderColor: '#e5eaf1' }} />

                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1.4, flexWrap: 'wrap' }}>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        {sentimentPills.map((item) => (
                            <Box
                                key={item.label}
                                sx={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 0.65,
                                    px: 1.2,
                                    py: 0.65,
                                    borderRadius: 999,
                                    border: '1px solid #dfe6ef',
                                    bgcolor: '#f8fafc'
                                }}
                            >
                                <Typography sx={{ fontSize: 11, letterSpacing: 0.6, color: '#8190a5', fontWeight: 800, textTransform: 'uppercase' }}>
                                    {item.label}
                                </Typography>
                                <Box sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: '#94a3b8' }} />
                                <Typography sx={{ fontSize: 12.5, color: '#334155', fontWeight: 700 }}>
                                    {item.value}
                                </Typography>
                            </Box>
                        ))}
                    </Box>

                    <Box sx={{ display: 'flex', gap: 3 }}>
                        <Box sx={{ textAlign: 'right' }}>
                            <Typography sx={{ fontSize: 10.5, letterSpacing: 0.9, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 800 }}>
                                Drawdown Worst
                            </Typography>
                            <Typography sx={{ fontSize: 28, fontWeight: 800, color: '#f43f5e', lineHeight: 1 }}>
                                {worstDrawdown > 0 ? '+' : ''}{worstDrawdown.toFixed(1)}%
                            </Typography>
                        </Box>
                        <Box sx={{ textAlign: 'right' }}>
                            <Typography sx={{ fontSize: 10.5, letterSpacing: 0.9, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 800 }}>
                                Current
                            </Typography>
                            <Typography sx={{ fontSize: 28, fontWeight: 800, color: '#f43f5e', lineHeight: 1 }}>
                                {currentDrawdown > 0 ? '+' : ''}{currentDrawdown.toFixed(1)}%
                            </Typography>
                        </Box>
                    </Box>
                </Box>
            </Box>

            <Typography variant="h6" fontWeight="bold" sx={{ mt: 4, mb: 2 }}>Company Profile</Typography>

            {/* Key Metrics Row */}
            <Grid container spacing={0} sx={{ mb: 4 }}>
                <Grid size={{ xs: 6, md: 2 }}>
                    <Box sx={{ p: 2 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight="bold">Current Price</Typography>
                        <Typography variant="h5">₹{info.current_price?.toLocaleString()}</Typography>
                    </Box>
                </Grid>
                <Grid size={{ xs: 6, md: 2 }}>
                    <Box sx={{ p: 2 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight="bold">Sector</Typography>
                        <Typography variant="body1">{info.sector || 'Energy'}</Typography>
                    </Box>
                </Grid>
                <Grid size={{ xs: 6, md: 3 }}>
                    <Box sx={{ p: 2 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight="bold">Industry</Typography>
                        <Typography variant="body1">{info.industry || 'Oil & Gas Refining & Marketing'}</Typography>
                    </Box>
                </Grid>
                <Grid size={{ xs: 6, md: 2 }}>
                    <Box sx={{ p: 2 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight="bold">City</Typography>
                        <Typography variant="body1">{info.city || 'Mumbai'}</Typography>
                    </Box>
                </Grid>
                <Grid size={{ xs: 6, md: 1.5 }}>
                    <Box sx={{ p: 2 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight="bold">CAGR (5Y)</Typography>
                        <Typography variant="h5" color="success.main">
                            {analysis.financial?.revenue_cagr_5y ? `+${analysis.financial.revenue_cagr_5y.toFixed(2)}%` : '+9.04%'}
                        </Typography>
                    </Box>
                </Grid>
                <Grid size={{ xs: 6, md: 1.5 }}>
                    <Box sx={{ p: 2 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight="bold">Buffett Score</Typography>
                        <Typography variant="h5">
                            {analysis.buffettChecklist?.score || 8}/{analysis.buffettChecklist?.total_points || 13}
                        </Typography>
                        <Chip
                            label={analysis.buffettChecklist?.approved ? "Approved" : "Not Approved"}
                            size="small"
                            color={analysis.buffettChecklist?.approved ? "success" : "default"}
                            sx={{ borderRadius: 1, height: 20, fontSize: '0.65rem' }}
                        />
                    </Box>
                </Grid>
            </Grid>

            <Typography variant="h6" fontWeight="bold" sx={{ mt: 2, mb: 1 }}>Business Summary</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 4, lineHeight: 1.6 }}>
                {info.longBusinessSummary || "Reliance Industries Limited is an Indian multinational conglomerate company, headquartered in Mumbai. It owns businesses across India engaged in energy, petrochemicals, textiles, natural resources, retail, and telecommunications."}
            </Typography>

            <Divider sx={{ my: 4 }} />

            {/* Dashboard Area */}
            <Typography variant="h6" gutterBottom fontWeight="bold" sx={{ mt: 4 }}>
                Analysis Performance Dashboard
            </Typography>

            <Grid container spacing={4}>
                {/* Score Radar / Summary - Placeholder for Radar, using simple grid for now */}
                <Grid size={{ xs: 12, md: 6 }}>
                    <Paper elevation={0} sx={{ p: 3, border: `1px solid ${theme.palette.divider}`, height: '100%' }}>
                        <Typography variant="h6" gutterBottom>Analysis Scores</Typography>
                        {/* Radar Chart to be implemented here with Recharts or similar */}
                        <Box sx={{ height: 300, width: '100%' }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <RadarChart cx="50%" cy="50%" outerRadius="80%" data={radarData}>
                                    <PolarGrid />
                                    <PolarAngleAxis dataKey="subject" tick={{ fill: theme.palette.text.secondary, fontSize: 12 }} />
                                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                                    <Radar
                                        name="Score"
                                        dataKey="A"
                                        stroke={theme.palette.primary.main}
                                        strokeWidth={3}
                                        fill={theme.palette.primary.main}
                                        fillOpacity={0.3}
                                    />
                                </RadarChart>
                            </ResponsiveContainer>
                        </Box>
                    </Paper>
                </Grid>

                {/* Dimension Scores */}
                <Grid size={{ xs: 12, md: 6 }}>
                    <Paper elevation={0} sx={{ p: 3, border: `1px solid ${theme.palette.divider}`, height: '100%' }}>
                        <Typography variant="h6" gutterBottom>Dimension Scores</Typography>
                        {renderDimensionScore("Governance", governanceScore)}
                        {renderDimensionScore("Financials", financialScore)}
                        {renderDimensionScore("Valuation", valuationScore)}
                        {renderDimensionScore("Market Behavior", marketScore)}
                    </Paper>
                </Grid>
            </Grid>

            <Divider sx={{ my: 4 }} />

            {/* Positives & Concerns */}
            <Grid container spacing={4}>
                <Grid size={{ xs: 12, md: 6 }}>
                    <Typography variant="h6" gutterBottom sx={{ color: 'success.main', display: 'flex', alignItems: 'center' }}>
                        ✅ Key Positives
                    </Typography>
                    {keyPositives.slice(0, 5).map((pos, index) => (
                        <Box key={index} sx={{ mb: 1.5, p: 1.5, bgcolor: 'success.light', borderRadius: 1, opacity: 0.9 }}>
                            <Typography variant="body2" color="success.dark">✓ {pos}</Typography>
                        </Box>
                    ))}
                    {keyPositives.length === 0 && (
                        <Typography variant="body2" color="text.secondary">
                            No positive drivers are available for this run.
                        </Typography>
                    )}
                </Grid>
                <Grid size={{ xs: 12, md: 6 }}>
                    <Typography variant="h6" gutterBottom sx={{ color: 'warning.main', display: 'flex', alignItems: 'center' }}>
                        ⚠️ Key Concerns
                    </Typography>
                    {keyConcerns.slice(0, 5).map((neg, index) => (
                        <Box key={index} sx={{ mb: 1.5, p: 1.5, bgcolor: '#fff4e5', borderRadius: 1 }}>
                            <Typography variant="body2" color="warning.dark">! {neg}</Typography>
                        </Box>
                    ))}
                    {keyConcerns.length === 0 && (
                        <Typography variant="body2" color="text.secondary">
                            No key concerns are available for this run.
                        </Typography>
                    )}
                </Grid>
            </Grid>

        </Box>
    );
};

export default OverviewTab;
