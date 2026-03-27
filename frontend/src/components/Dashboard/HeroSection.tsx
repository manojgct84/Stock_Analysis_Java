import { Box, Typography, Button, CircularProgress, Container, Paper, Autocomplete, TextField } from '@mui/material';
import { Search } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useState, useEffect } from 'react';
import { api } from '../../api/client';
import type { GlobalIndexRegion, Stock } from '../../api/types';

export const HeroSection = () => {
    const {
        currentStock,
        setCurrentStock,
        riskAppetite,
        targetCAGR,
        horizonYears,
        analysisResult,
        setAnalysisResult,
        mlEnabled,
        marketCap
    } = useAppStore();
    const [open, setOpen] = useState(false);
    const [options, setOptions] = useState<readonly Stock[]>([]);
    const [loadingSearch, setLoadingSearch] = useState(false);
    const [loadingAnalyze, setLoadingAnalyze] = useState(false);
    const [indices, setIndices] = useState<GlobalIndexRegion[]>([]);
    const [indicesLoading, setIndicesLoading] = useState(false);
    const [indicesUpdatedAt, setIndicesUpdatedAt] = useState<string | null>(null);
    const [analysisUpdatedAt, setAnalysisUpdatedAt] = useState<Date | null>(null);
    const [refreshNotice, setRefreshNotice] = useState<{ count: number; start?: string; end?: string; at: Date } | null>(null);

    // Initial random stocks for suggestion
    const SUGGESTIONS = ["RELIANCE", "TCS", "INFY", "HDFCBANK", "ICICIBANK", "SBIN", "BHARTIARTL", "ITC", "KOTAKBANK", "LT"];

    useEffect(() => {
        handleSearch('');
    }, []);

    useEffect(() => {
        handleSearch(currentStock || '');
    }, [marketCap]);

    useEffect(() => {
        let mounted = true;
        let timerId: number | null = null;

        const loadIndices = async (): Promise<boolean> => {
            if (mounted) {
                setIndicesLoading(true);
            }
            try {
                const response = await api.getGlobalIndices();
                if (!mounted) {
                    return false;
                }

                setIndices(response.regions || []);
                setIndicesUpdatedAt(response.fetchedAt || null);
                return Boolean(response.anyMarketOpen);
            } catch (error) {
                console.error("Failed to load global indices", error);
                return false;
            } finally {
                if (mounted) {
                    setIndicesLoading(false);
                }
            }
        };

        const refreshLoop = async () => {
            const anyMarketOpen = await loadIndices();
            if (!mounted) {
                return;
            }
            const refreshMs = anyMarketOpen ? 60_000 : 15 * 60_000;
            timerId = window.setTimeout(refreshLoop, refreshMs);
        };

        refreshLoop();

        return () => {
            mounted = false;
            if (timerId !== null) {
                window.clearTimeout(timerId);
            }
        };
    }, []);

    const handleSearch = async (query: string) => {
        setLoadingSearch(true);
        try {
            const results = await api.searchStocks(query, marketCap);
            setOptions(results);
        } catch (error) {
            console.error("Search failed", error);
        } finally {
            setLoadingSearch(false);
        }
    };

    const handleAnalyze = async (symbol: string, source: 'analyze' | 'suggest' | 'refresh' | 'auto' = 'analyze') => {
        if (!symbol) return;
        setLoadingAnalyze(true);
        setCurrentStock(symbol);
        try {
            const result = await api.analyzeStock(symbol, {
                expectedReturn: targetCAGR,
                riskAppetite: riskAppetite.toLowerCase(),
                holdingPeriod: horizonYears,
                marketCapPreference: marketCap,
            }, mlEnabled);
            setAnalysisResult(result);
            const history = (result as any).price_history ?? (result as any).priceHistory ?? [];
            let meta: { count: number; start?: string; end?: string } | null = null;
            if (Array.isArray(history) && history.length > 0) {
                const sorted = [...history].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
                const start = sorted[0]?.date;
                const end = sorted[sorted.length - 1]?.date;
                meta = { count: sorted.length, start, end };
            }
            const updatedAt = new Date();
            setAnalysisUpdatedAt(updatedAt);
            if (source === 'refresh') {
                setRefreshNotice({ ...(meta || { count: 0 }), at: updatedAt });
            } else {
                setRefreshNotice(null);
            }
        } catch (error) {
            console.error("Analysis failed:", error);
            const e = error as any;
            const backendMessage = typeof e?.response?.data === 'string'
                ? e.response.data.split('\n')[0]
                : null;
            const networkIssue = !e?.response && e?.message;
            const message = backendMessage
                || (networkIssue ? `Cannot reach backend (${e.message}).` : "Unexpected error during analysis.");
            alert(`Analysis failed: ${message}`);
        } finally {
            setLoadingAnalyze(false);
        }
    };

    useEffect(() => {
        if (!analysisResult || !currentStock) {
            return;
        }
        const timerId = window.setTimeout(() => {
            handleAnalyze(currentStock, 'auto');
        }, 450);
        return () => {
            window.clearTimeout(timerId);
        };
    }, [riskAppetite, targetCAGR, horizonYears, marketCap, mlEnabled]);

    const handleSuggest = () => {
        const random = SUGGESTIONS[Math.floor(Math.random() * SUGGESTIONS.length)];
        setCurrentStock(random); // Set input
        handleAnalyze(random, 'suggest');
    };

    const handleReset = () => {
        setCurrentStock('');
        setAnalysisResult(null); // This requires useAppStore update
        setOptions([]);
        setAnalysisUpdatedAt(null);
        setRefreshNotice(null);
    };

    const handleRefresh = () => {
        if (currentStock) {
            handleAnalyze(currentStock, 'refresh');
        }
    };

    const formatHistoryDate = (value?: string): string => {
        if (!value) {
            return '--';
        }
        const parsed = new Date(value);
        if (Number.isNaN(parsed.getTime())) {
            return value;
        }
        return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    const formatUpdatedTime = (value: Date | null): string => {
        if (!value) {
            return '--';
        }
        return value.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };

    const formatIndexValue = (value: number | null): string => {
        if (typeof value !== 'number' || Number.isNaN(value)) {
            return '--';
        }
        return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
    };

    const formatIndexChange = (row: GlobalIndexRegion): string => {
        if (typeof row.change !== 'number' || typeof row.changePct !== 'number' || Number.isNaN(row.change) || Number.isNaN(row.changePct)) {
            return row.error || 'No quote';
        }
        const sign = row.change >= 0 ? '+' : '';
        return `${sign}${row.change.toFixed(2)} (${sign}${row.changePct.toFixed(2)}%)`;
    };

    return (
        <Box sx={{ mb: 6, textAlign: 'center' }}>
            {/* Stats Header */}
            <Box
                sx={{
                    display: 'flex',
                    justifyContent: 'flex-start',
                    alignItems: 'flex-start',
                    gap: 3,
                    mb: 8,
                    color: 'text.primary',
                    flexWrap: 'wrap'
                }}
            >
                <Box
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(180px, 1fr))', xl: 'repeat(4, minmax(180px, 1fr))' },
                        gap: 1.25,
                        minWidth: { xs: '100%', lg: 520 },
                        flex: 1
                    }}
                >
                    {(indicesLoading && indices.length === 0) ? (
                        ['NSE Index', 'US Index', 'EU Index', 'Asia Index'].map((label) => (
                            <Box
                                key={label}
                                sx={{
                                    textAlign: 'left',
                                    px: 1.6,
                                    py: 1.2,
                                    border: '1px solid #E5E7EB',
                                    borderRadius: 2,
                                    bgcolor: 'rgba(255,255,255,0.88)'
                                }}
                            >
                                <Typography variant="caption" fontWeight={700} color="text.secondary">{label}</Typography>
                                <Typography variant="body1" fontWeight={700} sx={{ mt: 0.5 }}>Loading...</Typography>
                            </Box>
                        ))
                    ) : (
                        indices.map((row) => {
                            const isUp = typeof row.change === 'number' && row.change >= 0;
                            const isDown = typeof row.change === 'number' && row.change < 0;
                            return (
                                <Box
                                    key={row.id}
                                    sx={{
                                        textAlign: 'left',
                                        px: 1.6,
                                        py: 1.2,
                                        border: '1px solid #E5E7EB',
                                        borderRadius: 2,
                                        bgcolor: 'rgba(255,255,255,0.88)',
                                        minHeight: 84
                                    }}
                                >
                                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.4, gap: 1 }}>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary">{row.label}</Typography>
                                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
                                            <Box
                                                sx={{
                                                    width: 7,
                                                    height: 7,
                                                    borderRadius: '50%',
                                                    bgcolor: row.marketOpen ? '#10B981' : '#94A3B8'
                                                }}
                                            />
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>
                                                {row.marketOpen ? 'Live' : 'Closed'}
                                            </Typography>
                                        </Box>
                                    </Box>
                                    <Typography variant="h6" fontWeight={800} lineHeight={1.2}>
                                        {formatIndexValue(row.value)}
                                    </Typography>
                                    <Typography
                                        variant="caption"
                                        fontWeight={700}
                                        sx={{
                                            color: isUp ? '#16A34A' : isDown ? '#DC2626' : 'text.secondary'
                                        }}
                                    >
                                        {formatIndexChange(row)}
                                    </Typography>
                                </Box>
                            );
                        })
                    )}
                    <Box sx={{ gridColumn: { xs: '1 / -1' }, textAlign: 'left', px: 0.6 }}>
                        <Typography variant="caption" color="text.secondary">
                            {indicesUpdatedAt
                                ? `Global indices updated ${new Date(indicesUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                : 'Global indices unavailable'}
                        </Typography>
                    </Box>
                </Box>
            </Box>

            <Container maxWidth="md">
                <Typography variant="overline" color="text.secondary" fontWeight={600} letterSpacing={2} display="block" mb={2}>
                    ENTER STOCK SYMBOL
                </Typography>

                <Box sx={{ maxWidth: 940, width: '100%', mx: 'auto' }}>
                    <Box
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: { xs: '1fr', md: '1fr auto' },
                            gap: 2,
                            mb: 4,
                            alignItems: 'stretch'
                        }}
                    >
                        <Autocomplete
                            sx={{ minWidth: 0 }}
                        open={open}
                        openOnFocus
                        onOpen={() => {
                            setOpen(true);
                            handleSearch(currentStock || '');
                        }}
                        onClose={() => setOpen(false)}
                        isOptionEqualToValue={(option, value) => option.symbol === value.symbol}
                        getOptionLabel={(option) => option.symbol}
                        filterOptions={(x) => x}
                        noOptionsText={loadingSearch ? "Loading stocks..." : "No stocks found"}
                        options={options}
                        loading={loadingSearch}
                        onInputChange={(_, newInputValue, reason) => {
                            if (reason === 'input') {
                                handleSearch(newInputValue);
                                setCurrentStock(newInputValue.toUpperCase());
                            }
                        }}
                        onChange={(_, newValue) => { // Fixed unused event
                            if (newValue) {
                                setCurrentStock(newValue.symbol);
                            }
                        }}
                        inputValue={currentStock}
                        slotProps={{
                            paper: {
                                sx: {
                                    mt: 0.5,
                                    bgcolor: '#ffffff',
                                    color: '#1f2937',
                                    border: '1px solid #e5e7eb',
                                    borderRadius: 2,
                                    boxShadow: '0 16px 34px rgba(15, 23, 42, 0.14)',
                                }
                            },
                            listbox: {
                                sx: {
                                    maxHeight: 320,
                                    overflowY: 'auto',
                                    py: 0.5,
                                    '& .MuiAutocomplete-option': {
                                        minHeight: 48,
                                        color: '#1f2937',
                                    },
                                    '& .MuiAutocomplete-option[aria-selected="true"]': {
                                        bgcolor: '#f3f4f6',
                                    },
                                    '& .MuiAutocomplete-option.Mui-focused': {
                                        bgcolor: '#f5f3ff',
                                    },
                                }
                            }
                        }}
                        renderOption={(props, option) => (
                            <Box component="li" {...props} key={option.symbol}>
                                <Typography sx={{ fontSize: '0.98rem', fontWeight: 700, color: '#111827', mr: 1.1 }}>
                                    {option.symbol}
                                </Typography>
                                <Typography
                                    sx={{
                                        fontSize: '0.93rem',
                                        color: '#64748b',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap'
                                    }}
                                >
                                    {option.name}
                                </Typography>
                            </Box>
                        )}
                        renderInput={(params) => (
                            <TextField
                                {...params}
                                placeholder="RELIANCE"
                                variant="outlined"
                                InputProps={{
                                    ...params.InputProps,
                                    endAdornment: (
                                        <>
                                            {loadingSearch ? <CircularProgress color="inherit" size={20} /> : null}
                                            {params.InputProps.endAdornment}
                                        </>
                                    ),
                                    sx: {
                                        borderRadius: 1,
                                        height: 64,
                                        fontSize: '1.25rem',
                                        bgcolor: 'background.paper',
                                        '& fieldset': { borderColor: 'rgba(0,0,0,0.05)' },
                                        '&:hover fieldset': { borderColor: 'rgba(0,0,0,0.1)' },
                                        '&.Mui-focused fieldset': { borderColor: '#8B5CF6' },
                                    }
                                }}
                            />
                        )}
                        />
                        <Button
                            variant="contained"
                            onClick={() => handleAnalyze(currentStock, 'analyze')}
                            disabled={loadingAnalyze}
                            startIcon={loadingAnalyze ? <CircularProgress size={24} color="inherit" /> : <Search size={24} />}
                            sx={{
                                px: 6,
                                minWidth: { xs: '100%', md: 216 },
                                borderRadius: 1,
                                bgcolor: '#8B5CF6',
                                fontSize: '1.1rem',
                                fontWeight: 600,
                                letterSpacing: 1,
                                textTransform: 'none',
                                '&:hover': { bgcolor: '#7C3AED' },
                                boxShadow: '0 4px 14px 0 rgba(139, 92, 246, 0.39)'
                            }}
                        >
                            {loadingAnalyze ? 'ANALYZING' : 'ANALYZE'}
                        </Button>
                    </Box>

                    {/* Quick Actions */}
                    <Box sx={{ width: '100%', display: 'flex', justifyContent: 'center', gap: 2, mb: 6, flexWrap: 'wrap' }}>
                        <Button
                            variant="outlined"
                            onClick={handleSuggest}
                            startIcon={<span style={{ fontSize: 18 }}>💡</span>}
                            sx={{ color: '#8B5CF6', borderColor: '#E5E7EB', borderRadius: 2, py: 1, px: 3, textTransform: 'none', fontWeight: 500, bgcolor: 'white', '&:hover': { bgcolor: '#F9FAFB', borderColor: '#8B5CF6' } }}
                        >
                            Suggest
                        </Button>
                        <Button
                            variant="outlined"
                            onClick={handleReset}
                            startIcon={<span style={{ fontSize: 18 }}>⟲</span>}
                            sx={{ color: '#8B5CF6', borderColor: '#E5E7EB', borderRadius: 2, py: 1, px: 3, textTransform: 'none', fontWeight: 500, bgcolor: 'white', '&:hover': { bgcolor: '#F9FAFB', borderColor: '#8B5CF6' } }}
                        >
                            Reset
                        </Button>
                        <Button
                            variant="outlined"
                            onClick={handleRefresh}
                            startIcon={<span style={{ fontSize: 18 }}>↻</span>}
                            sx={{ color: '#8B5CF6', borderColor: '#E5E7EB', borderRadius: 2, py: 1, px: 3, textTransform: 'none', fontWeight: 500, bgcolor: 'white', '&:hover': { bgcolor: '#F9FAFB', borderColor: '#8B5CF6' } }}
                        >
                            Refresh
                        </Button>
                    </Box>
                    {refreshNotice && (
                        <Box
                            sx={{
                                width: '100%',
                                display: 'flex',
                                justifyContent: 'center',
                                gap: 2,
                                flexWrap: 'wrap',
                                mb: 6
                            }}
                        >
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>
                                {refreshNotice.count > 0
                                    ? `Refresh pulled ${refreshNotice.count.toLocaleString('en-IN')} daily candles (${formatHistoryDate(refreshNotice.start)} → ${formatHistoryDate(refreshNotice.end)})`
                                    : 'Refresh pulled 0 daily candles'}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>
                                {analysisUpdatedAt ? `Updated ${formatUpdatedTime(analysisUpdatedAt)}` : 'Updated --'}
                            </Typography>
                        </Box>
                    )}
                </Box>

                {/* Trust Banner */}
                <Paper
                    elevation={0}
                    sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 1,
                        bgcolor: '#ECFDF5',
                        color: '#047857',
                        px: 4,
                        py: 1.5,
                        borderRadius: 100,
                        border: '1px solid #A7F3D0'
                    }}
                >
                    <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#10B981' }} />
                    <Typography variant="subtitle2" fontWeight={700} sx={{ letterSpacing: 0.5 }}>
                        100% LOCAL PROCESSING — NO EXTERNAL DATA SENT
                    </Typography>
                </Paper>
            </Container>
        </Box>
    );
};
