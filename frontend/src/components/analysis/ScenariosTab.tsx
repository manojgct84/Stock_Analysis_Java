import React, { useState } from 'react';
import { Box, Typography, Button, FormControl, InputLabel, Select, MenuItem, Grid, Paper, Alert, Chip, Divider, CircularProgress, List, ListItem, ListItemIcon, ListItemText } from '@mui/material';
import type { AnalysisResult } from '../../types';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import TrendingFlatIcon from '@mui/icons-material/TrendingFlat';

interface ScenariosTabProps {
    analysis: AnalysisResult;
}

// Mock Scenarios Logic (Ported from python concepts)
const SCENARIOS = [
    { key: 'revenue_stagnation', name: 'Revenue Stagnation', description: 'Growth drops to 0% (growth dependency risk)' },
    { key: 'margin_compression', name: 'Margin Compression', description: '-500 bps OPM (cost pressure risk)' },
    { key: 'rising_rates', name: 'Rising Interest Rates', description: '+200 bps, PE compression (valuation risk)' },
    { key: 'demand_slowdown', name: 'Demand Slowdown', description: 'Negative volume growth (cycle risk)' },
    { key: 'cost_inflation', name: 'Cost Inflation', description: 'Raw material spike with partial pass-through' },
    { key: 'currency_depreciation', name: 'Currency Depreciation', description: 'INR down 15% (import cost risk)' }
];

const SCENARIO_IMPACTS: Record<string, { returnDelta: number; targetMultiplier: number; resilience: string; findings: string[] }> = {
    revenue_stagnation: {
        returnDelta: -8,
        targetMultiplier: 0.70,
        resilience: 'Fragile',
        findings: [
            'High dependency on top-line expansion; valuation de-rates when growth stalls.',
            'Earnings compounding weakens materially without sustained demand momentum.'
        ]
    },
    margin_compression: {
        returnDelta: -5,
        targetMultiplier: 0.85,
        resilience: 'Moderate',
        findings: [
            'Operating leverage turns adverse under margin pressure.',
            'Profitability sensitivity remains elevated until costs normalize or pricing improves.'
        ]
    },
    rising_rates: {
        returnDelta: -3,
        targetMultiplier: 0.90,
        resilience: 'Resilient',
        findings: [
            'Valuation compression risk is manageable versus peers.',
            'Cash-flow profile can absorb moderate cost-of-capital shocks.'
        ]
    },
    demand_slowdown: {
        returnDelta: -6,
        targetMultiplier: 0.80,
        resilience: 'Moderate',
        findings: [
            'Volume deceleration reduces operating momentum and near-term earnings growth.',
            'Recovery depends on demand-cycle normalization and pricing discipline.'
        ]
    },
    cost_inflation: {
        returnDelta: -5.5,
        targetMultiplier: 0.82,
        resilience: 'Moderate',
        findings: [
            'Input-cost shocks impact margins when pass-through is delayed.',
            'Near-term profitability remains vulnerable until cost pressure eases.'
        ]
    },
    currency_depreciation: {
        returnDelta: -4.5,
        targetMultiplier: 0.84,
        resilience: 'Moderate',
        findings: [
            'Imported input exposure raises earnings volatility under INR weakness.',
            'FX sensitivity can be partially offset by export mix or hedging discipline.'
        ]
    }
};

const ScenariosTab: React.FC<ScenariosTabProps> = ({ analysis }) => {
    const [selectedScenario, setSelectedScenario] = useState<string>(SCENARIOS[0].key);
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<any | null>(null);

    const handleRunScenario = () => {
        setLoading(true);
        setResult(null);
        setTimeout(() => {
            // Simulator Logic
            const baseReturn = 15.0; // Mock base expected return
            const currentPrice = analysis.stock_info?.current_price || 1000;
            const baseTarget = currentPrice * 1.5;

            const impact = SCENARIO_IMPACTS[selectedScenario] ?? {
                returnDelta: -4,
                targetMultiplier: 0.80,
                resilience: 'Moderate',
                findings: ['Scenario executed successfully. Review stress outputs for downside sensitivity.']
            };

            const stressedReturn = baseReturn + impact.returnDelta;
            const stressedTarget = baseTarget * impact.targetMultiplier;
            const resilience = impact.resilience;
            const findings = impact.findings.length > 0
                ? impact.findings
                : ['No findings were generated. Please re-run scenario.'];

            setResult({
                scenarioName: SCENARIOS.find(s => s.key === selectedScenario)?.name,
                baseCase: { expectedReturn: baseReturn, targetPrice: baseTarget },
                stressedCase: { expectedReturn: stressedReturn, targetPrice: stressedTarget },
                resilienceRating: resilience,
                signalChange: resilience === 'Fragile' ? "Signal changed from BUY to HOLD" : null,
                keyFindings: findings
            });
            setLoading(false);
        }, 1200); // Simulate processing delay
    };

    return (
        <Box sx={{ py: 2 }}>
            <Box sx={{ mb: 3 }}>
                <Typography variant="h5" gutterBottom fontWeight="bold">
                    🎯 Scenario Simulator
                </Typography>
                <Alert severity="info" sx={{ mb: 2 }}>
                    Stress-test your investment thesis under various market conditions
                </Alert>

                <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                    <FormControl size="small" sx={{ minWidth: 250 }}>
                        <InputLabel>Select Scenario</InputLabel>
                        <Select
                            value={selectedScenario}
                            label="Select Scenario"
                            onChange={(e) => setSelectedScenario(e.target.value)}
                        >
                            {SCENARIOS.map(s => (
                                <MenuItem key={s.key} value={s.key}>{s.name}</MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    <Button
                        variant="contained"
                        onClick={handleRunScenario}
                        disabled={loading}
                        startIcon={loading ? <CircularProgress size={20} color="inherit" /> : <TrendingDownIcon />}
                    >
                        {loading ? 'Simulating...' : 'Run Scenario'}
                    </Button>
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
                    {SCENARIOS.find(s => s.key === selectedScenario)?.description}
                </Typography>
            </Box>

            {result && (
                <Box sx={{ animation: 'fadeIn 0.5s' }}>
                    <Alert severity="success" sx={{ mb: 3 }}>
                        Scenario: {result.scenarioName}
                    </Alert>

                    <Grid container spacing={3}>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <Paper sx={{ p: 2, height: '100%', border: '1px solid #e0e0e0' }} elevation={0}>
                                <Typography variant="h6" gutterBottom>Base Case</Typography>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                    <Typography color="text.secondary">Expected Return</Typography>
                                    <Typography fontWeight="bold">{result.baseCase.expectedReturn.toFixed(1)}%</Typography>
                                </Box>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <Typography color="text.secondary">Target Price</Typography>
                                    <Typography fontWeight="bold">₹{result.baseCase.targetPrice.toFixed(0)}</Typography>
                                </Box>
                            </Paper>
                        </Grid>

                        <Grid size={{ xs: 12, md: 6 }}>
                            <Paper sx={{ p: 2, height: '100%', border: '1px solid #e0e0e0', bgcolor: '#fff8f8' }} elevation={0}>
                                <Typography variant="h6" gutterBottom color="error.main">Stressed Case</Typography>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                    <Typography color="text.secondary">Expected Return</Typography>
                                    <Box sx={{ textAlign: 'right' }}>
                                        <Typography fontWeight="bold" color="error.main">{result.stressedCase.expectedReturn.toFixed(1)}%</Typography>
                                        <Typography variant="caption" color="error">
                                            ({(result.stressedCase.expectedReturn - result.baseCase.expectedReturn).toFixed(1)}%)
                                        </Typography>
                                    </Box>
                                </Box>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <Typography color="text.secondary">Target Price</Typography>
                                    <Typography fontWeight="bold">₹{result.stressedCase.targetPrice.toFixed(0)}</Typography>
                                </Box>
                            </Paper>
                        </Grid>
                    </Grid>

                    <Divider sx={{ my: 3 }} />

                    <Box sx={{ mb: 3 }}>
                        <Typography variant="h6" gutterBottom display="inline" sx={{ mr: 2 }}>
                            Resilience Rating:
                        </Typography>
                        <Chip
                            label={result.resilienceRating.toUpperCase()}
                            color={result.resilienceRating === 'Robust' ? 'success' : result.resilienceRating === 'Resilient' ? 'primary' : result.resilienceRating === 'Moderate' ? 'warning' : 'error'}
                            sx={{ fontWeight: 'bold' }}
                        />
                    </Box>

                    {result.signalChange && (
                        <Alert severity="warning" icon={<TrendingFlatIcon />} sx={{ mb: 3 }}>
                            ⚠️ {result.signalChange}
                        </Alert>
                    )}

                    <Typography variant="h6" gutterBottom>Key Findings</Typography>
                    <List>
                        {result.keyFindings.map((f: string, i: number) => (
                            <ListItem key={i} disablePadding>
                                <ListItemIcon sx={{ minWidth: 30 }}>
                                    <Typography variant="body2">•</Typography>
                                </ListItemIcon>
                                <ListItemText primary={f} />
                            </ListItem>
                        ))}
                    </List>

                </Box>
            )}
            <style>
                {`@keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }`}
            </style>
        </Box>
    );
};

export default ScenariosTab;
