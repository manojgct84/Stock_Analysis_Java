import React from 'react';
import { Box, Typography, Alert, AlertTitle, List, ListItem, ListItemIcon, ListItemText, Paper, Divider } from '@mui/material';
import type { AnalysisResult } from '../../types';
import WarningIcon from '@mui/icons-material/Warning';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import InfoIcon from '@mui/icons-material/Info';

interface WhyNotTabProps {
    analysis: AnalysisResult;
}

const WhyNotTab: React.FC<WhyNotTabProps> = ({ analysis }) => {
    const explanation = analysis.explanation ?? {};
    const signal = analysis.signal ?? {};

    const whyNotBuy = (
        explanation.why_not_buy
        ?? explanation.whyNotBuy
        ?? []
    ).filter((item): item is string => typeof item === 'string' && item.trim().length > 0);

    const signalNegatives = (
        signal.key_negatives
        ?? signal.keyNegatives
        ?? []
    ).filter((item): item is string => typeof item === 'string' && item.trim().length > 0);

    const riskFactors = (
        explanation.risk_factors
        ?? explanation.riskFactors
        ?? explanation.key_negatives
        ?? explanation.keyNegatives
        ?? signalNegatives
        ?? []
    ).filter((item): item is string => typeof item === 'string' && item.trim().length > 0);

    const invalidators = (
        explanation.thesis_invalidators
        ?? explanation.thesisInvalidators
        ?? whyNotBuy.slice(0, 4)
        ?? []
    ).filter((item): item is string => typeof item === 'string' && item.trim().length > 0);

    const redFlags = (
        analysis.red_flags
        ?? analysis.redFlags
        ?? []
    ) as Array<{ severity?: string; description?: string }>;

    return (
        <Box sx={{ py: 2 }}>
            <Typography variant="h5" gutterBottom fontWeight="bold">
                ⚠️ Why NOT to Buy
            </Typography>
            <Typography variant="body2" color="text.secondary" paragraph>
                Counter-thesis to reduce confirmation bias. Always read this section before acting.
            </Typography>

            {/* Why Not Buy List */}
            {whyNotBuy.length > 0 ? (
                <Paper variant="outlined" sx={{ p: 2, mb: 4, bgcolor: '#fff4e5', borderColor: '#ffe0b2' }}>
                    <List dense>
                        {whyNotBuy.map((reason, index) => (
                            <ListItem key={index}>
                                <ListItemIcon sx={{ minWidth: 36 }}>
                                    <WarningIcon color="warning" fontSize="small" />
                                </ListItemIcon>
                                <ListItemText primary={reason} primaryTypographyProps={{ variant: 'body1', color: 'text.primary' }} />
                            </ListItem>
                        ))}
                    </List>
                </Paper>
            ) : (
                <Alert severity="success" sx={{ mb: 4 }}>No major "Why NOT" reasons identified for your profile.</Alert>
            )}

            <Divider sx={{ my: 4 }} />

            {/* Red Flags */}
            <Typography variant="h6" gutterBottom fontWeight="bold" sx={{ display: 'flex', alignItems: 'center' }}>
                <ErrorOutlineIcon color="error" sx={{ mr: 1 }} />
                Red Flags
            </Typography>

            {redFlags.length > 0 ? (
                <Box sx={{ mb: 4 }}>
                    {redFlags.map((flag, index) => (
                        <Alert
                            key={index}
                            severity={String(flag.severity).toLowerCase() === 'high' || String(flag.severity).toLowerCase() === 'critical' ? 'error' : 'warning'}
                            sx={{ mb: 1.5 }}
                        >
                            <AlertTitle>{String(flag.severity).toLowerCase() === 'high' || String(flag.severity).toLowerCase() === 'critical' ? 'High Severity' : 'Medium Severity'}</AlertTitle>
                            {flag.description || 'Risk flag detected.'}
                        </Alert>
                    ))}
                </Box>
            ) : (
                <Alert severity="info" sx={{ mb: 4 }}>No critical red flags detected.</Alert>
            )}

            <Divider sx={{ my: 4 }} />

            {/* Risk Factors & Thesis Invalidators */}
            <Box sx={{ display: 'flex', gap: 4, flexDirection: { xs: 'column', md: 'row' } }}>
                <Box sx={{ flex: 1 }}>
                    <Typography variant="h6" gutterBottom>
                        Risk Factors
                    </Typography>
                    {riskFactors.length > 0 ? (
                        <List>
                            {riskFactors.map((r, i) => (
                                <ListItem key={i} disablePadding sx={{ mb: 1 }}>
                                    <ListItemIcon sx={{ minWidth: 30 }}><WarningIcon color="action" fontSize="small" /></ListItemIcon>
                                    <ListItemText primary={r} />
                                </ListItem>
                            ))}
                        </List>
                    ) : <Typography variant="body2" color="text.secondary">No specific risk factors listed.</Typography>}
                </Box>

                <Box sx={{ flex: 1 }}>
                    <Typography variant="h6" gutterBottom>
                        What Could Invalidate The Thesis
                    </Typography>
                    {invalidators.length > 0 ? (
                        <List>
                            {invalidators.map((inv, i) => (
                                <ListItem key={i} disablePadding sx={{ mb: 1 }}>
                                    <ListItemIcon sx={{ minWidth: 30 }}><InfoIcon color="info" fontSize="small" /></ListItemIcon>
                                    <ListItemText primary={inv} />
                                </ListItem>
                            ))}
                        </List>
                    ) : <Typography variant="body2" color="text.secondary">No invalidation points listed.</Typography>}
                </Box>
            </Box>
        </Box>
    );
};

export default WhyNotTab;
