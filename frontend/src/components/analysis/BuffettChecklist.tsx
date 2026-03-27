import React from 'react';
import { Card, CardContent, Typography, Box, Chip, LinearProgress } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import type { BuffettAnalysisResult, BuffettRuleResult } from '../../types';

interface BuffetChecklistProps {
    data: BuffettAnalysisResult;
}

const BuffettChecklist: React.FC<BuffetChecklistProps> = ({ data }) => {
    const totalPoints = data.totalPoints ?? data.total_points ?? 0;
    const percentage = totalPoints > 0 ? (data.score / totalPoints) * 100 : 0;

    return (
        <Card sx={{ bgcolor: '#1A1A1A', color: 'white', borderRadius: 2 }}>
            <CardContent>
                <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
                    <Typography variant="h6" fontWeight="bold">Buffett Checklist</Typography>
                    <Chip
                        label={data.approved ? "APPROVED" : "REJECTED"}
                        color={data.approved ? "success" : "error"}
                        variant="filled"
                    />
                </Box>

                <Box display="flex" alignItems="center" gap={2} mb={3}>
                    <Box flexGrow={1}>
                        <LinearProgress
                            variant="determinate"
                            value={percentage}
                            color={percentage >= 80 ? "success" : "warning"}
                            sx={{ height: 10, borderRadius: 5 }}
                        />
                    </Box>
                    <Typography variant="body2">{data.score}/{totalPoints}</Typography>
                </Box>

                <Box display="grid" gridTemplateColumns="repeat(auto-fill, minmax(300px, 1fr))" gap={2}>
                    {data.rules.map((rule: any, idx: number) => (
                        <RuleItem key={idx} rule={rule} />
                    ))}
                </Box>
            </CardContent>
        </Card>
    );
};

const RuleItem: React.FC<{ rule: BuffettRuleResult }> = ({ rule }) => (
    <Box
        sx={{
            p: 2,
            bgcolor: '#252525',
            borderRadius: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            borderLeft: rule.passed ? '4px solid #4CAF50' : '4px solid #F44336'
        }}
    >
        {rule.passed ? <CheckCircleIcon color="success" /> : <CancelIcon color="error" />}
        <Box>
            <Typography variant="subtitle2" fontWeight="bold">{rule.name}</Typography>
                <Typography variant="caption" color="text.secondary">
                    {(rule.valueDisplay ?? rule.value_display ?? 'N/A')} (Target: {rule.threshold})
                </Typography>
        </Box>
    </Box>
);

export default BuffettChecklist;
