import React from 'react';
import { Card, CardContent, Typography, Box } from '@mui/material';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area } from 'recharts';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import type { ForecastResult } from '../../types';

interface ForecastChartProps {
    data: ForecastResult;
    currentPrice: number;
}

const ForecastChart: React.FC<ForecastChartProps> = ({ data, currentPrice }) => {
    if (!data || !data.forecast || data.forecast.length === 0) {
        return (
            <Card sx={{ bgcolor: '#1A1A1A', color: 'white', borderRadius: 2 }}>
                <CardContent><Typography>Forecast Unavailable</Typography></CardContent>
            </Card>
        );
    }

    // Transform forecast array to chart data
    // Assuming 30 days forecast. We create mock dates or just "Day 1", "Day 2".
    const chartData = data.forecast.map((val, idx) => ({
        day: `Day ${idx + 1}`,
        price: val,
        lower: data.lowerBound ? data.lowerBound[idx] : val * 0.95,
        upper: data.upperBound ? data.upperBound[idx] : val * 1.05,
    }));

    // Prepend current price as Day 0
    chartData.unshift({
        day: 'Now',
        price: currentPrice,
        lower: currentPrice,
        upper: currentPrice
    });

    return (
        <Card sx={{ bgcolor: '#1A1A1A', color: 'white', borderRadius: 2 }}>
            <CardContent>
                <Box display="flex" alignItems="center" gap={1} mb={2}>
                    <ShowChartIcon sx={{ color: '#2979FF' }} />
                    <Typography variant="h6" fontWeight="bold">AI Forecast (30 Days)</Typography>
                </Box>

                <Box height={300}>
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                            <XAxis dataKey="day" stroke="#666" hide />
                            <YAxis domain={['auto', 'auto']} stroke="#666" />
                            <Tooltip
                                contentStyle={{ backgroundColor: '#333', border: 'none' }}
                                itemStyle={{ color: '#fff' }}
                                formatter={(value: any) => value.toFixed(2)}
                            />
                            <Area type="monotone" dataKey="upper" stroke="none" fill="#2979FF" fillOpacity={0.1} />
                            <Area type="monotone" dataKey="lower" stroke="none" fill="#2979FF" fillOpacity={0.1} />
                            <Line type="monotone" dataKey="price" stroke="#2979FF" strokeWidth={2} dot={false} />
                        </LineChart>
                    </ResponsiveContainer>
                </Box>

                <Typography variant="caption" color="text.secondary" align="center" display="block" mt={1}>
                    Powered by Chronos-T5 Model. Past performance is not indicative of future results.
                </Typography>

            </CardContent>
        </Card>
    );
};

export default ForecastChart;
