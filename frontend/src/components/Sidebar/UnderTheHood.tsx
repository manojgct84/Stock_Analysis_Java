import { useEffect, useState } from 'react';
import { Box, Typography, Button, Paper, Switch, Dialog } from '@mui/material';
import { Cpu, Settings } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { AIStudio } from './AIStudio/AIStudio';

export const UnderTheHood = () => {
    const { health, checkHealth, mlEnabled, setMlEnabled } = useAppStore();
    const [studioOpen, setStudioOpen] = useState(false);

    useEffect(() => {
        if (!health) checkHealth();
    }, []);

    // Minimized "Entry" View for Sidebar
    return (
        <Box p={2}>
            <Paper
                elevation={0}
                sx={{
                    p: 2,
                    borderRadius: 3,
                    bgcolor: 'primary.50',
                    border: '1px solid',
                    borderColor: 'primary.100',
                    textAlign: 'center'
                }}
            >
                <Box
                    sx={{
                        width: 48, height: 48,
                        bgcolor: 'white',
                        borderRadius: '50%',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        mx: 'auto', mb: 1.5,
                        boxShadow: '0 4px 12px rgba(99, 102, 241, 0.15)'
                    }}
                >
                    <Cpu size={24} color="#7C3AED" />
                </Box>

                <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                    AI Studio
                </Typography>
                <Typography variant="caption" color="text.secondary" paragraph sx={{ lineHeight: 1.4 }}>
                    Manage models, train custom AI, and monitor system health.
                </Typography>

                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        px: 1.5,
                        py: 1,
                        mb: 2,
                        bgcolor: 'background.paper',
                        borderRadius: 2,
                        border: '1px solid',
                        borderColor: 'primary.100',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.02)'
                    }}
                >
                    <Box display="flex" alignItems="center" gap={1}>
                        <Box
                            sx={{
                                width: 28, height: 28,
                                bgcolor: mlEnabled ? 'primary.main' : 'grey.200',
                                borderRadius: '8px',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                color: 'white',
                                transition: 'all 0.3s ease'
                            }}
                        >
                            <Cpu size={16} />
                        </Box>
                        <Typography variant="body2" fontWeight={600} color={mlEnabled ? 'primary.main' : 'text.secondary'}>
                            ML Analysis
                        </Typography>
                    </Box>
                    <Switch
                        size="small"
                        checked={mlEnabled}
                        onChange={(e) => setMlEnabled(e.target.checked)}
                        sx={{
                            '& .MuiSwitch-switchBase.Mui-checked': { color: '#7C3AED' },
                            '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#7C3AED' }
                        }}
                    />
                </Box>

                <Button
                    variant="contained"
                    fullWidth
                    color="secondary"
                    startIcon={<Settings size={16} />}
                    onClick={() => setStudioOpen(true)}
                    sx={{ borderRadius: 2, textTransform: 'none', mb: 1 }}
                >
                    Open Studio
                </Button>

                <Box display="flex" justifyContent="center" gap={2} mt={2}>
                    <Box display="flex" alignItems="center" gap={0.5}>
                        <Box width={8} height={8} borderRadius="50%" bgcolor={health?.backend === 'up' ? '#10B981' : '#EF4444'} />
                        <Typography variant="caption" fontWeight={600}>Backend</Typography>
                    </Box>
                    <Box display="flex" alignItems="center" gap={0.5}>
                        <Box width={8} height={8} borderRadius="50%" bgcolor={health?.ml_initialized ? '#10B981' : '#F59E0B'} />
                        <Typography variant="caption" fontWeight={600}>AI Engine</Typography>
                    </Box>
                </Box>
            </Paper>

            {/* Quick Stats or Mini-Charts could go here */}
            {health?.ml_initialized && (
                <Box mt={2}>
                    <Typography variant="caption" fontWeight={700} color="text.secondary" gutterBottom>
                        ACTIVE MODELS
                    </Typography>
                    {health?.ml_ensemble && Object.entries(health.ml_ensemble).map(([key, val]: [string, any]) => (
                        <Box key={key} display="flex" justifyContent="space-between" py={0.5} borderBottom="1px solid #f0f0f0">
                            <Typography variant="caption" sx={{ textTransform: 'capitalize' }}>{key}</Typography>
                            <Typography variant="caption" fontWeight={600} color="primary.main">{val?.model || 'Generic'}</Typography>
                        </Box>
                    ))}
                </Box>
            )}

            <Dialog
                open={studioOpen}
                onClose={() => setStudioOpen(false)}
                fullWidth
                maxWidth="xl"
                PaperProps={{
                    sx: {
                        borderRadius: 2.5,
                        overflow: 'hidden',
                        bgcolor: 'background.default'
                    }
                }}
            >
                <AIStudio mode="modal" onClose={() => setStudioOpen(false)} />
            </Dialog>
        </Box>
    );
};
