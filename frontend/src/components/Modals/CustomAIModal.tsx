import React, { useState } from 'react';
import {
    Dialog, DialogTitle, DialogContent, DialogActions,
    Stepper, Step, StepLabel, Button, Typography, Box,
    LinearProgress, TextField, Alert, IconButton, Paper
} from '@mui/material';
import { Upload, Check, AlertCircle, X, Database, Cpu, Play } from 'lucide-react';
import { api } from '../../api/client';

interface CustomAIModalProps {
    open: boolean;
    onClose: () => void;
    onStatusChange?: (status: any) => void;
}

const steps = ['Upload Model', 'Training Data', 'Parameters & Train'];

export const CustomAIModal: React.FC<CustomAIModalProps> = ({ open, onClose, onStatusChange }) => {
    const [activeStep, setActiveStep] = useState(0);
    const [modelFile, setModelFile] = useState<File | null>(null);
    const [dataFile, setDataFile] = useState<File | null>(null);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    // Training Params
    const [epochs, setEpochs] = useState(10);
    const [learningRate, setLearningRate] = useState(0.001);
    const [batchSize, setBatchSize] = useState(32);

    const handleNext = () => {
        if (activeStep === 0 && !modelFile) {
            setError("Please upload a model file first.");
            return;
        }
        if (activeStep === 1 && !dataFile) {
            setError("Please upload training data first.");
            return;
        }
        setError(null);
        setActiveStep((prev) => prev + 1);
    };

    const handleBack = () => {
        setActiveStep((prev) => prev - 1);
        setError(null);
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>, type: 'model' | 'data') => {
        const file = event.target.files?.[0];
        if (!file) return;

        setLoading(true);
        setError(null);
        setSuccess(null);

        try {
            if (type === 'model') {
                await api.uploadCustomModel(file);
                setModelFile(file);
                setSuccess(`Model ${file.name} uploaded successfully.`);
            } else {
                await api.uploadCustomData(file);
                setDataFile(file);
                setSuccess(`Data ${file.name} uploaded successfully.`);
            }
        } catch (err) {
            setError(`Failed to upload ${type}: ${String(err)}`);
        } finally {
            setLoading(false);
        }
    };

    const handleStartTraining = async () => {
        setLoading(true);
        setError(null);
        try {
            const config = { epochs, learningRate, batchSize };
            await api.trainCustomModel(config);
            setSuccess("Training started! You can close this modal.");
            if (onStatusChange) onStatusChange({ status: 'training' });
            setTimeout(() => {
                onClose();
                // Reset state after close
                setActiveStep(0);
                setModelFile(null);
                setDataFile(null);
                setSuccess(null);
            }, 1000);
        } catch (err) {
            setError(`Failed to start training: ${String(err)}`);
        } finally {
            setLoading(false);
        }
    };

    const renderStepContent = (step: number) => {
        switch (step) {
            case 0:
                return (
                    <Box sx={{ mt: 2 }}>
                        <Typography variant="body2" color="text.secondary" gutterBottom>
                            Upload your pre-configured model definition (e.g., .h5, .pt, or .json).
                        </Typography>

                        <Paper
                            variant="outlined"
                            sx={{
                                p: 3,
                                borderStyle: 'dashed',
                                textAlign: 'center',
                                bgcolor: 'rgba(99,102,241,0.04)',
                                borderColor: 'rgba(99,102,241,0.3)',
                                cursor: 'pointer',
                                '&:hover': { bgcolor: 'rgba(99,102,241,0.08)' }
                            }}
                            onClick={() => document.getElementById('model-upload')?.click()}
                        >
                            <input
                                id="model-upload"
                                type="file"
                                hidden
                                accept=".h5,.pt,.pkl,.bin,.json"
                                onChange={(e) => handleFileChange(e, 'model')}
                            />
                            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                                <Upload size={32} color="#6366F1" />
                                <Typography variant="subtitle2" color="primary">
                                    {modelFile ? modelFile.name : "Click to Upload Model File"}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                    Supported: .h5, .pt, .pkl (Max 500MB)
                                </Typography>
                            </Box>
                        </Paper>

                        {success && activeStep === 0 && (
                            <Alert severity="success" icon={<Check size={16} />} sx={{ mt: 2 }}>
                                {success}
                            </Alert>
                        )}
                        {modelFile && !success && (
                            <Alert severity="success" icon={<Check size={16} />} sx={{ mt: 2 }}>
                                Model ready for configuration
                            </Alert>
                        )}
                    </Box>
                );
            case 1:
                return (
                    <Box sx={{ mt: 2 }}>
                        <Typography variant="body2" color="text.secondary" gutterBottom>
                            Upload historical data (CSV) for training/fine-tuning.
                        </Typography>

                        <Paper
                            variant="outlined"
                            sx={{
                                p: 3,
                                borderStyle: 'dashed',
                                textAlign: 'center',
                                bgcolor: 'rgba(16,185,129,0.04)',
                                borderColor: 'rgba(16,185,129,0.3)',
                                cursor: 'pointer',
                                '&:hover': { bgcolor: 'rgba(16,185,129,0.08)' }
                            }}
                            onClick={() => document.getElementById('data-upload')?.click()}
                        >
                            <input
                                id="data-upload"
                                type="file"
                                hidden
                                accept=".csv"
                                onChange={(e) => handleFileChange(e, 'data')}
                            />
                            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                                <Database size={32} color="#10B981" />
                                <Typography variant="subtitle2" sx={{ color: '#059669' }}>
                                    {dataFile ? dataFile.name : "Click to Upload CSV Data"}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                    Required Columns: Date, Open, High, Low, Close
                                </Typography>
                            </Box>
                        </Paper>

                        {success && activeStep === 1 && (
                            <Alert severity="success" icon={<Check size={16} />} sx={{ mt: 2 }}>
                                {success}
                            </Alert>
                        )}
                        {dataFile && !success && (
                            <Alert severity="success" icon={<Check size={16} />} sx={{ mt: 2 }}>
                                Data validated and ready
                            </Alert>
                        )}
                    </Box>
                );
            case 2:
                return (
                    <Box sx={{ mt: 2 }}>
                        <Typography variant="body2" color="text.secondary" gutterBottom>
                            Configure training hyperparameters.
                        </Typography>

                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 2 }}>
                            <TextField
                                label="Epochs"
                                type="number"
                                size="small"
                                value={epochs}
                                onChange={(e) => setEpochs(Number(e.target.value))}
                                InputProps={{ inputProps: { min: 1, max: 100 } }}
                            />
                            <TextField
                                label="Learning Rate"
                                type="number"
                                size="small"
                                value={learningRate}
                                onChange={(e) => setLearningRate(Number(e.target.value))}
                                InputProps={{ inputProps: { step: 0.001 } }}
                            />
                            <TextField
                                label="Batch Size"
                                type="number"
                                size="small"
                                value={batchSize}
                                onChange={(e) => setBatchSize(Number(e.target.value))}
                            />
                        </Box>

                        <Alert severity="info" icon={<Cpu size={16} />} sx={{ mt: 2 }}>
                            Training will run in the background. You can continue using the dashboard.
                        </Alert>
                    </Box>
                );
            default:
                return null;
        }
    };

    return (
        <Dialog open={open} onClose={!loading ? onClose : undefined} maxWidth="sm" fullWidth>
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="h6" fontWeight={600}>Custom AI Configuration</Typography>
                {!loading && (
                    <IconButton size="small" onClick={onClose}>
                        <X size={20} />
                    </IconButton>
                )}
            </DialogTitle>

            <DialogContent dividers>
                <Stepper activeStep={activeStep} alternativeLabel>
                    {steps.map((label) => (
                        <Step key={label}>
                            <StepLabel>{label}</StepLabel>
                        </Step>
                    ))}
                </Stepper>

                {error && (
                    <Alert severity="error" icon={<AlertCircle size={16} />} sx={{ mt: 2, mb: 2 }}>
                        {error}
                    </Alert>
                )}

                {loading && !error && (
                    <Box sx={{ width: '100%', mt: 2 }}>
                        <LinearProgress />
                        <Typography variant="caption" align="center" display="block" sx={{ mt: 1 }}>
                            {activeStep === 2 ? "Initializing Training..." : "Uploading..."}
                        </Typography>
                    </Box>
                )}

                {!loading && renderStepContent(activeStep)}
            </DialogContent>

            <DialogActions sx={{ p: 2 }}>
                <Button
                    onClick={activeStep === 0 ? onClose : handleBack}
                    disabled={loading}
                    color="inherit"
                >
                    {activeStep === 0 ? 'Cancel' : 'Back'}
                </Button>

                {activeStep === steps.length - 1 ? (
                    <Button
                        onClick={handleStartTraining}
                        variant="contained"
                        color="secondary"
                        disabled={loading}
                        startIcon={<Play size={16} />}
                    >
                        Start Training
                    </Button>
                ) : (
                    <Button
                        onClick={handleNext}
                        variant="contained"
                        disabled={loading || (activeStep === 0 && !modelFile) || (activeStep === 1 && !dataFile)}
                    >
                        Next
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    );
};
