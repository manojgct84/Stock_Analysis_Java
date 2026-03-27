import { useState, useEffect } from 'react';
import {
    Box, Typography, Paper, Button, Stepper, Step, StepLabel,
    FormControl, InputLabel, Select, MenuItem, TextField,
    LinearProgress, Chip
} from '@mui/material';
import {
    Upload, Play, CheckCircle, ArrowRight, ArrowLeft,
    Cpu, Save, X
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { api } from '../../../api/client';
import { useAppStore } from '../../../store/useAppStore';

const STEPS = ['Setup & Data', 'Training', 'Verification'];
type ModelLayer = 'forecaster' | 'classifier' | 'explainer';

const LAYER_LABELS: Record<ModelLayer, string> = {
    forecaster: 'Time Series Forecaster',
    classifier: 'Signal Classifier',
    explainer: 'LLM Explainer'
};

export const AIStudioWizard = ({ onCancel }: { onCancel: () => void }) => {
    const { setHealth, setSuccessMessage, setError } = useAppStore();
    const [activeStep, setActiveStep] = useState(0);

    // Step 1: Setup State
    const [modelSource, setModelSource] = useState<'pre-defined' | 'custom'>('pre-defined');
    const [selectedLayer, setSelectedLayer] = useState<ModelLayer>('forecaster');
    const [selectedModel, setSelectedModel] = useState('chronos-t5-small');
    const [availableModels, setAvailableModels] = useState<any[]>([]);
    const [modelFile, setModelFile] = useState<File | null>(null);
    const [trainingFile, setTrainingFile] = useState<File | null>(null);
    const [epochs, setEpochs] = useState(20);

    // Step 2: Training State
    const [trainingStatus, setTrainingStatus] = useState<'idle' | 'training' | 'completed' | 'failed'>('idle');
    const [progress, setProgress] = useState(0);
    const [statusMessage, setStatusMessage] = useState('');
    const [history, setHistory] = useState<any[]>([]);

    // Fetch models on mount
    useEffect(() => {
        api.getAvailableModels()
            .then((models) => {
                setAvailableModels(models);
                const defaultLayerModels = models.filter((m: any) => m.layer === 'forecaster');
                if (defaultLayerModels.length > 0) {
                    setSelectedModel(defaultLayerModels[0].id);
                } else if (models.length > 0) {
                    setSelectedModel(models[0].id);
                }
            })
            .catch(console.error);
    }, []);

    useEffect(() => {
        if (modelSource !== 'pre-defined') return;
        const layerModels = availableModels.filter((m) => m.layer === selectedLayer);
        if (layerModels.length === 0) {
            setSelectedModel('');
            return;
        }
        const stillValid = layerModels.some((m) => m.id === selectedModel);
        if (!stillValid) {
            setSelectedModel(layerModels[0].id);
        }
    }, [availableModels, selectedLayer, modelSource, selectedModel]);

    // Polling for training status
    useEffect(() => {
        let interval: ReturnType<typeof setInterval> | undefined;
        if (activeStep === 1 && trainingStatus === 'training') {
            interval = setInterval(async () => {
                try {
                    const res = await api.getCustomModelStatus();
                    if (res) {
                        setTrainingStatus(res.status === 'ready' ? 'completed' : res.status);
                        setProgress(res.progress);
                        setStatusMessage(res.message);
                        if (res.history) setHistory(res.history);

                        if (res.status === 'ready') {
                            setTrainingStatus('completed');
                        }
                    }
                } catch (e) {
                    console.error(e);
                }
            }, 1000);
        }
        return () => {
            if (interval) {
                clearInterval(interval);
            }
        };
    }, [activeStep, trainingStatus]);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setTrainingFile(e.target.files[0]);
        }
    };

    const handleStartTraining = async () => {
        if (modelSource === 'custom' && modelFile) {
            try {
                await api.uploadCustomModel(modelFile);
            } catch (e) {
                console.error("Model upload failed", e);
                setError("Custom model upload failed");
                return;
            }
        }

        if (trainingFile) {
            try {
                await api.uploadCustomData(trainingFile);
            } catch (e) {
                console.error("Data upload failed", e);
                setError("Training data upload failed");
                return;
            }
        }

        try {
            setTrainingStatus('training');
            await api.trainCustomModel({
                epochs,
                base_model_id: modelSource === 'pre-defined' ? selectedModel : undefined,
                base_model_layer: modelSource === 'pre-defined' ? selectedLayer : undefined
            });
        } catch (e) {
            console.error("Training start failed", e);
            setTrainingStatus('failed');
        }
    };

    const handleInitialize = async () => {
        setSuccessMessage(null);
        setError(null);
        try {
            const initPayload: Record<string, any> = {
                use_custom: modelSource === 'custom'
            };
            if (modelSource === 'pre-defined') {
                initPayload[selectedLayer] = selectedModel;
            } else {
                // Custom training pipeline currently produces classifier artifacts.
                initPayload.classifier = 'custom';
            }

            const res = await api.initMlModels(initPayload);

            let refreshedHealth: any = null;
            try {
                refreshedHealth = await api.getSystemHealth();
                setHealth(refreshedHealth);
            } catch (healthError) {
                console.error("Failed to refresh health after wizard initialization", healthError);
            }

            if (res.initialized && refreshedHealth?.ml_initialized) {
                setSuccessMessage("Model initialized and ready for analysis!");
                onCancel(); // Close wizard/Return to overview
            } else {
                const details = Array.isArray(res?.messages) ? res.messages.join(" | ") : "";
                setError(
                    details
                        ? `Initialization completed but AI Engine is still not ready: ${details}`
                        : "Initialization completed but AI Engine is still not ready."
                );
            }
        } catch (e) {
            setError("Initialization failed");
        }
    };

    // Render Step Content
    const renderStepContent = (step: number) => {
        switch (step) {
            case 0: // Setup
                return (
                    <Box display="flex" flexDirection="column" gap={3} mt={2}>
                        <FormControl fullWidth>
                            <InputLabel>Model Source</InputLabel>
                            <Select
                                value={modelSource}
                                label="Model Source"
                                onChange={(e) => setModelSource(e.target.value as any)}
                            >
                                <MenuItem value="pre-defined">Fine-tune Pre-defined Model</MenuItem>
                                <MenuItem value="custom">Train New Custom Model</MenuItem>
                            </Select>
                        </FormControl>

                        {modelSource === 'pre-defined' ? (
                            <Box display="flex" flexDirection="column" gap={2}>
                                <FormControl fullWidth>
                                    <InputLabel>Model Category</InputLabel>
                                    <Select
                                        value={selectedLayer}
                                        label="Model Category"
                                        onChange={(e) => setSelectedLayer(e.target.value as ModelLayer)}
                                    >
                                        {(['forecaster', 'classifier', 'explainer'] as ModelLayer[]).map((layer) => (
                                            <MenuItem key={layer} value={layer}>
                                                {LAYER_LABELS[layer]}
                                            </MenuItem>
                                        ))}
                                    </Select>
                                </FormControl>
                                <FormControl fullWidth>
                                    <InputLabel>Select Base Model</InputLabel>
                                    <Select
                                        value={selectedModel}
                                        label="Select Base Model"
                                        onChange={(e) => setSelectedModel(e.target.value)}
                                    >
                                        {availableModels
                                            .filter((m) => m.layer === selectedLayer)
                                            .map((m) => (
                                                <MenuItem key={m.id} value={m.id}>
                                                    {m.name} ({m.status})
                                                </MenuItem>
                                            ))}
                                    </Select>
                                </FormControl>
                            </Box>
                        ) : (
                            <Box>
                                <Typography variant="subtitle2" gutterBottom>Custom Model File (.h5, .pt, .json)</Typography>
                                <Button
                                    variant="outlined"
                                    component="label"
                                    fullWidth
                                    startIcon={<Upload size={18} />}
                                    sx={{ height: 56, borderStyle: 'dashed', mb: 1 }}
                                >
                                    {modelFile ? modelFile.name : "Upload Model File"}
                                    <input type="file" hidden onChange={(e) => e.target.files && setModelFile(e.target.files[0])} />
                                </Button>
                                {modelFile && (
                                    <Typography variant="caption" color="success.main">
                                        Model loaded: {modelFile.name}
                                    </Typography>
                                )}
                            </Box>
                        )}

                        <Box>
                            <Typography variant="subtitle2" gutterBottom>Training Data (CSV/JSON)</Typography>
                            <Button
                                variant="outlined"
                                component="label"
                                fullWidth
                                startIcon={<Upload size={18} />}
                                sx={{ height: 56, borderStyle: 'dashed' }}
                            >
                                {trainingFile ? trainingFile.name : "Upload Dataset"}
                                <input type="file" hidden accept=".csv,.json" onChange={handleFileChange} />
                            </Button>
                            {trainingFile && (
                                <Typography variant="caption" color="success.main" sx={{ mt: 1, display: 'block' }}>
                                    File loaded: {trainingFile.name} ({(trainingFile.size / 1024).toFixed(1)} KB)
                                </Typography>
                            )}
                        </Box>

                        <TextField
                            label="Training Epochs"
                            type="number"
                            value={epochs}
                            onChange={(e) => setEpochs(parseInt(e.target.value))}
                            fullWidth
                        />
                    </Box>
                );

            case 1: // Training
                return (
                    <Box mt={2}>
                        <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
                            <Typography variant="h6">Training In Progress</Typography>
                            <Chip
                                label={trainingStatus.toUpperCase()}
                                color={trainingStatus === 'completed' ? 'success' : trainingStatus === 'training' ? 'warning' : 'default'}
                                size="small"
                            />
                        </Box>

                        {trainingStatus === 'training' && (
                            <Box mb={3}>
                                <LinearProgress variant="determinate" value={progress} sx={{ height: 8, borderRadius: 1, mb: 1 }} />
                                <Typography variant="caption" color="text.secondary">{statusMessage}</Typography>
                            </Box>
                        )}

                        <Paper variant="outlined" sx={{ p: 2, height: 420, bgcolor: 'background.paper' }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={history} margin={{ top: 5, right: 30, left: 20, bottom: 25 }}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="epoch" label={{ value: 'Epoch', position: 'insideBottom', offset: -15 }} />
                                    <YAxis />
                                    <Tooltip />
                                    <Legend
                                        wrapperStyle={{ paddingTop: 20 }}
                                        formatter={(value) => <span style={{ marginRight: 20 }}>{value.charAt(0).toUpperCase() + value.slice(1)}</span>}
                                    />
                                    <Line type="monotone" dataKey="loss" stroke="#8884d8" dot={false} strokeWidth={2} />
                                    <Line type="monotone" dataKey="accuracy" stroke="#82ca9d" dot={false} strokeWidth={2} />
                                </LineChart>
                            </ResponsiveContainer>
                        </Paper>

                        {trainingStatus === 'idle' && (
                            <Box display="flex" justifyContent="center" mt={3}>
                                <Button
                                    variant="contained"
                                    size="large"
                                    startIcon={<Play size={20} />}
                                    onClick={handleStartTraining}
                                >
                                    Start Process
                                </Button>
                            </Box>
                        )}
                    </Box>
                );

            case 2: // Verification
                const finalMetrics = history.length > 0 ? history[history.length - 1] : { loss: 0, accuracy: 0 };
                return (
                    <Box mt={2} textAlign="center">
                        <CheckCircle size={48} color="#10B981" style={{ margin: '0 auto', marginBottom: 16 }} />
                        <Typography variant="h5" gutterBottom>Training Complete!</Typography>
                        <Typography color="text.secondary" paragraph>
                            Your model has been successfully trained/fine-tuned and is ready for use.
                        </Typography>

                        <Box display="flex" justifyContent="center" gap={4} my={4}>
                            <Paper variant="outlined" sx={{ p: 2, minWidth: 120 }}>
                                <Typography variant="caption" color="text.secondary">Final Loss</Typography>
                                <Typography variant="h4" fontWeight={700}>{finalMetrics.loss}</Typography>
                            </Paper>
                            <Paper variant="outlined" sx={{ p: 2, minWidth: 120 }}>
                                <Typography variant="caption" color="text.secondary">Final Accuracy</Typography>
                                <Typography variant="h4" color="success.main" fontWeight={700}>
                                    {(finalMetrics.accuracy * 100).toFixed(1)}%
                                </Typography>
                            </Paper>
                        </Box>
                    </Box>
                );
            default:
                return null;
        }
    };

    return (
        <Paper
            elevation={0}
            sx={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                bgcolor: 'background.default',
                borderRadius: 0
            }}
        >
            <Box p={3} borderBottom="1px solid" borderColor="divider" bgcolor="background.paper">
                <Box display="flex" alignItems="center" mb={3}>
                    <Box display="flex" alignItems="center" gap={1.5}>
                        <Cpu size={24} color="#7C3AED" />
                        <Typography variant="h6" fontWeight={700}>Model Training Wizard</Typography>
                    </Box>
                    <Box sx={{ flexGrow: 1 }} />
                    <Button onClick={onCancel} color="inherit" startIcon={<X size={18} />}>Cancel</Button>
                </Box>

                <Stepper activeStep={activeStep} alternativeLabel>
                    {STEPS.map((label) => (
                        <Step key={label}>
                            <StepLabel>{label}</StepLabel>
                        </Step>
                    ))}
                </Stepper>
            </Box>

            <Box flex={1} overflow="auto" p={3}>
                {renderStepContent(activeStep)}
            </Box>

            <Box
                p={3}
                bgcolor="background.paper"
                borderTop="1px solid"
                borderColor="divider"
                display="flex"
                justifyContent="space-between"
            >
                <Button
                    disabled={activeStep === 0 || trainingStatus === 'training'}
                    onClick={() => setActiveStep(prev => prev - 1)}
                    startIcon={<ArrowLeft size={16} />}
                >
                    Back
                </Button>

                {activeStep < STEPS.length - 1 ? (
                    <Button
                        variant="contained"
                        onClick={() => setActiveStep(prev => prev + 1)}
                        endIcon={<ArrowRight size={16} />}
                        disabled={
                            (activeStep === 0 && (
                                !trainingFile ||
                                (modelSource === 'custom' && !modelFile) ||
                                (modelSource === 'pre-defined' && !selectedModel)
                            )) ||
                            (activeStep === 1 && trainingStatus !== 'completed')
                        }
                    >
                        Next
                    </Button>
                ) : (
                    <Button
                        variant="contained"
                        color="success"
                        onClick={handleInitialize}
                        startIcon={<Save size={16} />}
                    >
                        Initialize Model
                    </Button>
                )}
            </Box>
        </Paper>
    );
};
