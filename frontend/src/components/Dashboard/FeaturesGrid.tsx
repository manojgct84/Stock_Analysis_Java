import { Box, Paper, Typography, Grid } from '@mui/material';
import { Target, AlertTriangle, Flag, Clock } from 'lucide-react';

const features = [
    {
        title: "Contextual Signals",
        desc: "BUY, HOLD, AVOID, SELL — calibrated to your risk profile",
        icon: Target,
        iconColor: "#8B5CF6" // Purple
    },
    {
        title: "Why NOT to Buy",
        desc: "Shown for every stock, even strong BUY signals",
        icon: AlertTriangle,
        iconColor: "#F59E0B" // Orange
    },
    {
        title: "Red Flag Detection",
        desc: "Governance & financial warning systems",
        icon: Flag,
        iconColor: "#EF4444" // Red
    },
    {
        title: "Time Travel",
        desc: "Re-analyze stocks using historical data points",
        icon: Clock,
        iconColor: "#8B5CF6" // Purple
    }
];

export const FeaturesGrid = () => {
    return (
        <Grid container spacing={3} justifyContent="center">
            {features.map((feature, index) => (
                <Grid size={{ xs: 12, md: 3 }} key={index}>
                    <Paper
                        elevation={0}
                        sx={{
                            p: 3,
                            height: '100%',
                            borderRadius: 3,
                            border: '1px solid #F3F4F6'
                        }}
                    >
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                <feature.icon color={feature.iconColor} size={24} />
                                <Typography variant="subtitle2" fontWeight={700}>
                                    {feature.title}
                                </Typography>
                            </Box>
                            <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.5 }}>
                                {feature.desc}
                            </Typography>
                        </Box>
                    </Paper>
                </Grid>
            ))}
        </Grid>
    );
};
