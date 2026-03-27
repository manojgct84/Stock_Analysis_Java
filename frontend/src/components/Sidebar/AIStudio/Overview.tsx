import { Box, Typography, Button, Paper, Alert } from '@mui/material';
import { CheckCircle, AlertTriangle, Zap, Server } from 'lucide-react';
import { useAppStore } from '../../../store/useAppStore';

export const Overview = ({ onChangeTab }: { onChangeTab: (t: number) => void }) => {
    const { health, loading, successMessage, error } = useAppStore();
    const backendOnline = health?.backend === 'up' || health?.backend === 'ok';
    const isStaleConnectivityError = error === 'Failed to connect to backend system.' && backendOnline;
    const visibleError = isStaleConnectivityError ? null : error;

    const getStatusColor = (status: string) => {
        if (status === 'available' || status === 'up' || status === 'ok') return 'success.main';
        return 'error.main';
    };

    return (
        <Box p={3}>
            {/* Quick Status Cards */}
            <Box display="grid" gridTemplateColumns="1fr 1fr" gap={2} mb={3}>
                <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                    <Server size={24} color={backendOnline ? '#10B981' : '#EF4444'} />
                    <Typography variant="subtitle2" fontWeight={600}>Backend</Typography>
                    <Typography variant="caption" color={getStatusColor(health?.backend || 'down')}>
                        {backendOnline ? 'Online' : 'Offline'}
                    </Typography>
                </Paper>
                <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                    <Zap size={24} color={health?.ml_initialized ? '#10B981' : '#F59E0B'} />
                    <Typography variant="subtitle2" fontWeight={600}>AI Engine</Typography>
                    <Typography variant="caption" color={health?.ml_initialized ? 'success.main' : 'warning.main'}>
                        {health?.ml_initialized ? 'Ready' : 'Not Initialized'}
                    </Typography>
                </Paper>
            </Box>

            {/* System Messages */}
            {visibleError && <Alert severity="error" sx={{ mb: 2 }}>{visibleError}</Alert>}
            {successMessage && health?.ml_initialized && (
                <Alert severity="success" sx={{ mb: 2 }}>{successMessage}</Alert>
            )}
            {successMessage && !health?.ml_initialized && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                    Initialization request completed, but AI Engine is still not ready.
                </Alert>
            )}

            {/* Initialization Action */}
            <Paper sx={{ p: 2.5, bgcolor: 'primary.50', borderRadius: 3, mb: 3 }} elevation={0}>
                <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                    Initialize System
                </Typography>
                <Typography variant="body2" color="text.secondary" paragraph>
                    Load AI models into memory to enable forecasting and analysis features.
                </Typography>

                <Button
                    variant="contained"
                    fullWidth
                    color="secondary"
                    onClick={() => onChangeTab(1)} // Go to Model Manager to init
                    disabled={loading}
                    sx={{ borderRadius: 2, textTransform: 'none' }}
                >
                    Configure & Initialize
                </Button>
            </Paper>

            {/* Feature Status */}
            <Typography variant="subtitle2" fontWeight={700} gutterBottom>Data Sources</Typography>
            <Box display="flex" flexDirection="column" gap={1}>
                {Object.entries(health?.data_sources || {}).map(([source, status]: [string, any]) => (
                    <Paper key={source} variant="outlined" sx={{ p: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Typography variant="body2" sx={{ textTransform: 'capitalize' }}>{source.replace('_', ' ')}</Typography>
                        {status === 'available' ? (
                            <Box display="flex" alignItems="center" gap={0.5} color="success.main">
                                <CheckCircle size={14} /> <Typography variant="caption" fontWeight={600}>Active</Typography>
                            </Box>
                        ) : (
                            <Box display="flex" alignItems="center" gap={0.5} color="error.main">
                                <AlertTriangle size={14} /> <Typography variant="caption" fontWeight={600}>Error</Typography>
                            </Box>
                        )}
                    </Paper>
                ))}
            </Box>
        </Box>
    );
};
