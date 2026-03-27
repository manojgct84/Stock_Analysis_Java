import React, { useState, useEffect } from 'react';
import { Box, Typography, Button, ButtonGroup, CircularProgress, Alert } from '@mui/material';
// @ts-ignore
import Plot from 'react-plotly.js';
import { api } from '../../api/client';

interface ChartsTabProps {
    symbol: string;
}

const ChartsTab: React.FC<ChartsTabProps> = ({ symbol }) => {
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

    // Prepare data for Plotly
    // Assuming backend returns array of { date, open, high, low, close, volume }
    const dates = history.map(item => item.date);
    const opens = history.map(item => item.open);
    const highs = history.map(item => item.high);
    const lows = history.map(item => item.low);
    const closes = history.map(item => item.close);
    // const volumes = history.map(item => item.volume); // For volume chart later

    const priceTrace: any = {
        x: dates,
        type: chartType === 'candlestick' ? 'candlestick' : 'scatter',
        name: symbol,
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

    const drawdownTrace: any = {
        x: dates,
        y: calculateDrawdown(closes),
        type: 'scatter',
        mode: 'lines',
        name: 'Drawdown %',
        fill: 'tozeroy',
        line: { color: 'red', width: 1 },
    };

    return (
        <Box sx={{ py: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" fontWeight="bold">Price History</Typography>
                <ButtonGroup size="small" variant="outlined">
                    <Button
                        variant={chartType === 'line' ? 'contained' : 'outlined'}
                        onClick={() => setChartType('line')}
                    >
                        Line
                    </Button>
                    <Button
                        variant={chartType === 'candlestick' ? 'contained' : 'outlined'}
                        onClick={() => setChartType('candlestick')}
                    >
                        Candle
                    </Button>
                </ButtonGroup>
            </Box>

            <Box sx={{ height: 400, width: '100%', mb: 4, border: '1px solid #eee', borderRadius: 2, overflow: 'hidden' }}>
                <Plot
                    data={[priceTrace]}
                    layout={{
                        autosize: true,
                        margin: { l: 50, r: 20, t: 20, b: 40 },
                        xaxis: { rangeslider: { visible: false } },
                        yaxis: { title: 'Price (₹)' },
                        showlegend: false,
                        dragmode: 'pan'
                    }}
                    useResizeHandler
                    style={{ width: '100%', height: '100%' }}
                    config={{ responsive: true, scrollZoom: true }}
                />
            </Box>

            <Typography variant="h6" fontWeight="bold" gutterBottom>Drawdown History</Typography>
            <Box sx={{ height: 300, width: '100%', border: '1px solid #eee', borderRadius: 2, overflow: 'hidden' }}>
                <Plot
                    data={[drawdownTrace]}
                    layout={{
                        autosize: true,
                        margin: { l: 50, r: 20, t: 20, b: 40 },
                        xaxis: { title: 'Year' },
                        yaxis: { title: 'Drawdown %', range: [-Math.max(...drawdownTrace.y.map(Math.abs)) * 1.1, 0] },
                        showlegend: false
                    }}
                    useResizeHandler
                    style={{ width: '100%', height: '100%' }}
                    config={{ responsive: true }}
                />
            </Box>
        </Box>
    );
};

// Helper: Calculate drawdown series
function calculateDrawdown(prices: number[]): number[] {
    let peak = prices[0];
    const drawdowns = [];
    for (const price of prices) {
        if (price > peak) peak = price;
        const dd = peak > 0 ? ((price - peak) / peak) * 100 : 0;
        drawdowns.push(dd);
    }
    return drawdowns;
}

export default ChartsTab;
