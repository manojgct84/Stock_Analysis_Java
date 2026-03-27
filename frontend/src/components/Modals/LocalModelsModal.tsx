import React, { useState, useEffect } from 'react';
import {
    Dialog, DialogTitle, DialogContent, DialogActions,
    Button, Typography, Box, IconButton, Chip, CircularProgress,
    List, ListItem, ListItemText, ListItemSecondaryAction, Divider
} from '@mui/material';
import { X, Download, Check, AlertCircle } from 'lucide-react';
import { api } from '../../api/client';

interface LocalModelsModalProps {
    open: boolean;
    onClose: () => void;
}

export const LocalModelsModal: React.FC<LocalModelsModalProps> = ({ open, onClose }) => {
    const [models, setModels] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [downloading, setDownloading] = useState<Record<string, boolean>>({});

    const fetchModels = async () => {
        setLoading(true);
        try {
            const data = await api.getAvailableModels();
            setModels(data);
        } catch (err) {
            setError("Failed to load models");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        let intervalId: any;
        if (open) {
            fetchModels();
            // Poll every 2 seconds to check status
            intervalId = setInterval(fetchModels, 2000);
        }
        return () => {
            if (intervalId) clearInterval(intervalId);
        };
    }, [open]);

    // Cleanup local downloading state when models update
    useEffect(() => {
        setDownloading(prev => {
            const next = { ...prev };
            let changed = false;
            models.forEach(m => {
                if (next[m.id]) {
                    // If backend confirms finished (installed, failed) or downloading, 
                    // we can let backend drive the UI for 'installed'/'failed'.
                    // If 'available', it implies we are either start of download (keep local true) 
                    // or it failed silently/reset. 
                    // Safe bet: if installed or failed, clear local.
                    if (m.status === 'installed' || m.status === 'failed') {
                        delete next[m.id];
                        changed = true;
                    }
                }
            });
            return changed ? next : prev;
        });
    }, [models]);

    const handleDownload = async (modelId: string) => {
        setDownloading(prev => ({ ...prev, [modelId]: true }));
        try {
            await api.downloadModel(modelId);
            fetchModels();
        } catch (err) {
            console.error(err);
            setDownloading(prev => ({ ...prev, [modelId]: false }));
        }
    };

    return (
        <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                Manage Local Models
                <IconButton onClick={onClose} size="small"><X size={20} /></IconButton>
            </DialogTitle>
            <DialogContent dividers>
                {loading && models.length === 0 ? (
                    <Box display="flex" justifyContent="center" p={3}><CircularProgress /></Box>
                ) : error ? (
                    <Box color="error.main" display="flex" alignItems="center" gap={1}>
                        <AlertCircle size={20} /> {error}
                    </Box>
                ) : (
                    <List disablePadding>
                        {models.map((model, index) => {
                            const isDownloading = downloading[model.id] || model.status === 'downloading';
                            return (
                                <React.Fragment key={model.id}>
                                    {index > 0 && <Divider component="li" />}
                                    <ListItem alignItems="flex-start" sx={{ px: 1 }}>
                                        <ListItemText
                                            primary={
                                                <Box display="flex" alignItems="center" gap={1}>
                                                    <Typography variant="subtitle1" fontWeight={600}>
                                                        {model.name}
                                                    </Typography>
                                                    <Chip
                                                        label={model.layer}
                                                        size="small"
                                                        color={model.layer === 'forecaster' ? 'primary' : 'default'}
                                                        variant="outlined"
                                                        sx={{ height: 20, fontSize: '0.7rem' }}
                                                    />
                                                </Box>
                                            }
                                            secondary={
                                                <Box mt={0.5}>
                                                    <Typography variant="body2" color="text.secondary">
                                                        {model.description}
                                                    </Typography>
                                                    <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                                                        Size: {model.size_gb} GB
                                                    </Typography>
                                                </Box>
                                            }
                                        />
                                        <ListItemSecondaryAction>
                                            {model.status === 'installed' ? (
                                                <Chip
                                                    icon={<Check size={14} />}
                                                    label="Installed"
                                                    color="success"
                                                    size="small"
                                                    variant="filled"
                                                />
                                            ) : model.status === 'failed' ? (
                                                <Box display="flex" flexDirection="column" alignItems="flex-end" gap={0.5}>
                                                    <Typography variant="caption" color="error">Download Failed</Typography>
                                                    <Button
                                                        variant="outlined"
                                                        color="error"
                                                        size="small"
                                                        onClick={() => handleDownload(model.id)}
                                                        disabled={isDownloading}
                                                    >
                                                        Retry
                                                    </Button>
                                                </Box>
                                            ) : (
                                                <Button
                                                    variant="contained"
                                                    size="small"
                                                    startIcon={isDownloading ? <CircularProgress size={16} color="inherit" /> : <Download size={16} />}
                                                    onClick={() => handleDownload(model.id)}
                                                    disabled={isDownloading}
                                                >
                                                    {isDownloading ? 'Downloading...' : 'Download'}
                                                </Button>
                                            )}
                                        </ListItemSecondaryAction>
                                    </ListItem>
                                </React.Fragment>
                            );
                        })}
                    </List>
                )}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
    );
};
