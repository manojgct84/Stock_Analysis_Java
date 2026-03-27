import React, { useEffect, useState } from 'react';
import { Box, Typography, Grid, Paper, CircularProgress, Alert, Divider, Chip } from '@mui/material';
import { api } from '../../api/client';
import type { Fundamentals as FundamentalsType } from '../../types';

interface FundamentalsProps {
    symbol: string;
}

const Fundamentals: React.FC<FundamentalsProps> = ({ symbol }) => {
    const [data, setData] = useState<FundamentalsType | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;
        const fetchData = async () => {
            setLoading(true);
            setError(null);
            try {
                const result = await api.getFundamentals(symbol);
                if (isMounted) {
                    if (result.error) {
                        setError(result.error);
                    } else {
                        setData(result);
                    }
                }
            } catch (err) {
                if (isMounted) {
                    setError("Failed to load fundamentals.");
                    console.error(err);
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
    if (!data) return <Alert severity="info">No fundamental data available.</Alert>;

    const formatCurrency = (val?: number) => val ? `₹${val.toLocaleString()}` : '-';
    const formatNumber = (val?: number, decimals = 2) => val ? val.toFixed(decimals) : '-';
    const formatPercent = (val?: number) => val ? `${(val * 100).toFixed(2)}%` : '-';
    const formatLargeNumber = (val?: number) => {
        if (!val) return '-';
        if (val >= 1.0e12) return `₹${(val / 1.0e12).toFixed(2)}T`; // Trillion (Lakh Crore is better for Indian context usually but keeping generic)
        if (val >= 1.0e7) return `₹${(val / 1.0e7).toFixed(2)} Cr`; // Crore
        return `₹${val.toLocaleString()}`;
    };

    const sections = [
        {
            title: "Valuation Measures",
            items: [
                { label: "Market Cap", value: formatLargeNumber(data.market_cap) },
                { label: "Trailing P/E", value: formatNumber(data.pe_ratio) },
                { label: "Forward P/E", value: formatNumber(data.forward_pe) },
                { label: "PEG Ratio (5yr exp)", value: formatNumber(data.peg_ratio) },
                { label: "Price / Book", value: formatNumber(data.price_to_book) },
                { label: "Price / Sales", value: formatNumber(data.price_to_sales) }, // Assuming this might be available or calculated
                { label: "Enterprise Value", value: formatLargeNumber(data.enterprise_value) },
            ]
        },
        {
            title: "Financial Highlights",
            items: [
                { label: "Total Revenue", value: formatLargeNumber(data.total_revenue) },
                { label: "Profit Margin", value: formatPercent(data.profit_margins) },
                { label: "Return on Equity", value: formatPercent(data.return_on_equity) },
                { label: "Diluted EPS", value: formatNumber(data.eps) },
                { label: "Debt / Equity", value: formatNumber(data.debt_to_equity) },
                { label: "Current Ratio", value: formatNumber(data.current_ratio) },
            ]
        },
        {
            title: "Trading Information",
            items: [
                { label: "Current Price", value: formatCurrency(data.current_price) },
                { label: "52 Week High", value: formatCurrency(data['52_week_high']) },
                { label: "52 Week Low", value: formatCurrency(data['52_week_low']) },
                { label: "Beta (5Y Monthly)", value: formatNumber(data.beta) },
                { label: "Avg Vol (3M)", value: formatNumber(data.avg_volume, 0) },
                { label: "Dividend Yield", value: formatPercent(data.dividend_yield) },
            ]
        }
    ];

    return (
        <Box sx={{ py: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                <Typography variant="h5" fontWeight="bold">
                    Fundamental Analysis
                </Typography>
                {data.sector && (
                    <Box sx={{ display: 'flex', gap: 1 }}>
                        <Chip label={data.sector} color="primary" variant="outlined" />
                        <Chip label={data.industry} color="secondary" variant="outlined" />
                    </Box>
                )}
            </Box>

            <Grid container spacing={4}>
                {sections.map((section, idx) => (
                    <Grid size={{ xs: 12, md: 4 }} key={idx}>
                        <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
                            <Typography variant="subtitle1" fontWeight="bold" gutterBottom color="primary.main">
                                {section.title}
                            </Typography>
                            <Divider sx={{ mb: 2 }} />
                            {section.items.map((item, i) => (
                                <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', mb: 1.5 }}>
                                    <Typography variant="body2" color="text.secondary">
                                        {item.label}
                                    </Typography>
                                    <Typography variant="body2" fontWeight="medium">
                                        {item.value || '-'}
                                    </Typography>
                                </Box>
                            ))}
                        </Paper>
                    </Grid>
                ))}
            </Grid>
        </Box>
    );
};

export default Fundamentals;
