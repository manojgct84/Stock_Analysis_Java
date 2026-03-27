import React from 'react';
import { Card, CardContent, Typography, Box, Alert, AlertTitle } from '@mui/material';
import WarningIcon from '@mui/icons-material/Warning';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import type { RedFlag } from '../../types';

interface RedFlagsProps {
    flags: RedFlag[];
}

const RedFlags: React.FC<RedFlagsProps> = ({ flags }) => {
    if (!flags || flags.length === 0) {
        return (
            <Card sx={{ bgcolor: '#1A1A1A', color: 'white', borderRadius: 2 }}>
                <CardContent sx={{ textAlign: 'center', py: 5 }}>
                    <CheckCircleIcon color="success" sx={{ fontSize: 60, mb: 2 }} />
                    <Typography variant="h6">Clean Sheet</Typography>
                    <Typography variant="body2" color="text.secondary">
                        No red flags detected in governance or financials.
                    </Typography>
                </CardContent>
            </Card>
        );
    }

    return (
        <Card sx={{ bgcolor: '#1A1A1A', color: 'white', borderRadius: 2 }}>
            <CardContent>
                <Box display="flex" alignItems="center" gap={1} mb={2}>
                    <WarningIcon color="error" />
                    <Typography variant="h6" fontWeight="bold">Red Flags ({flags.length})</Typography>
                </Box>

                <Box display="flex" flexDirection="column" gap={2}>
                    {flags.map((flag, idx) => (
                        <Alert
                            key={idx}
                            severity={flag.severity.toLowerCase() === 'critical' ? 'error' : 'warning'}
                            variant="filled"
                            sx={{ bgcolor: flag.severity.toLowerCase() === 'critical' ? '#D32F2F' : '#ED6C02', color: 'white' }}
                        >
                            <AlertTitle>{flag.flagType}</AlertTitle>
                            {flag.description}
                            {flag.actionRequired && (
                                <Typography variant="caption" display="block" mt={1} fontWeight="bold">
                                    Action: {flag.actionRequired}
                                </Typography>
                            )}
                        </Alert>
                    ))}
                </Box>
            </CardContent>
        </Card>
    );
};

export default RedFlags;
