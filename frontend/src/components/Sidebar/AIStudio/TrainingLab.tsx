import { useState, useEffect } from 'react';
import { Box, Typography, Paper, Chip, Button, LinearProgress } from '@mui/material';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { CheckCircle, Play, AlertCircle } from 'lucide-react';
import { api } from '../../../api/client';

export const TrainingLab = () => {
    const [history, setHistory] = useState<any[]>([]);
    const [status, setStatus] = useState<string>('idle');
    const [progress, setProgress] = useState(0);
    const [message, setMessage] = useState('');
    const [dataFiles, setDataFiles] = useState<any[]>([]);

    const fetchStatus = async () => {
        try {
            const res = await api.getCustomModelStatus();
            if (res) {
                setStatus(res.status);
                setProgress(res.progress);
                setMessage(res.message);
                if (res.history) {
                    setHistory(res.history);
                }

                // Update file status based on presence
                const files = [];
                if (res.data_path) {
                    files.push({ name: res.data_path.split('/').pop(), status: 'Ready' });
                } else {
                    files.push({ name: 'No Data Uploaded', status: 'Missing' });
                }
                setDataFiles(files);
            }
        } catch (e) {
            console.error(e);
        }
    };

    useEffect(() => {
        fetchStatus();
        const interval = setInterval(fetchStatus, 1000);
        return () => clearInterval(interval);
    }, []);

    const startTraining = async () => {
        try {
            await api.trainCustomModel({ epochs: 20 });
            fetchStatus();
        } catch (e) {
            console.error(e);
        }
    };

    const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        if (event.target.files && event.target.files.length > 0) {
            const file = event.target.files[0];
            try {
                await api.uploadCustomData(file);
                fetchStatus();
            } catch (e) {
                console.error("Upload failed", e);
            }
        }
    };

    return (
        <Box p={3}>
            <Typography variant="h6" fontWeight={700} gutterBottom>ML Training Lab</Typography>
            <Box display="flex" gap={2} mb={2}>
                <Button
                    variant="outlined"
                    component="label"
                    startIcon={<CheckCircle size={16} />}
                    sx={{ borderRadius: 2, textTransform: 'none' }}
                >
                    Upload Training Data
                    <input
                        type="file"
                        hidden
                        accept=".csv,.json"
                        onChange={handleFileUpload}
                    />
                </Button>
                <Button
                    variant="contained"
                    color="primary"
                    startIcon={<Play size={16} />}
                    onClick={startTraining}
                    disabled={status === 'training' || !dataFiles.some(f => f.status === 'Ready')}
                    sx={{ borderRadius: 2, textTransform: 'none' }}
                >
                    {status === 'training' ? 'Training...' : 'Start Simulation'}
                </Button>
            </Box>

            {/* Status Bar */}
            {status === 'training' && (
                <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, mb: 3, bgcolor: 'background.default' }}>
                    <Box display="flex" justifyContent="space-between" mb={1}>
                        <Typography variant="body2" color="text.secondary">{message}</Typography>
                        <Typography variant="body2" fontWeight={600}>{progress}%</Typography>
                    </Box>
                    <LinearProgress variant="determinate" value={progress} sx={{ borderRadius: 1, height: 8 }} />
                </Paper>
            )}

            {/* Chart */}
            {(status === 'training' || status === 'completed' || history.length > 0) && (
                <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, mb: 3 }}>
                    <Typography variant="subtitle2" fontWeight={600} mb={2}>Training Progress (Loss vs Accuracy)</Typography>
                    <Box height={300} position="relative">
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={history.length > 0 ? history : []}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                                <XAxis dataKey="epoch" stroke="#9CA3AF" fontSize={12} label={{ value: 'Epoch', position: 'insideBottom', offset: -5 }} />
                                <YAxis stroke="#9CA3AF" fontSize={12} />
                                <Tooltip contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
                                <Legend />
                                <Line type="monotone" dataKey="loss" stroke="#8B5CF6" strokeWidth={2} dot={{ r: 3 }} name="Loss" isAnimationActive={false} />
                                <Line type="monotone" dataKey="accuracy" stroke="#10B981" strokeWidth={2} dot={{ r: 3 }} name="Accuracy" isAnimationActive={false} />
                            </LineChart>
                        </ResponsiveContainer>
                        {history.length === 0 && (
                            <Box
                                position="absolute"
                                top={0}
                                left={0}
                                right={0}
                                bottom={0}
                                display="flex"
                                justifyContent="center"
                                alignItems="center"
                                bgcolor="rgba(255,255,255,0.7)"
                                zIndex={1}
                            >
                                <Typography color="text.secondary">No training data available. Start simulation to see metrics.</Typography>
                            </Box>
                        )}
                    </Box>
                </Paper>
            )}

            {/* Data Validator */}
            <Typography variant="subtitle2" fontWeight={700} gutterBottom>Data Validator</Typography>
            <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
                <Box sx={{ display: 'flex', borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.default', p: 1.5 }}>
                    <Box flex={2}><Typography variant="caption" fontWeight={600} color="text.secondary">Dataset</Typography></Box>
                    <Box flex={1}><Typography variant="caption" fontWeight={600} color="text.secondary">Status</Typography></Box>
                </Box>
                {dataFiles.map((file, i) => (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', p: 1.5, borderBottom: i < dataFiles.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
                        <Box flex={2}><Typography variant="body2">{file.name}</Typography></Box>
                        <Box flex={1}>
                            <Chip
                                icon={file.status === 'Ready' ? <CheckCircle size={12} /> : <AlertCircle size={12} />}
                                label={file.status}
                                size="small"
                                color={file.status === 'Ready' ? "success" : "warning"}
                                sx={{ fontWeight: 600, height: 24 }}
                            />
                        </Box>
                    </Box>
                ))}
                {dataFiles.length === 0 && (
                    <Box p={2}>
                        <Typography variant="body2" color="text.secondary">No datasets detected.</Typography>
                    </Box>
                )}
            </Paper>
        </Box>
    );
};
