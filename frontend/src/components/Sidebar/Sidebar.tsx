import { useEffect, useMemo, useState } from 'react';
import {
    Box,
    Typography,
    Accordion,
    AccordionSummary,
    AccordionDetails,
    Dialog,
    DialogTitle,
    DialogContent,
    IconButton,
    TextField,
    CircularProgress,
    Alert,
    TableContainer,
    Table,
    TableHead,
    TableRow,
    TableCell,
    TableBody,
    Chip,
    Button
} from '@mui/material';
import { ChevronDown, X } from 'lucide-react';
import { UserProfile } from './UserProfile';
import { DiscoveryFilters } from './DiscoveryFilters';
import { UnderTheHood } from './UnderTheHood';
import { api } from '../../api/client';
import type { Stock } from '../../api/types';
import { useAppStore } from '../../store/useAppStore';

const SidebarSection = ({ title, children, defaultExpanded = false }: any) => (
    <Accordion
        defaultExpanded={defaultExpanded}
        elevation={0}
        sx={{
            '&:before': { display: 'none' },
            bgcolor: 'transparent',
            mb: 1
        }}
    >
        <AccordionSummary
            expandIcon={<ChevronDown size={18} />}
            sx={{
                px: 2,
                minHeight: 48,
                '&.Mui-expanded': { minHeight: 48 },
                '& .MuiAccordionSummary-content': { my: 0, '&.Mui-expanded': { my: 0 } },
                borderRadius: 2,
                '&:hover': { bgcolor: 'rgba(0,0,0,0.02)' }
            }}
        >
            <Typography variant="subtitle1" fontWeight={600} color="text.primary">
                {title}
            </Typography>
        </AccordionSummary>
        <AccordionDetails sx={{ px: 2, py: 1 }}>
            {children}
        </AccordionDetails>
    </Accordion>
);

export const Sidebar = () => {
    const marketCap = useAppStore((state) => state.marketCap);
    const setCurrentStock = useAppStore((state) => state.setCurrentStock);
    const [activeDialog, setActiveDialog] = useState<'wiki' | 'howto' | 'stocks' | null>(null);
    const [listMode, setListMode] = useState<'stocks' | 'etfs'>('stocks');
    const [selectedEtf, setSelectedEtf] = useState<Stock | null>(null);
    const [selectedStockForAnalysis, setSelectedStockForAnalysis] = useState<Stock | null>(null);
    const [selectedEtfMetrics, setSelectedEtfMetrics] = useState<Record<string, any> | null>(null);
    const [peerEtfMetrics, setPeerEtfMetrics] = useState<Array<{ stock: Stock; dailyVolume: number | null; expenseRatio: number | null }>>([]);
    const [etfMetricsLoading, setEtfMetricsLoading] = useState(false);
    const [etfMetricsError, setEtfMetricsError] = useState<string | null>(null);
    const [stockFilter, setStockFilter] = useState('');
    const [allStocks, setAllStocks] = useState<Stock[]>([]);
    const [stocksLoading, setStocksLoading] = useState(false);
    const [stocksError, setStocksError] = useState<string | null>(null);

    useEffect(() => {
        if (activeDialog !== 'stocks' || listMode !== 'etfs') {
            setSelectedEtf(null);
            setSelectedEtfMetrics(null);
            setPeerEtfMetrics([]);
            setEtfMetricsError(null);
        }
    }, [activeDialog, listMode]);

    useEffect(() => {
        if (activeDialog !== 'stocks' || listMode !== 'stocks') {
            setSelectedStockForAnalysis(null);
        }
    }, [activeDialog, listMode]);

    useEffect(() => {
        if (!selectedEtf || listMode !== 'etfs') {
            setSelectedEtfMetrics(null);
            setPeerEtfMetrics([]);
            setEtfMetricsError(null);
            return;
        }

        let mounted = true;
        const loadEtfMetrics = async () => {
            setEtfMetricsLoading(true);
            setEtfMetricsError(null);
            try {
                const selectedFundamentals = await api.getFundamentals(selectedEtf.symbol);
                if (!mounted) return;
                setSelectedEtfMetrics(selectedFundamentals || {});

                const sameCategoryPeers = allStocks
                    .filter((candidate) =>
                        candidate.symbol !== selectedEtf.symbol
                        && (candidate.category || candidate.sector || '') === (selectedEtf.category || selectedEtf.sector || '')
                    );
                const fallbackPeers = allStocks.filter((candidate) => candidate.symbol !== selectedEtf.symbol);
                const peerCandidates = (sameCategoryPeers.length > 0 ? sameCategoryPeers : fallbackPeers).slice(0, 5);

                const peerFundamentals = await Promise.all(peerCandidates.map(async (peer) => {
                    try {
                        const details = await api.getFundamentals(peer.symbol);
                        return {
                            stock: peer,
                            dailyVolume: toNumberOrNull(details?.daily_volume ?? details?.avg_volume),
                            expenseRatio: toNumberOrNull(details?.expense_ratio)
                        };
                    } catch {
                        return {
                            stock: peer,
                            dailyVolume: null,
                            expenseRatio: null
                        };
                    }
                }));
                if (mounted) {
                    setPeerEtfMetrics(peerFundamentals);
                }
            } catch (error) {
                if (mounted) {
                    setEtfMetricsError('Unable to load ETF trading metrics right now.');
                    setPeerEtfMetrics([]);
                }
                console.error(error);
            } finally {
                if (mounted) {
                    setEtfMetricsLoading(false);
                }
            }
        };

        loadEtfMetrics();
        return () => {
            mounted = false;
        };
    }, [selectedEtf, listMode, allStocks]);

    useEffect(() => {
        if (activeDialog !== 'stocks') return;
        let mounted = true;
        const loadStocks = async () => {
            setStocksLoading(true);
            setStocksError(null);
            try {
                const stocks = listMode === 'etfs'
                    ? await api.searchEtfs('')
                    : await api.searchStocks('', marketCap);
                if (mounted) setAllStocks(stocks);
            } catch (error) {
                if (mounted) {
                    setStocksError(listMode === 'etfs'
                        ? 'Unable to load ETFs from backend.'
                        : 'Unable to load stocks from backend.');
                }
                console.error(error);
            } finally {
                if (mounted) setStocksLoading(false);
            }
        };
        loadStocks();
        return () => { mounted = false; };
    }, [activeDialog, marketCap, listMode]);

    const filteredStocks = useMemo(() => {
        const q = stockFilter.trim().toLowerCase();
        if (!q) return allStocks;
        return allStocks.filter((stock) =>
            stock.symbol.toLowerCase().includes(q)
            || stock.name.toLowerCase().includes(q)
            || (stock.sector || '').toLowerCase().includes(q)
            || (stock.category || '').toLowerCase().includes(q)
            || (stock.issuer || '').toLowerCase().includes(q)
            || (stock.isin || '').toLowerCase().includes(q)
            || (stock.instrumentType || '').toLowerCase().includes(q)
            || (stock.listingDate || '').toLowerCase().includes(q)
            || (stock.nav || '').toLowerCase().includes(q)
        );
    }, [allStocks, stockFilter]);

    const formatVolume = (value: number | null | undefined) => {
        if (typeof value !== 'number' || Number.isNaN(value)) return '-';
        return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value);
    };

    const formatExpenseRatio = (value: number | null | undefined) => {
        if (typeof value !== 'number' || Number.isNaN(value)) return '-';
        const pct = Math.abs(value) <= 1 ? value * 100 : value;
        return `${pct.toFixed(2)}%`;
    };

    return (
        <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', bgcolor: '#F9FAFB', borderRight: '1px solid #E5E7EB' }}>
            {/* Header */}
            <Box sx={{ textAlign: 'center', py: 4, mb: 2 }}>
                {/* Logo - Gradient S */}
                <Box sx={{
                    width: 56, height: 56, mx: 'auto', mb: 2,
                    background: 'linear-gradient(135deg, #7C3AED 0%, #3B82F6 100%)',
                    borderRadius: '16px 0 16px 16px',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: '0 4px 6px -1px rgba(124, 58, 237, 0.3)'
                }}>
                    <Typography variant="h3" color="white" fontWeight="900" sx={{ fontFamily: 'Inter' }}>X</Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
                    <Typography variant="h5" fontWeight="800" sx={{ color: '#111827', letterSpacing: -0.5 }}>Share</Typography>
                    <Typography variant="h5" fontWeight="800" sx={{ color: '#7C3AED', letterSpacing: -0.5 }}>X</Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" fontWeight={500} sx={{ letterSpacing: 0.5, mt: 0.5, display: 'block' }}>
                    STOCK ANALYSIS & INSIGHTS
                </Typography>
            </Box>

            <Box sx={{ flexGrow: 1, overflowY: 'auto', px: 1 }}>
                <SidebarSection title="Invest Profile & Risk" defaultExpanded>
                    <UserProfile />
                </SidebarSection>

                <SidebarSection title="Select your Caps">
                    <DiscoveryFilters />
                </SidebarSection>

                <SidebarSection title="⚙️ AI Prediction">
                    <UnderTheHood />
                </SidebarSection>
            </Box>

            {/* Footer */}
            <Box sx={{ p: 3, textAlign: 'center', borderTop: '1px solid #E5E7EB', bgcolor: 'white' }}>
                <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1, mb: 2, cursor: 'pointer' }}>
                    <Typography variant="caption" color="text.secondary" onClick={() => setActiveDialog('wiki')}>Wiki</Typography>
                    <span style={{ color: '#E5E7EB' }}>|</span>
                    <Typography variant="caption" color="text.secondary" onClick={() => setActiveDialog('howto')}>How-to?</Typography>
                    <span style={{ color: '#E5E7EB' }}>|</span>
                    <Typography variant="caption" color="text.secondary" onClick={() => setActiveDialog('stocks')}>View all Stocks</Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ lineHeight: 1.4 }}>
                    Decision support, not advice.<br />
                    Always do your own research.<br />
                    <Box component="span" sx={{ opacity: 0.6, mt: 1, display: 'block' }}>
                        Powered by Yahoo Finance · NSE
                    </Box>
                </Typography>
            </Box>

            <Dialog
                open={activeDialog !== null}
                onClose={() => setActiveDialog(null)}
                fullWidth
                maxWidth={activeDialog === 'stocks' ? 'lg' : 'md'}
                PaperProps={{
                    sx: {
                        borderRadius: 2.5,
                        border: '1px solid #e5e7eb'
                    }
                }}
            >
                <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1 }}>
                    <Typography variant="h6" fontWeight={800}>
                        {activeDialog === 'wiki' ? 'Wiki' : activeDialog === 'howto' ? 'How the Application Works' : 'View All Stocks'}
                    </Typography>
                    <IconButton onClick={() => setActiveDialog(null)} size="small">
                        <X size={18} />
                    </IconButton>
                </DialogTitle>
                <DialogContent dividers sx={{ pt: 2 }}>
                    {activeDialog === 'wiki' && (
                        <Box sx={{ color: '#334155' }}>
                            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>What this platform does</Typography>
                            <Typography variant="body2" sx={{ mb: 2 }}>
                                Share X combines governance, financial quality, valuation, and market behavior into one composite signal for Indian equities.
                            </Typography>

                            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>Core analytics</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>Governance: promoter quality, pledges, and stewardship risk.</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>Financials: growth, profitability, cash-flow quality, leverage.</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>Valuation: P/E, P/B, EV multiples, and historical context.</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>Market behavior: volatility, drawdowns, recovery behavior, beta.</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>Why NOT to Buy: mandatory counter-thesis to reduce bias.</Typography>
                            <Typography variant="body2" sx={{ mb: 2 }}>ML Insights: optional forecast/classifier/explainer when models are ready.</Typography>

                            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>Advanced modes</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>Time Travel: run analysis on historical cut-off windows.</Typography>
                            <Typography variant="body2">Scenarios: stress-test thesis under adverse macro and company shocks.</Typography>
                        </Box>
                    )}

                    {activeDialog === 'howto' && (
                        <Box sx={{ color: '#334155' }}>
                            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>Quick workflow</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>1. Set your profile in the sidebar (risk, horizon, filters).</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>2. Search/select a stock and click Analyze.</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>3. Read Overview and Why NOT to Buy before decisions.</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>4. Use Charts, Time Travel, and Scenarios for deeper validation.</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>5. Treat ML insights as a second opinion, not sole signal.</Typography>

                            <Typography variant="subtitle1" fontWeight={700} sx={{ mt: 2, mb: 1 }}>How to interpret signals</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>BUY/HOLD/AVOID/SELL reflects composite profile fit, not guaranteed returns.</Typography>
                            <Typography variant="body2" sx={{ mb: 0.8 }}>A high score with serious red flags still requires caution and sizing discipline.</Typography>
                            <Typography variant="body2">Always validate with your own research and risk limits.</Typography>
                        </Box>
                    )}

                    {activeDialog === 'stocks' && (
                        <Box>
                            <Box sx={{ display: 'flex', gap: 1, mb: 1.5 }}>
                                <Chip
                                    label="Stocks"
                                    clickable
                                    color={listMode === 'stocks' ? 'primary' : 'default'}
                                    variant={listMode === 'stocks' ? 'filled' : 'outlined'}
                                    onClick={() => setListMode('stocks')}
                                />
                                <Chip
                                    label="ETFs"
                                    clickable
                                    color={listMode === 'etfs' ? 'primary' : 'default'}
                                    variant={listMode === 'etfs' ? 'filled' : 'outlined'}
                                    onClick={() => setListMode('etfs')}
                                />
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mb: 2 }}>
                                <TextField
                                    fullWidth
                                    size="small"
                                    placeholder={listMode === 'etfs'
                                        ? 'Search ETF symbol, name, or category'
                                        : 'Search symbol, company, or sector'}
                                    value={stockFilter}
                                    onChange={(e) => setStockFilter(e.target.value)}
                                />
                                <Chip
                                    label={`${filteredStocks.length} ${listMode === 'etfs' ? 'ETFs' : 'stocks'}`}
                                    sx={{ bgcolor: '#eef2ff', color: '#4338ca', fontWeight: 700 }}
                                />
                            </Box>
                            {listMode === 'stocks' && (
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                                    <Typography variant="body2" color="text.secondary">
                                        {selectedStockForAnalysis
                                            ? `Selected: ${selectedStockForAnalysis.symbol} - ${selectedStockForAnalysis.name}`
                                            : 'Select a stock row to use it in Analysis'}
                                    </Typography>
                                    <Button
                                        variant="contained"
                                        size="small"
                                        disabled={!selectedStockForAnalysis}
                                        onClick={() => {
                                            if (!selectedStockForAnalysis) return;
                                            setCurrentStock(selectedStockForAnalysis.symbol);
                                            setActiveDialog(null);
                                        }}
                                    >
                                        Use for Analysis
                                    </Button>
                                </Box>
                            )}

                            {stocksLoading && (
                                <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                                    <CircularProgress size={28} />
                                </Box>
                            )}

                            {stocksError && <Alert severity="error">{stocksError}</Alert>}

                            {!stocksLoading && !stocksError && (
                                <TableContainer sx={{ maxHeight: 520, border: '1px solid #e5e7eb', borderRadius: 1.5 }}>
                                    <Table stickyHeader size="small">
                                        <TableHead>
                                            <TableRow>
                                                <TableCell sx={{ fontWeight: 800 }}>Symbol</TableCell>
                                                <TableCell sx={{ fontWeight: 800 }}>{listMode === 'etfs' ? 'ETF Name' : 'Company'}</TableCell>
                                                {listMode === 'etfs' ? (
                                                    <>
                                                        <TableCell sx={{ fontWeight: 800 }}>Category</TableCell>
                                                        <TableCell sx={{ fontWeight: 800 }}>Issuer</TableCell>
                                                        <TableCell sx={{ fontWeight: 800 }}>ISIN</TableCell>
                                                        <TableCell sx={{ fontWeight: 800 }}>Listed On</TableCell>
                                                        <TableCell sx={{ fontWeight: 800 }}>NAV</TableCell>
                                                    </>
                                                ) : (
                                                    <TableCell sx={{ fontWeight: 800 }}>Sector</TableCell>
                                                )}
                                            </TableRow>
                                        </TableHead>
                                        <TableBody>
                                            {filteredStocks.map((stock) => (
                                                <TableRow
                                                    key={stock.symbol}
                                                    hover
                                                    onClick={listMode === 'etfs'
                                                        ? () => setSelectedEtf(stock)
                                                        : () => setSelectedStockForAnalysis(stock)}
                                                    sx={{
                                                        cursor: 'pointer',
                                                        bgcolor: listMode === 'stocks' && selectedStockForAnalysis?.symbol === stock.symbol
                                                            ? 'rgba(99, 102, 241, 0.10)'
                                                            : 'transparent',
                                                        '&:hover': {
                                                            bgcolor: 'rgba(99, 102, 241, 0.06)'
                                                        }
                                                    }}
                                                >
                                                    <TableCell sx={{ fontWeight: 700 }}>{stock.symbol}</TableCell>
                                                    <TableCell>{stock.name || '-'}</TableCell>
                                                    {listMode === 'etfs' ? (
                                                        <>
                                                            <TableCell>{stock.category || stock.sector || 'ETF'}</TableCell>
                                                            <TableCell>{stock.issuer || '-'}</TableCell>
                                                            <TableCell>{stock.isin || '-'}</TableCell>
                                                            <TableCell>{stock.listingDate || '-'}</TableCell>
                                                            <TableCell>{stock.nav || '-'}</TableCell>
                                                        </>
                                                    ) : (
                                                        <TableCell>{stock.sector || 'Unknown'}</TableCell>
                                                    )}
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </TableContainer>
                            )}
                        </Box>
                    )}
                </DialogContent>
            </Dialog>

            <Dialog
                open={Boolean(selectedEtf)}
                onClose={() => setSelectedEtf(null)}
                fullWidth
                maxWidth="sm"
                PaperProps={{
                    sx: {
                        borderRadius: 2.5,
                        border: '1px solid #e5e7eb'
                    }
                }}
            >
                <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1 }}>
                    <Box>
                        <Typography variant="h6" fontWeight={800}>
                            {selectedEtf?.symbol}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.3 }}>
                            ETF Details
                        </Typography>
                    </Box>
                    <IconButton onClick={() => setSelectedEtf(null)} size="small">
                        <X size={18} />
                    </IconButton>
                </DialogTitle>
                <DialogContent dividers>
                        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr', gap: 1.2 }}>
                            <Box>
                                <Typography variant="caption" color="text.secondary">Name</Typography>
                                <Typography variant="body2" fontWeight={600}>{selectedEtf?.name || '-'}</Typography>
                            </Box>
                        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.2 }}>
                            <Box>
                                <Typography variant="caption" color="text.secondary">Category</Typography>
                                <Typography variant="body2" fontWeight={600}>{selectedEtf?.category || selectedEtf?.sector || '-'}</Typography>
                            </Box>
                            <Box>
                                <Typography variant="caption" color="text.secondary">Instrument Type</Typography>
                                <Typography variant="body2" fontWeight={600}>{selectedEtf?.instrumentType || 'ETF'}</Typography>
                            </Box>
                        </Box>
                        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.2 }}>
                            <Box>
                                <Typography variant="caption" color="text.secondary">Issuer</Typography>
                                <Typography variant="body2" fontWeight={600}>{selectedEtf?.issuer || '-'}</Typography>
                            </Box>
                            <Box>
                                <Typography variant="caption" color="text.secondary">ISIN</Typography>
                                <Typography variant="body2" fontWeight={600}>{selectedEtf?.isin || '-'}</Typography>
                            </Box>
                        </Box>
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.2 }}>
                                <Box>
                                    <Typography variant="caption" color="text.secondary">Listing Date</Typography>
                                    <Typography variant="body2" fontWeight={600}>{selectedEtf?.listingDate || '-'}</Typography>
                                </Box>
                                <Box>
                                    <Typography variant="caption" color="text.secondary">NAV</Typography>
                                    <Typography variant="body2" fontWeight={600}>{selectedEtf?.nav || '-'}</Typography>
                                </Box>
                            </Box>
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.2 }}>
                                <Box>
                                    <Typography variant="caption" color="text.secondary">Daily Trading Volume</Typography>
                                    <Typography variant="body2" fontWeight={700}>
                                        {formatVolume(toNumberOrNull(selectedEtfMetrics?.daily_volume ?? selectedEtfMetrics?.avg_volume))}
                                    </Typography>
                                </Box>
                                <Box>
                                    <Typography variant="caption" color="text.secondary">Expense Ratio</Typography>
                                    <Typography variant="body2" fontWeight={700}>
                                        {formatExpenseRatio(toNumberOrNull(selectedEtfMetrics?.expense_ratio))}
                                    </Typography>
                                </Box>
                            </Box>
                            {etfMetricsError && (
                                <Alert severity="warning" sx={{ mt: 0.4 }}>
                                    {etfMetricsError}
                                </Alert>
                            )}
                            <Box sx={{ mt: 0.8 }}>
                                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
                                    Peer ETFs (Volume & Expense Ratio)
                                </Typography>
                                {etfMetricsLoading ? (
                                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
                                        <CircularProgress size={22} />
                                    </Box>
                                ) : (
                                    <TableContainer sx={{ border: '1px solid #e5e7eb', borderRadius: 1.5 }}>
                                        <Table size="small">
                                            <TableHead>
                                                <TableRow>
                                                    <TableCell sx={{ fontWeight: 800 }}>Symbol</TableCell>
                                                    <TableCell sx={{ fontWeight: 800 }}>ETF</TableCell>
                                                    <TableCell sx={{ fontWeight: 800 }}>Daily Volume</TableCell>
                                                    <TableCell sx={{ fontWeight: 800 }}>Expense Ratio</TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {peerEtfMetrics.map((peer) => (
                                                    <TableRow key={peer.stock.symbol}>
                                                        <TableCell sx={{ fontWeight: 700 }}>{peer.stock.symbol}</TableCell>
                                                        <TableCell>{peer.stock.name || '-'}</TableCell>
                                                        <TableCell>{formatVolume(peer.dailyVolume)}</TableCell>
                                                        <TableCell>{formatExpenseRatio(peer.expenseRatio)}</TableCell>
                                                    </TableRow>
                                                ))}
                                                {peerEtfMetrics.length === 0 && (
                                                    <TableRow>
                                                        <TableCell colSpan={4} sx={{ color: 'text.secondary' }}>
                                                            No peer ETF metrics available.
                                                        </TableCell>
                                                    </TableRow>
                                                )}
                                            </TableBody>
                                        </Table>
                                    </TableContainer>
                                )}
                            </Box>
                        </Box>
                </DialogContent>
            </Dialog>
        </Box>
    );
};

const toNumberOrNull = (value: unknown): number | null => {
    if (value === null || value === undefined) {
        return null;
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string') {
        const cleaned = value.replace(/,/g, '').trim();
        if (!cleaned) return null;
        const parsed = Number(cleaned);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
};
