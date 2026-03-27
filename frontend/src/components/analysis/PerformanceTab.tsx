import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Box, Typography, Button, Paper, Grid, CircularProgress,
    Alert, Chip, LinearProgress
} from '@mui/material';
import {
    ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
    Legend, ResponsiveContainer, Area
} from 'recharts';
import HistoryIcon from '@mui/icons-material/History';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import FileDownloadIcon from '@mui/icons-material/FileDownload';

const ML_SERVICE_BASE_URL = import.meta.env.VITE_ML_SERVICE_URL || 'http://127.0.0.1:8000';

interface PerformanceTabProps {
    symbol: string;
    stockInfo: any;
    priceHistory: any[];
    financials: any;
    userProfile: any;
}

type Horizon = 15 | 30 | 90;

interface ChartPoint {
    day: number;
    label: string;
    Actual: number;
    Predicted: number;
}

const toNumber = (value: any): number | null => {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
};

const PerformanceTab: React.FC<PerformanceTabProps> = ({
    symbol, stockInfo, priceHistory, financials, userProfile
}) => {
    const [backtestResult, setBacktestResult] = useState<any>(null);
    const [backtestLoading, setBacktestLoading] = useState(false);
    const [timeTravelResult, setTimeTravelResult] = useState<any>(null);
    const [timeTravelLoading, setTimeTravelLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedHorizon, setSelectedHorizon] = useState<Horizon>(15);
    const requestSeq = useRef(0);

    const runBacktest = useCallback(async (horizon: Horizon) => {
        requestSeq.current += 1;
        const currentRequest = requestSeq.current;
        setBacktestLoading(true);
        setError(null);
        try {
            if (!Array.isArray(priceHistory) || priceHistory.length === 0) {
                throw new Error("No price history available for backtest");
            }

            // Prepare data: close prices only
            // Sort history ascending
            const sorted = [...priceHistory].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
            const prices = sorted.map(d => d.close);
            const dates = sorted.map(d => new Date(d.date).toISOString().split('T')[0]);

            const response = await fetch(`${ML_SERVICE_BASE_URL}/ml/backtest`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    symbol,
                    prices,
                    dates,
                    horizon
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(errorText || "Backtest failed");
            }
            const data = await response.json();
            if (data.error) throw new Error(data.error);

            if (currentRequest !== requestSeq.current) {
                return;
            }
            setBacktestResult(data);
            if (!Array.isArray(data?.predictions) || data.predictions.length === 0) {
                const attempted = data?.attempted_windows ?? 0;
                const detail = data?.detail || data?.message || `No rolling windows generated (attempted: ${attempted}).`;
                setError(detail);
            }
        } catch (err: any) {
            if (currentRequest !== requestSeq.current) {
                return;
            }
            console.error(err);
            setError(err.message);
        } finally {
            if (currentRequest === requestSeq.current) {
                setBacktestLoading(false);
            }
        }
    }, [priceHistory, symbol]);

    // Run Time Travel (Last 3 Years)
    const runTimeTravel = async () => {
        setTimeTravelLoading(true);
        setError(null);
        try {
            const currentYear = new Date().getFullYear();
            const cutoffYear = currentYear - 2; // Test against 2 years ago

            const normalizedProfile = {
                risk_appetite: (userProfile?.risk_appetite || userProfile?.riskAppetite || "medium").toString().toLowerCase(),
                expected_return: Number(userProfile?.expected_return ?? userProfile?.expectedReturn ?? 15),
                holding_tenure: Number(
                    userProfile?.holding_tenure ??
                    userProfile?.holding_period ??
                    userProfile?.holdingPeriod ??
                    5
                )
            };

            const response = await fetch(`${ML_SERVICE_BASE_URL}/ml/timetravel`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    symbol,
                    cutoff_year: cutoffYear,
                    user_profile: normalizedProfile,
                    stock_info: stockInfo || {},
                    price_history: priceHistory || [],
                    financials: financials || {}
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(errorText || "Time Travel failed (Backend might lack src dependencies)");
            }
            const data = await response.json();
            if (data?.detail) throw new Error(data.detail);
            setTimeTravelResult(data);
        } catch (err: any) {
            console.error(err);
            setError(err.message || "Time Travel failed");
        } finally {
            setTimeTravelLoading(false);
        }
    };

    useEffect(() => {
        if (!Array.isArray(priceHistory) || priceHistory.length === 0) {
            return;
        }
        void runBacktest(selectedHorizon);
    }, [priceHistory, runBacktest, selectedHorizon]);

    const chartData: ChartPoint[] = useMemo(() => {
        const predictions = Array.isArray(backtestResult?.predictions) ? backtestResult.predictions : [];
        if (predictions.length === 0) return [];

        const latest = predictions[predictions.length - 1];
        const actual = Array.isArray(latest?.actual) ? latest.actual : [];
        const predicted = Array.isArray(latest?.predicted) ? latest.predicted : [];
        const length = Math.min(actual.length, predicted.length, selectedHorizon);

        return Array.from({ length }, (_, idx) => ({
            day: idx + 1,
            label: `DAY ${idx + 1}`,
            Actual: Number(actual[idx]),
            Predicted: Number(predicted[idx])
        })).filter(p => Number.isFinite(p.Actual) && Number.isFinite(p.Predicted));
    }, [backtestResult, selectedHorizon]);

    const latestPoint = chartData.length > 0 ? chartData[Math.floor(chartData.length / 2)] : null;
    const chartDomain = useMemo(() => {
        if (chartData.length === 0) return [0, 1] as [number, number];
        const values = chartData.flatMap(d => [d.Actual, d.Predicted]);
        const min = Math.min(...values);
        const max = Math.max(...values);
        const pad = Math.max((max - min) * 0.2, 1);
        return [min - pad, max + pad] as [number, number];
    }, [chartData]);

    const backtestWindowCount = backtestResult?.total_windows ?? backtestResult?.total_samples ?? 0;
    const backtestPointCount = backtestResult?.total_points ?? 0;
    const directional = backtestResult?.directional;
    const learningState = backtestResult?.learning;
    const mae = toNumber(backtestResult?.metrics?.mae);
    const mape = toNumber(backtestResult?.metrics?.mape);
    const modelAccuracy = mape !== null ? Math.max(0, 100 - mape) : null;
    const directionalHit = toNumber(directional?.overall_hit_rate_pct);

    const confidenceScore = useMemo(() => {
        if (modelAccuracy === null && directionalHit === null) return null;
        if (modelAccuracy !== null && directionalHit !== null) {
            return (modelAccuracy * 0.65) + (directionalHit * 0.35);
        }
        return modelAccuracy ?? directionalHit;
    }, [directionalHit, modelAccuracy]);

    const confidenceLabel = confidenceScore === null
        ? "N/A"
        : confidenceScore >= 78
            ? "High"
            : confidenceScore >= 60
                ? "Medium"
                : "Low";

    const confidenceSegments = confidenceScore === null
        ? 0
        : confidenceScore >= 78
            ? 4
            : confidenceScore >= 60
                ? 3
                : confidenceScore >= 45
                    ? 2
                    : 1;

    const variancePct = latestPoint
        ? (((latestPoint.Predicted - latestPoint.Actual) / Math.max(Math.abs(latestPoint.Actual), 1e-9)) * 100)
        : null;
    const learningLastDate = typeof learningState?.last_learn_date === "string" ? learningState.last_learn_date : null;
    const learningEnabled = Boolean(learningState?.enabled);
    const learningUpdatedToday = Boolean(learningState?.daily_update_applied);
    const learningSamples = Number.isFinite(Number(learningState?.samples)) ? Number(learningState.samples) : 0;

    const currencyCode = (stockInfo?.currency || "INR").toString().toUpperCase();
    const currencyFormatter = useMemo(() => {
        try {
            return new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: currencyCode,
                maximumFractionDigits: 2
            });
        } catch {
            return new Intl.NumberFormat("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        }
    }, [currencyCode]);

    const exportForecastCsv = () => {
        if (chartData.length === 0) return;

        const header = "day,actual,predicted,variance_pct";
        const rows = chartData.map(point => {
            const variance = ((point.Predicted - point.Actual) / Math.max(Math.abs(point.Actual), 1e-9)) * 100;
            return `${point.day},${point.Actual.toFixed(4)},${point.Predicted.toFixed(4)},${variance.toFixed(4)}`;
        });
        const csv = [header, ...rows].join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${symbol}_forecast_vs_actual_${selectedHorizon}d.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    const tooltipRenderer = ({ active, payload, label }: any) => {
        if (!active || !payload || payload.length === 0) return null;

        const actual = payload.find((item: any) => item.dataKey === "Actual")?.value;
        const predicted = payload.find((item: any) => item.dataKey === "Predicted")?.value;
        const variance = (actual != null && predicted != null)
            ? ((predicted - actual) / Math.max(Math.abs(actual), 1e-9)) * 100
            : null;

        return (
            <Paper
                elevation={0}
                sx={{
                    p: 1.75,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 2,
                    minWidth: 190
                }}
            >
                <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary", letterSpacing: 0.6 }}>
                    {label} PERFORMANCE
                </Typography>
                <Box sx={{ mt: 0.75, display: "grid", gap: 0.5 }}>
                    <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2 }}>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>Actual</Typography>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            {actual != null ? currencyFormatter.format(actual) : "--"}
                        </Typography>
                    </Box>
                    <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2 }}>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>Predicted</Typography>
                        <Typography variant="body2" sx={{ fontWeight: 700, color: "#5b67f5" }}>
                            {predicted != null ? currencyFormatter.format(predicted) : "--"}
                        </Typography>
                    </Box>
                    <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, mt: 0.25 }}>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>Variance</Typography>
                        <Typography
                            variant="caption"
                            sx={{ fontWeight: 700, color: (variance ?? 0) <= 0 ? "error.main" : "success.main" }}
                        >
                            {variance != null ? `${variance.toFixed(2)}%` : "--"}
                        </Typography>
                    </Box>
                </Box>
            </Paper>
        );
    };

    return (
        <Box sx={{ py: 3 }}>
            {error && <Alert severity="error" sx={{ mb: 3 }}>{error}</Alert>}

            <Paper
                elevation={0}
                sx={{
                    p: { xs: 2, md: 3 },
                    borderRadius: 3,
                    border: "1px solid",
                    borderColor: "divider",
                    overflow: "hidden"
                }}
            >
                <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, flexWrap: "wrap", mb: 2.5 }}>
                    <Box>
                        <Typography variant="h4" sx={{ fontSize: { xs: 28, md: 40 }, fontWeight: 800, lineHeight: 1.1 }}>
                            BackTesting: Forecast vs Actual
                        </Typography>
                        <Typography sx={{ mt: 0.75, color: "text.secondary" }}>
                            Latest prediction window for {symbol}: {selectedHorizon}-Day Outlook
                        </Typography>
                    </Box>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
                        <Box
                            sx={{
                                p: 0.5,
                                borderRadius: 2,
                                border: "1px solid",
                                borderColor: "divider",
                                display: "flex",
                                gap: 0.5
                            }}
                        >
                            {[15, 30, 90].map((h) => (
                                <Button
                                    key={h}
                                    variant={selectedHorizon === h ? "contained" : "text"}
                                    size="small"
                                    onClick={() => setSelectedHorizon(h as Horizon)}
                                    disabled={backtestLoading}
                                    sx={{
                                        minWidth: 54,
                                        borderRadius: 1.5,
                                        px: 1.8,
                                        py: 0.7,
                                        fontWeight: 700,
                                        color: selectedHorizon === h ? "#fff" : "text.secondary",
                                        backgroundColor: selectedHorizon === h ? "#5b67f5" : "transparent",
                                        "&:hover": {
                                            backgroundColor: selectedHorizon === h ? "#505bec" : "action.hover"
                                        }
                                    }}
                                >
                                    {h}D
                                </Button>
                            ))}
                        </Box>
                        <Button
                            variant="contained"
                            startIcon={<FileDownloadIcon />}
                            onClick={exportForecastCsv}
                            disabled={chartData.length === 0}
                            sx={{
                                borderRadius: 2,
                                px: 2.2,
                                py: 1.1,
                                textTransform: "none",
                                fontWeight: 700,
                                backgroundColor: "#5b67f5",
                                "&:hover": { backgroundColor: "#505bec" }
                            }}
                        >
                            Export
                        </Button>
                    </Box>
                </Box>

                <Paper
                    elevation={0}
                    sx={{
                        borderRadius: 3,
                        border: "1px solid",
                        borderColor: "divider",
                        p: { xs: 1.25, md: 2 },
                        height: 520
                    }}
                >
                    {backtestLoading && (
                        <Box sx={{ px: 1.5, py: 1 }}>
                            <LinearProgress sx={{ borderRadius: 999 }} />
                        </Box>
                    )}
                    {!backtestLoading && chartData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="86%">
                            <ComposedChart data={chartData} margin={{ top: 18, right: 14, left: 4, bottom: 42 }}>
                                <defs>
                                    <linearGradient id="forecastFill" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#5b67f5" stopOpacity={0.22} />
                                        <stop offset="100%" stopColor="#5b67f5" stopOpacity={0.05} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#c9d2df" strokeOpacity={0.45} />
                                <XAxis
                                    dataKey="label"
                                    tick={{ fill: "#8794ad", fontSize: 11, fontWeight: 700, letterSpacing: 0.7 }}
                                    tickMargin={14}
                                    interval={Math.max(0, Math.floor(chartData.length / 8))}
                                />
                                <YAxis
                                    domain={chartDomain}
                                    tick={{ fill: "#8794ad", fontSize: 12 }}
                                    tickFormatter={(value: number) => value.toFixed(2)}
                                    width={52}
                                />
                                <Tooltip content={tooltipRenderer} />
                                <Legend verticalAlign="bottom" align="left" iconType="circle" wrapperStyle={{ paddingTop: 18 }} />
                                <Area
                                    type="monotone"
                                    dataKey="Predicted"
                                    fill="url(#forecastFill)"
                                    stroke="none"
                                    legendType="none"
                                />
                                <Line type="monotone" dataKey="Actual" stroke="#1f2a44" strokeWidth={3} dot={false} name="Actual Price" />
                                <Line
                                    type="monotone"
                                    dataKey="Predicted"
                                    stroke="#5b67f5"
                                    strokeWidth={3}
                                    dot={false}
                                    name="Predicted AI Model"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </ComposedChart>
                        </ResponsiveContainer>
                    ) : (
                        <Box sx={{ height: "86%", display: "flex", alignItems: "center", justifyContent: "center", color: "text.secondary" }}>
                            <Typography>
                                {backtestLoading ? "Generating backtest window..." : "Forecast data is not available for this horizon."}
                            </Typography>
                        </Box>
                    )}
                    <Box
                        sx={{
                            mt: 0.5,
                            borderTop: "1px solid",
                            borderColor: "divider",
                            pt: 1.25,
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 1,
                            flexWrap: "wrap"
                        }}
                    >
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                            Predictions are refreshed with latest market data and sentiment context.
                        </Typography>
                        <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                            <Chip size="small" variant="outlined" label={`${backtestWindowCount} windows / ${backtestPointCount} points`} />
                            {learningEnabled && (
                                <Chip
                                    size="small"
                                    color={learningUpdatedToday ? "success" : "default"}
                                    variant="outlined"
                                    label={
                                        learningLastDate
                                            ? `Adaptive learning: ${learningUpdatedToday ? "updated" : "cached"} (${learningLastDate}) • ${learningSamples} samples`
                                            : `Adaptive learning: active • ${learningSamples} samples`
                                    }
                                />
                            )}
                        </Box>
                    </Box>
                </Paper>
            </Paper>

            <Grid container spacing={2} sx={{ mt: 2.25, mb: 2.25 }}>
                <Grid size={{ xs: 12, md: 4 }}>
                    <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2.5, border: "1px solid", borderColor: "divider", height: "100%" }}>
                        <Typography sx={{ color: "text.secondary", fontSize: 12, letterSpacing: 1.1, fontWeight: 700 }}>
                            MODEL ACCURACY
                        </Typography>
                        <Box sx={{ mt: 1.2, display: "flex", alignItems: "baseline", gap: 1 }}>
                            <Typography variant="h4" sx={{ fontWeight: 800 }}>
                                {modelAccuracy !== null ? `${modelAccuracy.toFixed(1)}%` : "--"}
                            </Typography>
                            {variancePct !== null && (
                                <Typography sx={{ color: variancePct <= 0 ? "success.main" : "error.main", fontWeight: 700 }}>
                                    {variancePct <= 0 ? "Improving" : "Widening"}
                                </Typography>
                            )}
                        </Box>
                        <LinearProgress
                            variant="determinate"
                            value={modelAccuracy ?? 0}
                            sx={{
                                mt: 2.2,
                                height: 6,
                                borderRadius: 999,
                                backgroundColor: "action.hover",
                                "& .MuiLinearProgress-bar": { backgroundColor: "#20b37f", borderRadius: 999 }
                            }}
                        />
                    </Paper>
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                    <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2.5, border: "1px solid", borderColor: "divider", height: "100%" }}>
                        <Typography sx={{ color: "text.secondary", fontSize: 12, letterSpacing: 1.1, fontWeight: 700 }}>
                            MEAN ABS. ERROR
                        </Typography>
                        <Typography variant="h4" sx={{ mt: 1.2, fontWeight: 800 }}>
                            {mae !== null ? currencyFormatter.format(mae) : "--"}
                        </Typography>
                        <Typography sx={{ mt: 1.5, color: "text.secondary", fontSize: 12 }}>
                            Lower is better. MAPE: {mape !== null ? `${mape.toFixed(2)}%` : "N/A"}
                        </Typography>
                    </Paper>
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                    <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2.5, border: "1px solid", borderColor: "divider", height: "100%" }}>
                        <Typography sx={{ color: "text.secondary", fontSize: 12, letterSpacing: 1.1, fontWeight: 700 }}>
                            FORECAST CONFIDENCE
                        </Typography>
                        <Typography variant="h4" sx={{ mt: 1.2, fontWeight: 800, color: "#5b67f5" }}>
                            {confidenceLabel}
                        </Typography>
                        <Box sx={{ mt: 2, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 0.8 }}>
                            {[0, 1, 2, 3].map((idx) => (
                                <Box
                                    key={idx}
                                    sx={{
                                        height: 8,
                                        borderRadius: 999,
                                        backgroundColor: idx < confidenceSegments ? "#5b67f5" : "action.disabledBackground"
                                    }}
                                />
                            ))}
                        </Box>
                        {directionalHit !== null && (
                            <Typography sx={{ mt: 1.25, color: "text.secondary", fontSize: 12 }}>
                                Directional hit-rate: {directionalHit.toFixed(1)}%
                            </Typography>
                        )}
                    </Paper>
                </Grid>
            </Grid>

            <Grid container spacing={3}>
                <Grid size={12}>
                    <Paper sx={{ p: 3, borderRadius: 2 }} elevation={0}>
                        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1.5, flexWrap: "wrap", gap: 1.5 }}>
                            <Typography variant="h6">Signal Accuracy (Time Travel)</Typography>
                            <Button
                                variant="outlined"
                                startIcon={timeTravelLoading ? <CircularProgress size={18} /> : <HistoryIcon />}
                                onClick={runTimeTravel}
                                disabled={timeTravelLoading}
                            >
                                Check Past Accuracy
                            </Button>
                        </Box>
                        {timeTravelResult ? (
                            <Box>
                                <Alert
                                    severity={timeTravelResult.signal_accuracy === 'CORRECT' ? 'success' : timeTravelResult.signal_accuracy === 'PARTIAL' ? 'warning' : 'error'}
                                    sx={{ mb: 2 }}
                                    icon={timeTravelResult.signal_accuracy === 'CORRECT' ? <CheckCircleOutlineIcon /> : <ErrorOutlineIcon />}
                                >
                                    <Typography fontWeight="bold">
                                        Signal Verification for {new Date(timeTravelResult.cutoff_date).getFullYear()}
                                    </Typography>
                                    <Typography variant="body2">{timeTravelResult.hindsight_analysis}</Typography>
                                </Alert>

                                <Grid container spacing={2}>
                                    <Grid size={{ xs: 12, md: 3 }}>
                                        <Typography variant="subtitle2" color="text.secondary">Generated Signal</Typography>
                                        <Chip label={timeTravelResult.signal_at_cutoff?.signal || "N/A"} color="primary" sx={{ mt: 1 }} />
                                    </Grid>
                                    <Grid size={{ xs: 12, md: 3 }}>
                                        <Typography variant="subtitle2" color="text.secondary">Optimal Signal</Typography>
                                        <Chip label={timeTravelResult.hindsight_signal || "N/A"} color="secondary" sx={{ mt: 1 }} />
                                    </Grid>
                                    <Grid size={{ xs: 12, md: 6 }}>
                                        <Typography variant="subtitle2" color="text.secondary">Actual Returns</Typography>
                                        <Box sx={{ display: 'flex', gap: 2, mt: 1 }}>
                                            {timeTravelResult.actual_outcome?.['1y'] && (
                                                <Typography color={timeTravelResult.actual_outcome['1y'].return > 0 ? "success.main" : "error.main"}>
                                                    1Y: {timeTravelResult.actual_outcome['1y'].return}%
                                                </Typography>
                                            )}
                                            {timeTravelResult.actual_outcome?.['3y'] && (
                                                <Typography color={timeTravelResult.actual_outcome['3y'].return > 0 ? "success.main" : "error.main"}>
                                                    3Y: {timeTravelResult.actual_outcome['3y'].return}%
                                                </Typography>
                                            )}
                                        </Box>
                                    </Grid>
                                </Grid>
                            </Box>
                        ) : (
                            <Typography color="text.secondary">
                                {timeTravelLoading ? "Running historical simulation..." : "Click 'Check Past Accuracy' to verify how the model would have performed in previous years."}
                            </Typography>
                        )}
                    </Paper>
                </Grid>
            </Grid>
        </Box>
    );
};

export default PerformanceTab;
