import { Grid, Paper, Typography, Box } from '@mui/material';
import { Target, ShieldCheck, Activity } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

const MetricCard = ({ title, value, subtext, icon: Icon, color }: any) => (
    <Paper sx={{
        p: 3,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        '&:hover': { translateY: -2, boxShadow: 4, transition: 'all 0.2s' }
    }}>
        <Box sx={{
            position: 'absolute', top: -10, right: -10,
            width: 100, height: 100,
            bgcolor: color, opacity: 0.1,
            borderRadius: '50%'
        }} />

        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
            <Box sx={{ p: 1, borderRadius: 2, bgcolor: `${color}15`, color: color }}>
                <Icon size={24} />
            </Box>
        </Box>

        <Typography variant="h4" fontWeight="bold" sx={{ mb: 0.5 }}>
            {value}
        </Typography>
        <Typography variant="body2" color="text.secondary" fontWeight={500}>
            {title}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ mt: 'auto', pt: 1 }}>
            {subtext}
        </Typography>
    </Paper>
);

export const MetricsGrid = () => {
    const { analysisResult } = useAppStore();

    const signalRaw = analysisResult?.signal as unknown;
    const signalValue = typeof signalRaw === 'string'
        ? signalRaw
        : (signalRaw && typeof signalRaw === 'object' && 'signal' in signalRaw)
            ? String((signalRaw as { signal?: unknown }).signal ?? '')
            : '';
    const compositeScoreRaw = signalRaw && typeof signalRaw === 'object'
        ? (signalRaw as { compositeScore?: unknown; composite_score?: unknown }).compositeScore
        ?? (signalRaw as { compositeScore?: unknown; composite_score?: unknown }).composite_score
        : null;
    const compositeScoreNum = typeof compositeScoreRaw === 'number' ? compositeScoreRaw : null;

    const scoreValue = compositeScoreNum ?? analysisResult?.overallScore ?? null;
    const score = typeof scoreValue === 'number' ? `${Math.round(scoreValue)}/100` : 'N/A';
    const signal = signalValue ? `${signalValue} Signal` : 'Ready to Analyze';

    const confidenceRaw = signalRaw && typeof signalRaw === 'object'
        ? (signalRaw as { confidence?: unknown }).confidence
        : null;
    const confidence = typeof confidenceRaw === 'number'
        ? `${Math.round(confidenceRaw <= 1 ? confidenceRaw * 100 : confidenceRaw)}%`
        : 'N/A';

    // Trend Logic: If summary contains 'bullish', say Bullish, else Bearish/Neutral
    const summary = analysisResult?.explanation?.summary || "";
    const trend = summary.toLowerCase().includes("bullish") ? "Bullish" :
        summary.toLowerCase().includes("bearish") ? "Bearish" : "Neutral";

    return (
        <Grid container spacing={3} sx={{ mb: 4 }}>
            <Grid size={{ xs: 12, md: 4 }}>
                <MetricCard
                    title="AI Score"
                    value={score}
                    subtext={signal}
                    icon={Target}
                    color="#10B981" // Green
                />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
                <MetricCard
                    title="Confidence"
                    value={confidence}
                    subtext="Based on Technicals"
                    icon={ShieldCheck}
                    color="#6366F1" // Indigo
                />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
                <MetricCard
                    title="Trend"
                    value={trend}
                    subtext={analysisResult ? "Technical Analysis" : "Market Data"}
                    icon={Activity}
                    color="#F59E0B" // Orange
                />
            </Grid>
        </Grid>
    );
};
