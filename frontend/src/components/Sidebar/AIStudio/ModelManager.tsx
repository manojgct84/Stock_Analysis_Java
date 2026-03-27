import { useState, useEffect } from 'react';
import { Box, Typography, Paper, Chip, Button, Radio, RadioGroup, FormControlLabel, CircularProgress, Alert, Skeleton } from '@mui/material';
import { Download, Play, CheckCircle, X } from 'lucide-react';
import { api } from '../../../api/client';
import { useAppStore } from '../../../store/useAppStore';

type ModelInfo = {
    id: string;
    name: string;
    layer: string;
    description: string;
    size_gb: number;
    downloaded: boolean;
    status: 'installed' | 'downloading' | 'available' | 'failed' | 'local' | string;
    download_supported?: boolean;
    download_progress_pct?: number | null;
    download_elapsed_seconds?: number | null;
    status_message?: string | null;
};

type RuntimeLayer = {
    model?: string;
    ready?: boolean;
    error?: string | null;
    device?: string | null;
};

const FALLBACK_MODELS: ModelInfo[] = [
    {
        id: 'chronos-t5-small',
        name: 'Chronos-T5 Small',
        layer: 'forecaster',
        description: 'Time-series forecaster for short to mid horizon prediction',
        size_gb: 0.8,
        downloaded: false,
        status: 'available',
        download_supported: true,
        status_message: 'Catalog loaded in fallback mode.',
    },
    {
        id: 'timesfm-small',
        name: 'TimesFM Small',
        layer: 'forecaster',
        description: 'Google TimesFM baseline forecaster',
        size_gb: 0.2,
        downloaded: false,
        status: 'available',
        download_supported: true,
        status_message: 'Catalog loaded in fallback mode.',
    },
    {
        id: 'lightgbm',
        name: 'LightGBM',
        layer: 'classifier',
        description: 'Fast gradient boosting, low memory usage',
        size_gb: 0.05,
        downloaded: true,
        status: 'local',
        download_supported: false,
        status_message: 'No download required. This model is trained locally.',
    },
    {
        id: 'catboost',
        name: 'CatBoost',
        layer: 'classifier',
        description: 'Best with categorical features, robust to overfitting',
        size_gb: 0.1,
        downloaded: true,
        status: 'local',
        download_supported: false,
        status_message: 'No download required. This model is trained locally.',
    },
    {
        id: 'qwen2.5-3b',
        name: 'Qwen2.5-3B-Instruct',
        layer: 'explainer',
        description: 'Local LLM for compact explanatory narratives',
        size_gb: 2.0,
        downloaded: false,
        status: 'available',
        download_supported: true,
        status_message: 'Catalog loaded in fallback mode.',
    },
    {
        id: 'qwen2.5-7b',
        name: 'Qwen2.5-7B-Instruct',
        layer: 'explainer',
        description: 'Higher-quality explanatory model with larger footprint',
        size_gb: 4.0,
        downloaded: false,
        status: 'available',
        download_supported: true,
        status_message: 'Catalog loaded in fallback mode.',
    },
];

export const ModelManager = () => {
    const { health, setHealth, setLoading, setError, setSuccessMessage } = useAppStore();
    const [models, setModels] = useState<ModelInfo[]>([]);
    const [isRefreshing, setIsRefreshing] = useState(true);
    const [selectedForecaster, setSelectedForecaster] = useState('chronos-t5-small');
    const [selectedClassifier, setSelectedClassifier] = useState('lightgbm');
    const [selectedExplainer, setSelectedExplainer] = useState('qwen2.5-3b');
    const [initializing, setInitializing] = useState(false);
    const [initMessages, setInitMessages] = useState<string[]>([]);
    const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

    useEffect(() => {
        const refreshModelData = async () => {
            try {
                const [healthResult, modelResult] = await Promise.allSettled([
                    api.getSystemHealth(),
                    api.getAvailableModels()
                ]);

                let latestHealth: any = null;
                if (healthResult.status === 'fulfilled') {
                    latestHealth = healthResult.value;
                    setHealth(healthResult.value);
                }

                if (modelResult.status === 'fulfilled' && modelResult.value.length > 0) {
                    setModels(modelResult.value);
                    setFallbackNotice(null);
                } else {
                    setModels((prev) => (prev.length > 0 ? prev : FALLBACK_MODELS));
                    const modelError = modelResult.status === 'rejected'
                        ? (modelResult.reason instanceof Error ? modelResult.reason.message : String(modelResult.reason))
                        : 'No models returned from ML service';
                    const healthHint = latestHealth?.ml_service?.status === 'down'
                        ? `ML service is ${latestHealth.ml_service.status}.`
                        : '';
                    setFallbackNotice(`Showing fallback model catalog. ${healthHint} ${modelError}`.trim());
                }
            } catch (e) {
                console.error('Failed to refresh model manager state', e);
                setModels((prev) => (prev.length > 0 ? prev : FALLBACK_MODELS));
                setFallbackNotice('Showing fallback model catalog while model service is initializing.');
            } finally {
                setIsRefreshing(false);
            }
        };

        refreshModelData();
        const interval = setInterval(refreshModelData, 5000);
        return () => clearInterval(interval);
    }, [setHealth]);

    const handleInitialize = async () => {
        setInitializing(true);
        setLoading(true);
        setError(null);
        setSuccessMessage(null);
        try {
            const response = await api.initMlModels({
                forecaster: selectedForecaster,
                classifier: selectedClassifier,
                explainer: selectedExplainer
            });

            if (Array.isArray(response?.messages)) {
                setInitMessages(response.messages);
            } else {
                setInitMessages([]);
            }

            let refreshedHealth: any = null;
            try {
                refreshedHealth = await api.getSystemHealth();
                setHealth(refreshedHealth);
            } catch (healthError) {
                console.error('Failed to refresh health after initialization', healthError);
            }

            const aiReady = Boolean(refreshedHealth?.ml_initialized);
            if (response?.initialized && aiReady) {
                setSuccessMessage('Models initialized successfully!');
            } else {
                const initDetails = Array.isArray(response?.messages) ? response.messages.join(' | ') : '';
                setError(
                    initDetails
                        ? `Initialization completed but AI Engine is still not ready: ${initDetails}`
                        : 'Initialization completed but AI Engine is still not ready.'
                );
            }
            try {
                const latestModels = await api.getAvailableModels();
                if (latestModels.length > 0) {
                    setModels(latestModels);
                    setFallbackNotice(null);
                }
            } catch (latestModelError) {
                console.warn('Failed to refresh model catalog after initialization', latestModelError);
                setModels((prev) => (prev.length > 0 ? prev : FALLBACK_MODELS));
                setFallbackNotice('Initialization started. Live model status will appear once ML service responds.');
            }
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            setError(`Initialization failed: ${message}`);
        } finally {
            setInitializing(false);
            setLoading(false);
        }
    };

    const handleDownload = async (model: ModelInfo) => {
        if (model.download_supported === false) {
            setSuccessMessage('No download required for this model. It is trained locally.');
            return;
        }

        try {
            setModels((prev) =>
                prev.map((m) => (m.id === model.id ? { ...m, status: 'downloading', download_progress_pct: 0 } : m))
            );
            const response = await api.downloadModel(model.id);
            if (response?.status === 'error') {
                setError(response?.message || `Failed to start download for ${model.name}`);
            } else if (response?.status === 'info' && typeof response?.message === 'string') {
                setSuccessMessage(response.message);
            }
            setTimeout(() => {
                api.getAvailableModels()
                    .then((latestModels) => {
                        if (latestModels.length > 0) {
                            setModels(latestModels);
                            setFallbackNotice(null);
                        }
                    })
                    .catch((refreshError) => {
                        console.warn('Failed to refresh model catalog after download trigger', refreshError);
                        setModels((prev) => (prev.length > 0 ? prev : FALLBACK_MODELS));
                    });
            }, 1000);
        } catch (e) {
            console.error(e);
            setError(`Failed to start download for ${model.name}`);
            api.getAvailableModels()
                .then((latestModels) => {
                    if (latestModels.length > 0) {
                        setModels(latestModels);
                        setFallbackNotice(null);
                    }
                })
                .catch((refreshError) => {
                    console.warn('Failed to refresh model catalog after download error', refreshError);
                    setModels((prev) => (prev.length > 0 ? prev : FALLBACK_MODELS));
                });
        }
    };

    const handleCancelDownload = async (id: string) => {
        try {
            await api.cancelDownload(id);
            setModels((prev) => prev.map((m) => (m.id === id ? { ...m, status: 'available' } : m)));
            setTimeout(() => {
                api.getAvailableModels()
                    .then((latestModels) => {
                        if (latestModels.length > 0) {
                            setModels(latestModels);
                            setFallbackNotice(null);
                        }
                    })
                    .catch((refreshError) => {
                        console.warn('Failed to refresh model catalog after cancel', refreshError);
                        setModels((prev) => (prev.length > 0 ? prev : FALLBACK_MODELS));
                    });
            }, 1000);
        } catch (e) {
            console.error('Failed to cancel download', e);
        }
    };

    const formatElapsed = (seconds?: number | null) => {
        if (!seconds || seconds <= 0) return '';
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
    };

    const renderModelGroup = (layer: string, title: string) => {
        const layerModels = models.filter((m) => m.layer === layer);
        const selected =
            layer === 'forecaster'
                ? selectedForecaster
                : layer === 'classifier'
                    ? selectedClassifier
                    : selectedExplainer;
        const setSelected =
            layer === 'forecaster'
                ? setSelectedForecaster
                : layer === 'classifier'
                    ? setSelectedClassifier
                    : setSelectedExplainer;
        const runtimeLayerStatus: RuntimeLayer | undefined =
            layer === 'forecaster'
                ? health?.ml_ensemble?.forecaster
                : layer === 'classifier'
                    ? health?.ml_ensemble?.classifier
                    : health?.ml_ensemble?.explainer;

        if (layerModels.length === 0 && isRefreshing) {
            return (
                <Box mb={3}>
                    <Typography variant="subtitle2" fontWeight={700} gutterBottom>{title}</Typography>
                    <Box display="flex" flexDirection="column" gap={1.5}>
                        {[0, 1].map((idx) => (
                            <Paper
                                key={`${layer}-skeleton-${idx}`}
                                variant="outlined"
                                sx={{
                                    p: 1.5,
                                    borderRadius: 2,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between'
                                }}
                            >
                                <Box sx={{ flex: 1 }}>
                                    <Skeleton variant="text" width="55%" height={20} />
                                    <Skeleton variant="text" width="75%" height={16} />
                                </Box>
                                <Skeleton variant="rounded" width={80} height={28} />
                            </Paper>
                        ))}
                    </Box>
                </Box>
            );
        }

        return (
            <Box mb={3}>
                <Typography variant="subtitle2" fontWeight={700} gutterBottom>{title}</Typography>
                <RadioGroup value={selected} onChange={(e) => setSelected(e.target.value)}>
                    <Box display="flex" flexDirection="column" gap={1.5}>
                        {layerModels.map((model) => (
                            <Paper
                                key={model.id}
                                variant="outlined"
                                sx={{
                                    p: 1.5,
                                    borderRadius: 2,
                                    borderColor: selected === model.id ? 'primary.main' : 'divider',
                                    bgcolor: selected === model.id ? 'primary.50' : 'background.paper',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between'
                                }}
                            >
                                <FormControlLabel
                                    value={model.id}
                                    control={<Radio size="small" />}
                                    label={
                                        <Box>
                                            <Typography variant="body2" fontWeight={600}>{model.name}</Typography>
                                            <Typography variant="caption" color="text.secondary">{model.size_gb} GB • {model.description}</Typography>
                                            {model.status === 'downloading' && (
                                                <Typography variant="caption" color="warning.main" sx={{ display: 'block', mt: 0.3 }}>
                                                    {model.download_progress_pct != null
                                                        ? `Downloading ${model.download_progress_pct.toFixed(1)}%`
                                                        : 'Downloading...'} {formatElapsed(model.download_elapsed_seconds)}
                                                </Typography>
                                            )}
                                            {model.status !== 'downloading' && model.status_message && (
                                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.3 }}>
                                                    {model.status_message}
                                                </Typography>
                                            )}
                                            {runtimeLayerStatus?.model === model.id && runtimeLayerStatus?.error && (
                                                <Typography variant="caption" color="error.main" sx={{ display: 'block', mt: 0.3 }}>
                                                    {runtimeLayerStatus.error}
                                                </Typography>
                                            )}
                                            {runtimeLayerStatus?.model === model.id && runtimeLayerStatus?.device && (
                                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.3 }}>
                                                    Runtime device: {String(runtimeLayerStatus.device).toUpperCase()}
                                                </Typography>
                                            )}
                                        </Box>
                                    }
                                />
                                <Box display="flex" alignItems="center" gap={1}>
                                    {runtimeLayerStatus?.model === model.id && (
                                        <Chip
                                            label={runtimeLayerStatus?.ready ? 'Active: Ready' : 'Active: Not Ready'}
                                            size="small"
                                            color={runtimeLayerStatus?.ready ? 'success' : 'warning'}
                                            variant="filled"
                                        />
                                    )}

                                    {model.status === 'installed' ? (
                                        <Chip label="Installed" size="small" color="success" variant="outlined" icon={<CheckCircle size={12} />} />
                                    ) : model.status === 'local' ? (
                                        <Chip label="Local (No Download)" size="small" color="info" variant="outlined" />
                                    ) : model.status === 'downloading' ? (
                                        <Box display="flex" alignItems="center" gap={1}>
                                            <CircularProgress
                                                size={22}
                                                variant={model.download_progress_pct != null ? 'determinate' : 'indeterminate'}
                                                value={model.download_progress_pct ?? undefined}
                                            />
                                            <Button
                                                size="small"
                                                color="error"
                                                onClick={() => handleCancelDownload(model.id)}
                                                sx={{ minWidth: 0, p: 0.5 }}
                                            >
                                                <X size={16} />
                                            </Button>
                                        </Box>
                                    ) : model.status === 'failed' ? (
                                        <Button
                                            size="small"
                                            color="error"
                                            startIcon={<Download size={14} />}
                                            onClick={() => handleDownload(model)}
                                        >
                                            Retry
                                        </Button>
                                    ) : (
                                        <Button
                                            size="small"
                                            startIcon={<Download size={14} />}
                                            onClick={() => handleDownload(model)}
                                            disabled={model.status === 'downloading'}
                                        >
                                            Get
                                        </Button>
                                    )}
                                </Box>
                            </Paper>
                        ))}
                    </Box>
                </RadioGroup>
            </Box>
        );
    };

    const runtimeLayers = [
        { key: 'forecaster', label: 'Time Series Forecaster', data: health?.ml_ensemble?.forecaster },
        { key: 'classifier', label: 'Signal Classifier', data: health?.ml_ensemble?.classifier },
        { key: 'explainer', label: 'LLM Explainer', data: health?.ml_ensemble?.explainer }
    ];

    return (
        <Box p={3} pb={10}>
            {isRefreshing && (
                <Alert severity="info" icon={<CircularProgress size={18} />} sx={{ mb: 2 }}>
                    Loading models...
                </Alert>
            )}
            {fallbackNotice && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                    {fallbackNotice}
                </Alert>
            )}
            {initializing && (
                <Alert severity="info" icon={<CircularProgress size={20} />} sx={{ mb: 2 }}>
                    Initializing selected models... This may take a moment.
                </Alert>
            )}

            {health?.ml_initialized && !initializing && (
                <Alert severity="success" sx={{ mb: 2 }}>
                    AI Engine is running.
                </Alert>
            )}

            <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 2 }}>
                <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                    Runtime Readiness
                </Typography>
                <Box display="flex" flexDirection="column" gap={1}>
                    {runtimeLayers.map((layer) => (
                        <Box key={layer.key} display="flex" justifyContent="space-between" alignItems="center">
                            <Box>
                                <Typography variant="body2" fontWeight={600}>{layer.label}</Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {layer.data?.model
                                        ? `Model: ${layer.data.model}${layer.data?.device ? ` • Device: ${String(layer.data.device).toUpperCase()}` : ''}`
                                        : 'Model: Rule-based / none'}
                                </Typography>
                            </Box>
                            <Chip
                                size="small"
                                color={layer.data?.ready ? 'success' : 'warning'}
                                label={layer.data?.ready ? 'Ready' : 'Not Ready'}
                            />
                        </Box>
                    ))}
                </Box>
            </Paper>

            {initMessages.length > 0 && (
                <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 2 }}>
                    <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                        Last Initialization Output
                    </Typography>
                    <Box display="flex" flexDirection="column" gap={0.5}>
                        {initMessages.map((msg, idx) => (
                            <Typography key={`${msg}-${idx}`} variant="caption" color="text.secondary">
                                {msg}
                            </Typography>
                        ))}
                    </Box>
                </Paper>
            )}

            {renderModelGroup('forecaster', 'Time Series Forecaster')}
            {renderModelGroup('classifier', 'Signal Classifier')}
            {renderModelGroup('explainer', 'LLM Explainer')}

            <Box sx={{
                position: 'absolute',
                bottom: 0, left: 0, right: 0,
                p: 2,
                bgcolor: 'background.paper',
                borderTop: '1px solid',
                borderColor: 'divider',
                boxShadow: '0 -4px 20px rgba(0,0,0,0.05)'
            }}>
                <Button
                    variant="contained"
                    fullWidth
                    size="large"
                    startIcon={initializing ? <CircularProgress size={20} color="inherit" /> : <Play size={20} />}
                    onClick={handleInitialize}
                    disabled={initializing}
                    sx={{ borderRadius: 2, textTransform: 'none', py: 1.5 }}
                >
                    {initializing ? 'Initializing...' : health?.ml_initialized ? 'Re-Initialize Models' : 'Initialize for Analysis'}
                </Button>
            </Box>
        </Box>
    );
};
