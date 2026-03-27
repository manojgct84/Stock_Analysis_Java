import React from 'react';
import {
    Box,
    Typography,
    Paper,
    Grid,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Chip,
    Button,
    LinearProgress,
    CircularProgress
} from '@mui/material';
import type { AnalysisResult } from '../../types';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import RemoveCircleOutlineRoundedIcon from '@mui/icons-material/RemoveCircleOutlineRounded';

interface BuffettTabProps {
    analysis: AnalysisResult;
}

const RULE_META: Record<string, { title: string; subtitle: string }> = {
    "Debt / Equity < 0.5": {
        title: "Debt / Equity Ratio",
        subtitle: "Measurement of financial leverage"
    },
    "Current Ratio 1.5 - 2.5": {
        title: "Current Ratio",
        subtitle: "Ability to pay short-term obligations"
    },
    "Price / Book < 1.5": {
        title: "Price / Book",
        subtitle: "Relative valuation versus book value"
    },
    "Return on Assets > 6%": {
        title: "Return on Assets",
        subtitle: "Efficiency of asset utilization"
    },
    "Interest Coverage > 5x": {
        title: "Interest Coverage",
        subtitle: "Safety margin for interest payments"
    },
    "ROE Avg 10Y > 8%": {
        title: "ROE Avg 10Y",
        subtitle: "Efficiency of capital deployment"
    },
    "Book Value Growth (5Y)": {
        title: "Book Value Growth (5Y)",
        subtitle: "Compound annual growth rate"
    },
    "EPS Growth Consistency": {
        title: "EPS Growth Consistency",
        subtitle: "Consistency in earnings progression"
    },
    "Stable Dividend (5Y)": {
        title: "Dividend Stability (5Y)",
        subtitle: "Consistency of shareholder payouts"
    },
    "Economic Moat (Composite)": {
        title: "Economic Moat (Composite)",
        subtitle: "Durability of competitive advantage"
    }
};

const BuffettTab: React.FC<BuffettTabProps> = ({ analysis }) => {
    const buffett = analysis.buffettChecklist;

    if (!buffett) {
        return (
            <Box sx={{ p: 4, textAlign: 'center' }}>
                <Typography variant="body1" color="text.secondary">
                    No Buffett analysis data available.
                </Typography>
            </Box>
        );
    }

    const rules = buffett.rules || [];
    const score = Number(buffett.score || 0);
    const totalPoints = Number((buffett as any).totalPoints ?? (buffett as any).total_points ?? 0);
    const scorePct = totalPoints > 0 ? (score / totalPoints) * 100 : 0;
    const scoreLabel = buffett.approved ? 'Qualified' : 'Needs Review';
    const statusTitle = buffett.approved ? 'Qualified' : 'Not Yet Qualified';

    const availableRuleCount = rules.filter((r: any) => r.passed !== null && r.passed !== undefined).length;
    const computedCoverage = rules.length > 0 ? (availableRuleCount / rules.length) * 100 : 0;
    const coverage = Number((buffett as any).coverage ?? computedCoverage);

    const normalizedCategory = (category?: string) => {
        const value = (category || '').toLowerCase();
        if (value.includes('hard')) return 'HARD FILTER';
        if (value.includes('trend')) return 'TREND FILTER';
        if (value.includes('moat')) return 'MOAT FILTER';
        return (category || 'RULE').toUpperCase();
    };

    const getCategoryStyle = (category?: string) => {
        const value = (category || '').toLowerCase();
        if (value.includes('hard')) {
            return { bg: '#f3e8ff', color: '#7c3aed' };
        }
        if (value.includes('trend')) {
            return { bg: '#e0ecff', color: '#2563eb' };
        }
        if (value.includes('moat')) {
            return { bg: '#dcfce7', color: '#16a34a' };
        }
        return { bg: '#e2e8f0', color: '#475569' };
    };

    const getStatusView = (rule: any) => {
        if (rule.passed === true) {
            return {
                label: rule.status || 'Pass',
                icon: <CheckCircleIcon sx={{ fontSize: 14, color: '#059669' }} />,
                sx: { bgcolor: '#dcfce7', color: '#059669' }
            };
        }
        if (rule.passed === false) {
            return {
                label: rule.status || 'Fail',
                icon: <CancelIcon sx={{ fontSize: 14, color: '#e11d48' }} />,
                sx: { bgcolor: '#ffe4e6', color: '#e11d48' }
            };
        }
        return {
            label: rule.status || 'N/A',
            icon: <RemoveCircleOutlineRoundedIcon sx={{ fontSize: 14, color: '#64748b' }} />,
            sx: { bgcolor: '#e2e8f0', color: '#64748b' }
        };
    };

    const getRuleText = (rule: any) => {
        const valueText = rule.valueDisplay ?? rule.value_display;
        const fallbackSubtitle =
            valueText && valueText !== 'N/A'
                ? `Current value: ${valueText}`
                : 'Insufficient historical context';
        const meta = RULE_META[rule.name];
        return {
            title: meta?.title || rule.name,
            subtitle: meta?.subtitle || fallbackSubtitle
        };
    };

    const getRuleNotes = (rule: any) => {
        const valueText = rule.valueDisplay ?? rule.value_display ?? 'N/A';
        if (rule.notes && String(rule.notes).trim().length > 0) return rule.notes;
        if (rule.passed === null || rule.passed === undefined) {
            return `Insufficient historical data to evaluate target ${rule.threshold}.`;
        }
        if (rule.passed) {
            return `Current metric ${valueText} is within target ${rule.threshold}.`;
        }
        return `Current metric ${valueText} is outside target ${rule.threshold}.`;
    };

    const exportReport = () => {
        const lines = [
            `Buffett Checklist Analysis - ${analysis.symbol}`,
            `Generated: ${new Date().toISOString()}`,
            '',
            `Score: ${score}/${totalPoints}`,
            `Status: ${statusTitle}`,
            `Coverage: ${coverage.toFixed(0)}%`,
            '',
            'Rules:',
            ...rules.map((rule: any, idx: number) => {
                const status = rule.passed === true ? 'PASS' : rule.passed === false ? 'FAIL' : 'N/A';
                const valueText = rule.valueDisplay ?? rule.value_display ?? 'N/A';
                return `${idx + 1}. ${rule.name} | ${status} | Value: ${valueText} | Target: ${rule.threshold} | ${getRuleNotes(rule)}`;
            })
        ];

        const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${analysis.symbol}_buffett_checklist_report.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    return (
        <Box sx={{ py: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2.5 }}>
                <Box
                    sx={{
                        width: 34,
                        height: 34,
                        borderRadius: 1.5,
                        bgcolor: '#ede9fe',
                        color: '#7c3aed',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                    }}
                >
                    <DescriptionRoundedIcon sx={{ fontSize: 19 }} />
                </Box>
                <Box>
                    <Typography variant="h5" fontWeight={800} sx={{ color: '#111827', lineHeight: 1.2 }}>
                        Buffett's Checklist Analysis
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#64748b', mt: 0.4 }}>
                        Fundamental analysis based on value investing principles.
                    </Typography>
                </Box>
            </Box>

            <Grid container spacing={2.25} sx={{ mb: 3 }}>
                <Grid size={{ xs: 12, md: 4 }}>
                    <Paper
                        elevation={0}
                        sx={{
                            p: 2.25,
                            border: '1px solid #e2e8f0',
                            borderRadius: 2.25,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 2
                        }}
                    >
                        <Box sx={{ position: 'relative', width: 58, height: 58 }}>
                            <CircularProgress
                                variant="determinate"
                                value={100}
                                size={58}
                                thickness={6}
                                sx={{ color: '#e5e7eb', position: 'absolute', top: 0, left: 0 }}
                            />
                            <CircularProgress
                                variant="determinate"
                                value={scorePct}
                                size={58}
                                thickness={6}
                                sx={{ color: '#7c3aed', position: 'absolute', top: 0, left: 0 }}
                            />
                            <Box
                                sx={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    width: '100%',
                                    height: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}
                            >
                                <Typography variant="caption" sx={{ fontWeight: 800, color: '#7c3aed' }}>
                                    {score}/{totalPoints}
                                </Typography>
                            </Box>
                        </Box>

                        <Box>
                            <Typography
                                variant="caption"
                                sx={{ color: '#64748b', fontWeight: 800, letterSpacing: 0.6 }}
                            >
                                BUFFETT SCORE
                            </Typography>
                            <Typography variant="h6" sx={{ color: '#111827', fontWeight: 800, mt: 0.2 }}>
                                {scoreLabel}
                            </Typography>
                        </Box>
                    </Paper>
                </Grid>

                <Grid size={{ xs: 12, md: 4 }}>
                    <Paper
                        elevation={0}
                        sx={{
                            p: 2.25,
                            border: '1px solid #e2e8f0',
                            borderRadius: 2.25,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 2
                        }}
                    >
                        <Box
                            sx={{
                                width: 34,
                                height: 34,
                                borderRadius: '50%',
                                bgcolor: buffett.approved ? '#dcfce7' : '#fef3c7',
                                color: buffett.approved ? '#16a34a' : '#d97706',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                            }}
                        >
                            {buffett.approved ? <CheckCircleIcon sx={{ fontSize: 18 }} /> : <ShieldRoundedIcon sx={{ fontSize: 18 }} />}
                        </Box>

                        <Box>
                            <Typography
                                variant="caption"
                                sx={{ color: '#64748b', fontWeight: 800, letterSpacing: 0.6 }}
                            >
                                ANALYSIS STATUS
                            </Typography>
                            <Typography variant="h5" sx={{ color: '#111827', fontWeight: 800, mt: 0.2 }}>
                                {statusTitle}
                            </Typography>
                        </Box>
                    </Paper>
                </Grid>

                <Grid size={{ xs: 12, md: 4 }}>
                    <Paper
                        elevation={0}
                        sx={{
                            p: 2.25,
                            border: '1px solid #e2e8f0',
                            borderRadius: 2.25
                        }}
                    >
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                            <Typography
                                variant="caption"
                                sx={{ color: '#64748b', fontWeight: 800, letterSpacing: 0.6 }}
                            >
                                DATA COVERAGE
                            </Typography>
                            <Typography variant="body2" sx={{ color: '#7c3aed', fontWeight: 800 }}>
                                {coverage.toFixed(0)}%
                            </Typography>
                        </Box>
                        <LinearProgress
                            variant="determinate"
                            value={Math.min(100, Math.max(0, coverage))}
                            sx={{
                                height: 8,
                                borderRadius: 999,
                                bgcolor: '#e5e7eb',
                                '& .MuiLinearProgress-bar': { bgcolor: '#7c3aed', borderRadius: 999 }
                            }}
                        />
                        <Typography variant="caption" sx={{ color: '#94a3b8', display: 'block', mt: 1 }}>
                            Sourced from quarterly financial statements
                        </Typography>
                    </Paper>
                </Grid>
            </Grid>

            <TableContainer
                component={Paper}
                elevation={0}
                sx={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 2.25,
                    overflow: 'hidden'
                }}
            >
                <Table sx={{ minWidth: 760 }} aria-label="buffett rules table">
                    <TableHead sx={{ bgcolor: '#f8fafc' }}>
                        <TableRow>
                            <TableCell sx={{ fontSize: 11, letterSpacing: 0.8, fontWeight: 800, color: '#64748b' }}>CATEGORY</TableCell>
                            <TableCell sx={{ fontSize: 11, letterSpacing: 0.8, fontWeight: 800, color: '#64748b' }}>INVESTMENT RULE</TableCell>
                            <TableCell sx={{ fontSize: 11, letterSpacing: 0.8, fontWeight: 800, color: '#64748b' }}>STATUS</TableCell>
                            <TableCell sx={{ fontSize: 11, letterSpacing: 0.8, fontWeight: 800, color: '#64748b' }}>TARGET</TableCell>
                            <TableCell sx={{ fontSize: 11, letterSpacing: 0.8, fontWeight: 800, color: '#64748b' }}>NOTES</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {rules.map((rule: any, index: number) => {
                            const categoryStyle = getCategoryStyle(rule.category);
                            const statusView = getStatusView(rule);
                            const ruleText = getRuleText(rule);
                            return (
                                <TableRow
                                    key={index}
                                    sx={{
                                        '& td': { borderBottom: '1px solid #edf2f7' },
                                        '&:last-child td': { borderBottom: 0 }
                                    }}
                                >
                                    <TableCell component="th" scope="row">
                                        <Chip
                                            label={normalizedCategory(rule.category)}
                                            size="small"
                                            sx={{
                                                bgcolor: categoryStyle.bg,
                                                color: categoryStyle.color,
                                                fontWeight: 800,
                                                fontSize: 10.5
                                            }}
                                        />
                                    </TableCell>
                                    <TableCell>
                                        <Typography variant="body1" sx={{ color: '#111827', fontWeight: 600 }}>
                                            {ruleText.title}
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: 11.5 }}>
                                            {ruleText.subtitle}
                                        </Typography>
                                    </TableCell>
                                    <TableCell>
                                        <Chip
                                            icon={statusView.icon}
                                            label={statusView.label}
                                            size="small"
                                            sx={{ ...statusView.sx, fontWeight: 700, minWidth: 74 }}
                                        />
                                    </TableCell>
                                    <TableCell sx={{ color: '#111827', fontWeight: 700 }}>
                                        {rule.threshold || '-'}
                                    </TableCell>
                                    <TableCell sx={{ color: '#64748b', fontSize: 13 }}>
                                        {getRuleNotes(rule)}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>

                <Box
                    sx={{
                        px: 2,
                        py: 1.5,
                        borderTop: '1px solid #edf2f7',
                        display: 'flex',
                        justifyContent: 'flex-end'
                    }}
                >
                    <Button
                        size="small"
                        onClick={exportReport}
                        startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 16 }} />}
                        sx={{ color: '#7c3aed', textTransform: 'none', fontWeight: 700 }}
                    >
                        Export Analysis Report
                    </Button>
                </Box>
            </TableContainer>
        </Box>
    );
};

export default BuffettTab;
