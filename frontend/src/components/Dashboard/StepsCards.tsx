import { Box, Paper, Typography, Grid } from '@mui/material';

const steps = [
    {
        id: 1,
        title: "Enter a stock symbol from NSE exchange",
        color: "#8B5CF6"
    },
    {
        id: 2,
        title: "Set your personalized risk profile",
        color: "#8B5CF6"
    },
    {
        id: 3,
        title: "Click Analyze for deep technical insights",
        color: "#8B5CF6"
    }
];

export const StepsCards = () => {
    return (
        <Grid container spacing={3} sx={{ mb: 6 }} justifyContent="center">
            {steps.map((step) => (
                <Grid size={{ xs: 12, md: 4 }} key={step.id}>
                    <Paper
                        elevation={0}
                        sx={{
                            p: 4,
                            height: '100%',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-start',
                            borderRadius: 3,
                            border: '1px solid #F3F4F6',
                            transition: 'all 0.2s',
                            '&:hover': { transform: 'translateY(-4px)', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)' }
                        }}
                    >
                        <Box sx={{
                            width: 32, height: 32,
                            borderRadius: '50%',
                            bgcolor: step.color,
                            color: 'white',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontWeight: 'bold', mb: 2
                        }}>
                            {step.id}
                        </Box>
                        <Typography variant="body1" fontWeight={600} color="text.primary">
                            {step.title}
                        </Typography>
                    </Paper>
                </Grid>
            ))}
        </Grid>
    );
};
