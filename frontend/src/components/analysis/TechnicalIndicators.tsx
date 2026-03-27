import React, { useEffect, useState } from 'react';
import { Box, Typography, Grid, Paper, CircularProgress, Alert, Chip, LinearProgress, Divider } from '@mui/material';
import { api } from '../../api/client';
import type { Indicators } from '../../types';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import RemoveIcon from '@mui/icons-material/Remove';

interface TechnicalIndicatorsProps {
    symbol: string;
}

const TechnicalIndicators: React.FC<TechnicalIndicatorsProps> = ({ symbol }) => {
    const [data, setData] = useState<Indicators | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;
        const fetchData = async () => {
            setLoading(true);
            setError(null);
            try {
                const result = await api.getIndicators(symbol);
                if (isMounted) {
                    setData(result);
                }
            } catch (err) {
                if (isMounted) {
                    console.error(err);
                    setError("Failed to load indicators.");
                }
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        if (symbol) {
            fetchData();
        }

        return () => { isMounted = false; };
    }, [symbol]);

    if (loading) return <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}><CircularProgress /></Box>;
    if (error) return <Alert severity="error">{error}</Alert>;
    if (!data) return <Alert severity="info">No technical data available.</Alert>;

    const getRsiColor = (val: number) => {
        if (val >= 70) return "error"; // Overbought
        if (val <= 30) return "success"; // Oversold
        return "primary";
    };

    const getTrendIcon = (trend?: string) => {
        if (trend === 'BULLISH') return <TrendingUpIcon color="success" />;
        if (trend === 'BEARISH') return <TrendingDownIcon color="error" />;
        return <RemoveIcon color="action" />;
    };

    return (
        <Box sx={{ py: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                <Typography variant="h5" fontWeight="bold">
                    Technical Indicators
                </Typography>
                {data.trend && (
                    <Chip
                        icon={getTrendIcon(data.trend)}
                        label={data.trend}
                        color={data.trend === 'BULLISH' ? 'success' : data.trend === 'BEARISH' ? 'error' : 'default'}
                        variant="outlined"
                        sx={{ fontWeight: 'bold' }}
                    />
                )}
            </Box>

            <Grid container spacing={3}>
                {/* Oscillators */}
                <Grid size={{ xs: 12, md: 6 }}>
                    <Paper elevation={0} sx={{ p: 3, border: '1px solid #e0e0e0', height: '100%' }}>
                        <Typography variant="h6" gutterBottom>Momentum Oscillators</Typography>

                        <Box sx={{ mb: 3 }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                <Typography variant="body2">RSI (14)</Typography>
                                <Typography variant="body2" fontWeight="bold">{data.rsi_14?.toFixed(2)}</Typography>
                            </Box>
                            <LinearProgress
                                variant="determinate"
                                value={data.rsi_14 || 0}
                                color={getRsiColor(data.rsi_14 || 50)}
                                sx={{ height: 8, borderRadius: 1 }}
                            />
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 0.5 }}>
                                <Typography variant="caption" color="text.secondary">0 (Oversold)</Typography>
                                <Typography variant="caption" color="text.secondary">100 (Overbought)</Typography>
                            </Box>
                        </Box>

                        <Divider sx={{ my: 2 }} />

                        <Box>
                            <Typography variant="subtitle2" gutterBottom>MACD (12, 26, 9)</Typography>
                            <Grid container spacing={2}>
                                <Grid size={{ xs: 4 }} sx={{ textAlign: 'center' }}>
                                    <Typography variant="caption" color="text.secondary">MACD</Typography>
                                    <Typography variant="body1" fontWeight="bold" color={data.macd && data.macd > 0 ? 'success.main' : 'error.main'}>
                                        {data.macd?.toFixed(2)}
                                    </Typography>
                                </Grid>
                                <Grid size={{ xs: 4 }} sx={{ textAlign: 'center' }}>
                                    <Typography variant="caption" color="text.secondary">Signal</Typography>
                                    <Typography variant="body1" fontWeight="bold">
                                        {data.macd_signal?.toFixed(2)}
                                    </Typography>
                                </Grid>
                                <Grid size={{ xs: 4 }} sx={{ textAlign: 'center' }}>
                                    <Typography variant="caption" color="text.secondary">Histogram</Typography>
                                    <Typography variant="body1" fontWeight="bold" color={data.macd_hist && data.macd_hist > 0 ? 'success.main' : 'error.main'}>
                                        {data.macd_hist?.toFixed(2)}
                                    </Typography>
                                </Grid>
                            </Grid>
                        </Box>
                    </Paper>
                </Grid>

                {/* Moving Averages & Bands */}
                <Grid size={{ xs: 12, md: 6 }}>
                    <Paper elevation={0} sx={{ p: 3, border: '1px solid #e0e0e0', height: '100%' }}>
                        <Typography variant="h6" gutterBottom>Moving Averages & Bands</Typography>

                        <Grid container spacing={2} sx={{ mb: 3 }}>
                            <Grid size={{ xs: 6 }}>
                                <Box sx={{ p: 1.5, bgcolor: '#f5f5f5', borderRadius: 2 }}>
                                    <Typography variant="caption" color="text.secondary">SMA (50)</Typography>
                                    <Typography variant="body1" fontWeight="bold">{data.sma_50?.toFixed(2)}</Typography>
                                </Box>
                            </Grid>
                            <Grid size={{ xs: 6 }}>
                                <Box sx={{ p: 1.5, bgcolor: '#f5f5f5', borderRadius: 2 }}>
                                    <Typography variant="caption" color="text.secondary">SMA (200)</Typography>
                                    <Typography variant="body1" fontWeight="bold">{data.sma_200?.toFixed(2)}</Typography>
                                </Box>
                            </Grid>
                            <Grid size={{ xs: 6 }}>
                                <Box sx={{ p: 1.5, bgcolor: '#f5f5f5', borderRadius: 2 }}>
                                    <Typography variant="caption" color="text.secondary">EMA (20)</Typography>
                                    <Typography variant="body1" fontWeight="bold">{data.ema_20?.toFixed(2)}</Typography>
                                </Box>
                            </Grid>
                        </Grid>

                        <Divider sx={{ my: 2 }} />

                        <Typography variant="subtitle2" gutterBottom>Bollinger Bands (20, 2)</Typography>
                        <Grid container spacing={2}>
                            <Grid size={{ xs: 4 }} sx={{ textAlign: 'center' }}>
                                <Typography variant="caption" color="text.secondary">Upper</Typography>
                                <Typography variant="body2" fontWeight="bold">
                                    {data.bb_upper?.toFixed(2)}
                                </Typography>
                            </Grid>
                            <Grid size={{ xs: 4 }} sx={{ textAlign: 'center' }}>
                                <Typography variant="caption" color="text.secondary">Middle</Typography>
                                <Typography variant="body2" fontWeight="bold">
                                    {data.bb_middle?.toFixed(2)}
                                </Typography>
                            </Grid>
                            <Grid size={{ xs: 4 }} sx={{ textAlign: 'center' }}>
                                <Typography variant="caption" color="text.secondary">Lower</Typography>
                                <Typography variant="body2" fontWeight="bold">
                                    {data.bb_lower?.toFixed(2)}
                                </Typography>
                            </Grid>
                        </Grid>
                    </Paper>
                </Grid>
            </Grid>
        </Box>
    );
};

export default TechnicalIndicators;
