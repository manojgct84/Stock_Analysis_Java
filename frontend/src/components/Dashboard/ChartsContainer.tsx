import { Box, Paper, Tabs, Tab, Tooltip, Chip, Stack, CircularProgress, Typography } from '@mui/material';
import { useState, useEffect, useMemo } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, LineChart, Line, Legend } from 'recharts';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import axios from 'axios';
import { api } from '../../api/client';
import type { MarketIndexOption } from '../../api/types';



interface ChartsContainerProps {
    symbol: string;
}

const FALLBACK_INDEX_OPTIONS: MarketIndexOption[] = [
    { label: 'Nifty 50', value: '^NSEI' },
    { label: 'Sensex', value: '^BSESN' },
    { label: 'Nifty Bank', value: '^NSEBANK' },
    { label: 'Nifty IT', value: '^CNXIT' },
    { label: 'Nifty Smallcap 100', value: '^CNXSC' },
    { label: 'S&P 500', value: '^GSPC' },
];

export const ChartsContainer = ({ symbol }: ChartsContainerProps) => {
    const [tab, setTab] = useState(0);
    const [timeframe, setTimeframe] = useState<'weekly' | 'monthly'>('weekly');
    const [rawHistory, setRawHistory] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedIndex, setSelectedIndex] = useState('^NSEI');
    const [indexOptions, setIndexOptions] = useState<MarketIndexOption[]>(FALLBACK_INDEX_OPTIONS);

    useEffect(() => {
        let mounted = true;
        const loadAvailableIndices = async () => {
            try {
                const options = await api.getAvailableIndices();
                if (!mounted || !Array.isArray(options) || options.length === 0) {
                    return;
                }

                setIndexOptions(options);
                setSelectedIndex((previous) => {
                    if (options.some((opt) => opt.value === previous)) {
                        return previous;
                    }
                    const preferred = options.find((opt) => opt.label.toUpperCase() === 'NIFTY 50') ?? options[0];
                    return preferred.value;
                });
            } catch (err) {
                console.error("Failed to load available indices", err);
            }
        };

        loadAvailableIndices();
        return () => {
            mounted = false;
        };
    }, []);

    const selectedIndexLabel = useMemo(
        () => indexOptions.find((idx) => idx.value === selectedIndex)?.label || selectedIndex,
        [indexOptions, selectedIndex]
    );

    useEffect(() => {
        const fetchData = async () => {
            console.log("ChartsContainer: fetching for symbol:", symbol);
            if (!symbol) return;
            setLoading(true);
            setError(null);
            try {
                // Fetch 5 years of data to ensure enough history for weekly/monthly
                const response = await axios.get(`http://127.0.0.1:8080/api/market-data/history?symbol=${symbol}&years=5`);
                console.log("ChartsContainer raw response:", response.data);
                setRawHistory(response.data);
            } catch (err) {
                console.error("Failed to fetch history", err);
                setError("Failed to load chart data");
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [symbol]);

    const chartData = useMemo(() => {
        if (!rawHistory || rawHistory.length === 0) {
            console.log("ChartsContainer: rawHistory empty or null");
            return [];
        }

        console.log("ChartsContainer processing history, length:", rawHistory.length);


        // Sort by date ascending just in case
        const sorted = [...rawHistory].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

        if (timeframe === 'weekly') {
            const tempMap = new Map<string, any>();
            console.log("ChartsContainer: Aggregating weekly data...");

            sorted.forEach((day) => {
                const date = new Date(day.date);
                // Get start of the week (Monday)
                const dayOfWeek = date.getDay();
                const diff = date.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
                // Create a new date object to avoid mutation issues
                const monday = new Date(date);
                monday.setDate(diff);
                const key = monday.toISOString().split('T')[0];

                // Keep the latest available data for that week
                tempMap.set(key, {
                    name: day.date, // Use actual date for tooltip
                    price: day.close,
                    date: day.date,
                    weekKey: key
                });
            });

            // Convert map to array and sort
            const result = Array.from(tempMap.values()).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
            console.log("ChartsContainer: Weekly data count:", result.length);
            return result;

        } else {
            console.log("ChartsContainer: Aggregating monthly data...");
            // Monthly
            const tempMap = new Map<string, any>();

            sorted.forEach((day) => {
                const key = day.date.substring(0, 7); // YYYY-MM
                // Always overwrite, so we get the last entry of the month
                tempMap.set(key, {
                    name: day.date.substring(0, 7),
                    price: day.close,
                    date: day.date
                });
            });
            const result = Array.from(tempMap.values()).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
            console.log("ChartsContainer: Monthly data count:", result.length);
            return result;
        }
    }, [rawHistory, timeframe]);

    return (
        <Paper sx={{ p: 3, height: 'auto' }}>
            <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Tabs value={tab} onChange={(_, v) => setTab(v)} textColor="primary" indicatorColor="primary">
                    <Tab label={
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            Price Action
                            <Tooltip title="Price action refers to the movement of a security's price plotted over time.">
                                <InfoOutlinedIcon fontSize="small" sx={{ fontSize: 16, color: 'text.secondary', opacity: 0.7 }} />
                            </Tooltip>
                        </Box>
                    } />
                </Tabs>

                <Stack direction="row" spacing={1} sx={{ mr: 2 }}>
                    <Chip
                        label="Weekly"
                        size="small"
                        color={timeframe === 'weekly' ? "primary" : "default"}
                        variant={timeframe === 'weekly' ? "filled" : "outlined"}
                        onClick={() => setTimeframe('weekly')}
                        sx={{ cursor: 'pointer' }}
                    />
                    <Chip
                        label="Monthly"
                        size="small"
                        color={timeframe === 'monthly' ? "primary" : "default"}
                        variant={timeframe === 'monthly' ? "filled" : "outlined"}
                        onClick={() => setTimeframe('monthly')}
                        sx={{ cursor: 'pointer' }}
                    />
                </Stack>
            </Box>

            <Box sx={{ mb: 4 }}>
                <Typography variant="h6" gutterBottom>Price History</Typography>
                <Box sx={{ height: 400, width: '100%' }}>
                    {loading ? (
                        <Box sx={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                            <CircularProgress size={30} />
                        </Box>
                    ) : error ? (
                        <Typography color="error">{error}</Typography>
                    ) : (
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={chartData}>
                                <defs>
                                    <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#6366F1" stopOpacity={0.3} />
                                        <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <XAxis dataKey="name" tickFormatter={(v) => timeframe === 'monthly' ? v : new Date(v).toLocaleDateString()} minTickGap={30} />
                                <YAxis domain={['auto', 'auto']} />
                                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                                <RechartsTooltip
                                    labelFormatter={(l) => `Date: ${l}`}
                                    formatter={(value: any) => [
                                        value !== undefined ? `₹${typeof value === 'number' ? value.toFixed(2) : value}` : '',
                                        'Price'
                                    ]}
                                />
                                <Area type="monotone" dataKey="price" stroke="#6366F1" fillOpacity={1} fill="url(#colorPrice)" />
                            </AreaChart>
                        </ResponsiveContainer>
                    )}
                </Box>
            </Box>

            <Box sx={{ mb: 4 }}>
                <Typography variant="h6" gutterBottom>Price Drawdown</Typography>
                <Box sx={{ height: 300, width: '100%' }}>
                    <DrawdownChart data={chartData} />
                </Box>
            </Box>

            <Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Typography variant="h6">Relative Performance</Typography>
                    <IndexSelector options={indexOptions} selectedIndex={selectedIndex} onSelect={setSelectedIndex} />
                </Box>
                <Box sx={{ height: 300, width: '100%' }}>
                    <IndexChart
                        symbol={selectedIndex}
                        indexLabel={selectedIndexLabel}
                        stockSymbol={symbol}
                        stockData={chartData}
                    />
                </Box>
            </Box>
        </Paper>
    );
};

// Sub-components for better organization

const DrawdownChart = ({ data }: { data: any[] }) => {
    const drawdownData = useMemo(() => {
        if (!data || data.length === 0) return [];
        let maxPrice = -Infinity;
        return data.map(d => {
            if (d.price > maxPrice) maxPrice = d.price;
            const dd = maxPrice !== 0 ? ((d.price - maxPrice) / maxPrice) * 100 : 0;
            return {
                ...d,
                drawdown: dd
            };
        });
    }, [data]);

    if (!data.length) return <Typography color="text.secondary">No data for drawdown.</Typography>;

    return (
        <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={drawdownData}>
                <defs>
                    <linearGradient id="colorDD" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                    </linearGradient>
                </defs>
                <XAxis dataKey="name" minTickGap={30} tick={false} />
                <YAxis />
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <RechartsTooltip
                    formatter={(value: any) => [
                        value !== undefined ? `${typeof value === 'number' ? value.toFixed(2) : value}%` : '',
                        'Drawdown'
                    ]}
                    labelFormatter={(l) => `Date: ${l}`}
                />
                <Area type="monotone" dataKey="drawdown" stroke="#ef4444" fillOpacity={1} fill="url(#colorDD)" />
            </AreaChart>
        </ResponsiveContainer>
    );
};

const IndexSelector = ({
    options,
    selectedIndex,
    onSelect
}: {
    options: MarketIndexOption[],
    selectedIndex: string,
    onSelect: (s: string) => void
}) => {
    return (
        <Box component="select" value={selectedIndex} onChange={(e) => onSelect(e.target.value)} sx={{ p: 1, borderRadius: 1, borderColor: 'divider' }}>
            {options.map(idx => <option key={idx.value} value={idx.value}>{idx.label}</option>)}
        </Box>
    );
};

const IndexChart = ({
    symbol,
    indexLabel,
    stockSymbol,
    stockData
}: {
    symbol: string,
    indexLabel: string,
    stockSymbol: string,
    stockData: any[]
}) => {
    const [history, setHistory] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const fetchIndex = async () => {
            setLoading(true);
            try {
                const encoded = encodeURIComponent(symbol);
                const res = await axios.get(`http://127.0.0.1:8080/api/market-data/history?symbol=${encoded}&years=5`);
                setHistory(res.data);
            } catch (e) {
                console.error("Failed to fetch index", e);
            } finally {
                setLoading(false);
            }
        };
        fetchIndex();
    }, [symbol]);

    const chartData = useMemo(() => {
        if (!history.length || !stockData.length) return [];

        // 1. Create maps for O(1) lookup
        const stockMap = new Map(stockData.map(d => [d.date.split('T')[0], d.price])); // key: YYYY-MM-DD
        const indexMap = new Map();
        history.forEach(d => {
            indexMap.set(d.date.split('T')[0], d.close);
        });

        // 2. Find common dates
        const commonDates = stockData
            .map(d => d.date.split('T')[0])
            .filter(date => stockMap.has(date) && indexMap.has(date))
            .sort();

        if (commonDates.length === 0) return [];

        const startDate = commonDates[0];
        const baseStock = stockMap.get(startDate);
        const baseIndex = indexMap.get(startDate);

        // 3. Build normalized data
        return commonDates.map(date => {
            const stockPrice = stockMap.get(date);
            const indexPrice = indexMap.get(date);
            return {
                name: date,
                stockReturn: ((stockPrice - baseStock) / baseStock) * 100,
                indexReturn: ((indexPrice - baseIndex) / baseIndex) * 100
            };
        });

    }, [history, stockData]);

    if (loading) return <Box sx={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center' }}><CircularProgress size={20} /></Box>;
    if (!chartData.length) return <Typography color="text.secondary">No common data for comparison.</Typography>;

    return (
        <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
                <XAxis dataKey="name" minTickGap={30} tick={false} />
                <YAxis unit="%" />
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <RechartsTooltip
                    formatter={(value: any, seriesName: any, item: any) => {
                        const valueText = value !== undefined
                            ? `${typeof value === 'number' ? value.toFixed(2) : value}%`
                            : '';
                        const fallback = item?.dataKey === 'stockReturn'
                            ? stockSymbol
                            : indexLabel;
                        const label = (typeof seriesName === 'string' && seriesName.trim().length > 0)
                            ? seriesName
                            : fallback;
                        return [valueText, label];
                    }}
                    labelFormatter={(l) => `Date: ${l}`}
                />
                <Legend />
                <Line
                    type="monotone"
                    dataKey="stockReturn"
                    name={stockSymbol}
                    stroke="#0284c7"
                    dot={false}
                    strokeWidth={2.4}
                />
                <Line
                    type="monotone"
                    dataKey="indexReturn"
                    name={indexLabel}
                    stroke="#ea580c"
                    dot={false}
                    strokeWidth={2.4}
                />
            </LineChart>
        </ResponsiveContainer>
    );
};
