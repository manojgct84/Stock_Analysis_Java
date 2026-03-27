import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Chip, Divider, Grid, Paper, Stack, TextField, Typography } from '@mui/material';
import type { AnalysisResult } from '../../types';

interface CalculatorTabProps {
    analysis: AnalysisResult;
}

interface ScenarioRow {
    label: string;
    growthPct: number;
    futurePatCr: number;
    futureMarketCapCr: number;
    presentValueCr: number;
    upsidePct: number | null;
}

interface EvEbitdaScenarioInput {
    label: 'Bull' | 'Base' | 'Bear';
    revenueGrowthPct: number;
    ebitdaGrowthPct: number;
    evToEbitda: number;
    cashCr: number;
    debtCr: number;
}

interface EvEbitdaScenarioResult extends EvEbitdaScenarioInput {
    futureRevenueCr: number;
    futureEbitdaCr: number;
    ebitdaMarginPct: number | null;
    enterpriseValueCr: number;
    equityValueCr: number;
    presentValueCr: number;
    upsidePct: number | null;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const safeNumber = (value: unknown, fallback = 0): number => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};
const hasFinite = (value: unknown): boolean => Number.isFinite(Number(value));
const round2 = (value: number): number => Number(value.toFixed(2));

const formatNumber = (value: number | null | undefined, digits = 2): string =>
    value == null || !Number.isFinite(value) ? 'N/A' : value.toFixed(digits);

const formatCr = (value: number | null | undefined): string =>
    value == null || !Number.isFinite(value) ? 'N/A' : `${value.toFixed(2)} Cr`;

const CalculatorTab: React.FC<CalculatorTabProps> = ({ analysis }) => {
    const profile = analysis.user_profile ?? analysis.userProfile;

    const defaults = useMemo(() => {
        const financialAny = (analysis.financial ?? {}) as Record<string, any>;
        const financialDetails = (financialAny.details ?? {}) as Record<string, any>;
        const marginDetails = (financialDetails.margins ?? {}) as Record<string, any>;
        const stockInfoAny = (analysis.stock_info ?? {}) as Record<string, any>;

        const marketCapCr = safeNumber(analysis.stock_info?.market_cap_cr);
        const peRatio = safeNumber(analysis.stock_info?.pe_ratio || analysis.valuation?.current_pe);
        const netIncomeCr = safeNumber(stockInfoAny.netIncomeToCommon, 0) / 1.0e7;
        const totalRevenueCr = safeNumber(stockInfoAny.totalRevenue, 0) / 1.0e7;
        const stockInfoRevenueGrowthPct = safeNumber(stockInfoAny.revenueGrowth, 0) * 100;
        const stockInfoNetMarginPct = safeNumber(stockInfoAny.profitMargins, 0) * 100;
        const inferredPatCrFromRevenue = (totalRevenueCr > 0 && stockInfoNetMarginPct > 0)
            ? (totalRevenueCr * stockInfoNetMarginPct / 100)
            : 0;
        const inferredPatCr = netIncomeCr > 0
            ? netIncomeCr
            : inferredPatCrFromRevenue > 0
                ? inferredPatCrFromRevenue
                    : peRatio > 0
                        ? marketCapCr / peRatio
                        : 0;
        const holdingPeriod = clamp(Math.round(safeNumber(profile?.holdingPeriod, 5)), 1, 25);
        const discountRate = clamp(safeNumber(profile?.expectedReturn, 12), 1, 40);
        const revenueCagrSource = financialAny.revenueCagr3y ?? financialAny.revenue_cagr_3y;
        const patCagrSource = financialAny.patCagr3y ?? financialAny.pat_cagr_3y;
        const revenueCagr = hasFinite(revenueCagrSource)
            ? safeNumber(revenueCagrSource, 12)
            : hasFinite(stockInfoAny.revenueGrowth)
                ? stockInfoRevenueGrowthPct
                : 12;
        const patCagr = hasFinite(patCagrSource)
            ? safeNumber(patCagrSource, revenueCagr - 2)
            : revenueCagr - 2;
        const debtToEquity = safeNumber(financialAny.debtToEquity ?? financialAny.debt_to_equity, 0.35);
        const netMarginPct = hasFinite(marginDetails.net_margin)
            ? safeNumber(marginDetails.net_margin, 10)
            : stockInfoNetMarginPct > 0
                ? stockInfoNetMarginPct
                : 10;
        const operatingMarginPct = hasFinite(marginDetails.operating_margin)
            ? safeNumber(marginDetails.operating_margin, Math.max(netMarginPct + 4, 12))
            : Math.max(netMarginPct + 4, 12);

        const baseRevenueCr = inferredPatCr > 0
            ? inferredPatCr / Math.max(netMarginPct / 100, 0.02)
            : Math.max(marketCapCr * 0.25, 1000);
        const baseEbitdaCr = baseRevenueCr * Math.max(operatingMarginPct / 100, 0.04);
        const evExitYear = Math.max(3, holdingPeriod);
        const evBaseMultiple = clamp((peRatio > 0 ? peRatio * 0.55 : 12), 5, 40);
        const qualityGrowthAnchor = clamp(
            10 + (clamp(revenueCagr, -20, 60) * 0.30) + (clamp(netMarginPct, -10, 40) * 0.35),
            8,
            42,
        );
        const exitPeDefault = peRatio > 0
            ? clamp((qualityGrowthAnchor * 0.6) + (peRatio * 0.4), 8, 42)
            : qualityGrowthAnchor;
        const baseCashCr = Math.max(baseRevenueCr * 0.03, 0);
        const baseDebtCr = marketCapCr > 0
            ? Math.max(marketCapCr * clamp(debtToEquity, 0, 3) * 0.15, 0)
            : Math.max(baseRevenueCr * 0.1, 0);

        const evScenarios: EvEbitdaScenarioInput[] = [
            {
                label: 'Bull',
                revenueGrowthPct: round2(clamp(revenueCagr + 4, -20, 80)),
                ebitdaGrowthPct: round2(clamp(patCagr + 5, -20, 100)),
                evToEbitda: round2(clamp(evBaseMultiple + 2, 4, 80)),
                cashCr: round2(baseCashCr * 1.1),
                debtCr: round2(baseDebtCr * 0.85),
            },
            {
                label: 'Base',
                revenueGrowthPct: round2(clamp(revenueCagr, -20, 80)),
                ebitdaGrowthPct: round2(clamp(patCagr, -20, 100)),
                evToEbitda: round2(evBaseMultiple),
                cashCr: round2(baseCashCr),
                debtCr: round2(baseDebtCr),
            },
            {
                label: 'Bear',
                revenueGrowthPct: round2(clamp(revenueCagr - 4, -20, 80)),
                ebitdaGrowthPct: round2(clamp(patCagr - 5, -20, 100)),
                evToEbitda: round2(clamp(evBaseMultiple - 2, 4, 80)),
                cashCr: round2(baseCashCr * 0.9),
                debtCr: round2(baseDebtCr * 1.15),
            },
        ];

        return {
            ttmPatCr: round2(inferredPatCr),
            marketCapCr: round2(marketCapCr),
            currentPe: round2(peRatio),
            exitYear: holdingPeriod,
            exitPe: round2(exitPeDefault),
            discountRate: round2(discountRate),
            baseRevenueCr: round2(baseRevenueCr),
            baseEbitdaCr: round2(baseEbitdaCr),
            evExitYear,
            evScenarios,
        };
    }, [
        analysis.symbol,
        analysis.financial,
        analysis.stock_info,
        analysis.valuation?.current_pe,
        profile?.holdingPeriod,
        profile?.expectedReturn,
    ]);

    const [ttmPatCr, setTtmPatCr] = useState<number>(defaults.ttmPatCr);
    const [marketCapCr, setMarketCapCr] = useState<number>(defaults.marketCapCr);
    const [currentPe, setCurrentPe] = useState<number>(defaults.currentPe);
    const [exitYear, setExitYear] = useState<number>(defaults.exitYear);
    const [exitPe, setExitPe] = useState<number>(defaults.exitPe);
    const [discountRate, setDiscountRate] = useState<number>(defaults.discountRate);
    const [baseRevenueCr, setBaseRevenueCr] = useState<number>(defaults.baseRevenueCr);
    const [baseEbitdaCr, setBaseEbitdaCr] = useState<number>(defaults.baseEbitdaCr);
    const [evExitYear, setEvExitYear] = useState<number>(defaults.evExitYear);
    const [evScenarios, setEvScenarios] = useState<EvEbitdaScenarioInput[]>(defaults.evScenarios);

    useEffect(() => {
        setTtmPatCr(defaults.ttmPatCr);
        setMarketCapCr(defaults.marketCapCr);
        setCurrentPe(defaults.currentPe);
        setExitYear(defaults.exitYear);
        setExitPe(defaults.exitPe);
        setDiscountRate(defaults.discountRate);
        setBaseRevenueCr(defaults.baseRevenueCr);
        setBaseEbitdaCr(defaults.baseEbitdaCr);
        setEvExitYear(defaults.evExitYear);
        setEvScenarios(defaults.evScenarios);
    }, [defaults]);

    const impliedGrowthRate = useMemo(() => {
        if (ttmPatCr <= 0 || marketCapCr <= 0 || exitYear <= 0 || exitPe <= 0 || discountRate <= -99) {
            return null;
        }

        const discountFactor = Math.pow(1 + discountRate / 100, exitYear);
        const numerator = marketCapCr * discountFactor;
        const denominator = ttmPatCr * exitPe;
        if (numerator <= 0 || denominator <= 0) {
            return null;
        }

        const growth = Math.pow(numerator / denominator, 1 / exitYear) - 1;
        if (!Number.isFinite(growth)) {
            return null;
        }
        return growth * 100;
    }, [ttmPatCr, marketCapCr, exitYear, exitPe, discountRate]);

    const derivedMarketCapFromCurrentPe = useMemo(() => {
        if (ttmPatCr <= 0 || currentPe <= 0) {
            return null;
        }
        return ttmPatCr * currentPe;
    }, [ttmPatCr, currentPe]);

    const marketCapGapPct = useMemo(() => {
        if (!derivedMarketCapFromCurrentPe || marketCapCr <= 0) {
            return null;
        }
        return ((derivedMarketCapFromCurrentPe - marketCapCr) / marketCapCr) * 100;
    }, [derivedMarketCapFromCurrentPe, marketCapCr]);

    const scenarios: ScenarioRow[] = useMemo(() => {
        const base = impliedGrowthRate ?? 15;
        const scenarioGrowths = [
            { label: 'Bear', growthPct: clamp(base - 5, -50, 120) },
            { label: 'Base', growthPct: clamp(base, -50, 120) },
            { label: 'Bull', growthPct: clamp(base + 5, -50, 120) },
        ];

        return scenarioGrowths.map((scenario) => {
            const growth = scenario.growthPct / 100;
            const futurePatCr = ttmPatCr > 0 ? ttmPatCr * Math.pow(1 + growth, exitYear) : 0;
            const futureMarketCapCr = futurePatCr * Math.max(exitPe, 0);
            const presentValueCr = futureMarketCapCr / Math.pow(1 + discountRate / 100, exitYear);
            const upsidePct = marketCapCr > 0 ? ((presentValueCr / marketCapCr) - 1) * 100 : null;
            return {
                label: scenario.label,
                growthPct: scenario.growthPct,
                futurePatCr,
                futureMarketCapCr,
                presentValueCr,
                upsidePct,
            };
        });
    }, [impliedGrowthRate, ttmPatCr, exitYear, exitPe, discountRate, marketCapCr]);

    const updateEvScenario = (
        scenarioIndex: number,
        field: keyof Omit<EvEbitdaScenarioInput, 'label'>,
        rawValue: number,
    ) => {
        setEvScenarios((prev) => {
            const next = [...prev];
            const target = next[scenarioIndex];
            if (!target) {
                return prev;
            }

            let value = rawValue;
            if (field === 'revenueGrowthPct') value = clamp(value, -50, 200);
            if (field === 'ebitdaGrowthPct') value = clamp(value, -50, 250);
            if (field === 'evToEbitda') value = clamp(value, 1, 100);
            if (field === 'cashCr' || field === 'debtCr') value = clamp(value, 0, 1_000_000_000);
            value = round2(value);

            next[scenarioIndex] = { ...target, [field]: value };
            return next;
        });
    };

    const evScenarioResults: EvEbitdaScenarioResult[] = useMemo(() => {
        return evScenarios.map((scenario) => {
            const futureRevenueCr = baseRevenueCr > 0
                ? baseRevenueCr * Math.pow(1 + scenario.revenueGrowthPct / 100, evExitYear)
                : 0;
            const futureEbitdaCr = baseEbitdaCr > 0
                ? baseEbitdaCr * Math.pow(1 + scenario.ebitdaGrowthPct / 100, evExitYear)
                : 0;
            const enterpriseValueCr = futureEbitdaCr * Math.max(scenario.evToEbitda, 0);
            const equityValueCr = enterpriseValueCr + scenario.cashCr - scenario.debtCr;
            const presentValueCr = equityValueCr / Math.pow(1 + discountRate / 100, evExitYear);
            const upsidePct = marketCapCr > 0 ? ((presentValueCr / marketCapCr) - 1) * 100 : null;
            const ebitdaMarginPct = futureRevenueCr > 0 ? (futureEbitdaCr / futureRevenueCr) * 100 : null;

            return {
                ...scenario,
                futureRevenueCr,
                futureEbitdaCr,
                ebitdaMarginPct,
                enterpriseValueCr,
                equityValueCr,
                presentValueCr,
                upsidePct,
            };
        });
    }, [evScenarios, baseRevenueCr, baseEbitdaCr, evExitYear, discountRate, marketCapCr]);

    return (
        <Box sx={{ py: 1 }}>
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
                <Typography variant="h5" fontWeight={800}>
                    Stock Calculator
                </Typography>
                <Chip size="small" label="Implied Growth Rate" color="primary" variant="outlined" />
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                Use this calculator to test valuation assumptions and compare implied return scenarios.
            </Typography>

            <Grid container spacing={2.5}>
                <Grid size={{ xs: 12, md: 7 }}>
                    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2 }}>
                        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
                            Inputs
                        </Typography>
                        <Grid container spacing={2}>
                            <Grid size={{ xs: 12, sm: 4 }}>
                                <TextField
                                    fullWidth
                                    label="TTM PAT (INR Cr)"
                                    type="number"
                                    value={ttmPatCr}
                                    onChange={(e) => setTtmPatCr(safeNumber(e.target.value))}
                                />
                            </Grid>
                            <Grid size={{ xs: 12, sm: 4 }}>
                                <TextField
                                    fullWidth
                                    label="Market Cap (INR Cr)"
                                    type="number"
                                    value={marketCapCr}
                                    onChange={(e) => setMarketCapCr(safeNumber(e.target.value))}
                                />
                            </Grid>
                            <Grid size={{ xs: 12, sm: 4 }}>
                                <TextField
                                    fullWidth
                                    label="Current PE"
                                    type="number"
                                    value={currentPe}
                                    onChange={(e) => setCurrentPe(safeNumber(e.target.value))}
                                />
                            </Grid>
                            <Grid size={{ xs: 12, sm: 4 }}>
                                <TextField
                                    fullWidth
                                    label="Exit Year"
                                    type="number"
                                    value={exitYear}
                                    onChange={(e) => setExitYear(clamp(safeNumber(e.target.value), 1, 25))}
                                />
                            </Grid>
                            <Grid size={{ xs: 12, sm: 4 }}>
                                <TextField
                                    fullWidth
                                    label="Exit PE"
                                    type="number"
                                    value={exitPe}
                                    onChange={(e) => setExitPe(clamp(safeNumber(e.target.value), 1, 200))}
                                />
                            </Grid>
                            <Grid size={{ xs: 12, sm: 4 }}>
                                <TextField
                                    fullWidth
                                    label="Discount Rate (%)"
                                    type="number"
                                    value={discountRate}
                                    onChange={(e) => setDiscountRate(clamp(safeNumber(e.target.value), 1, 40))}
                                />
                            </Grid>
                        </Grid>

                        <Divider sx={{ my: 2 }} />
                        <Typography variant="caption" color="text.secondary">
                            Formula: growth = ((MarketCap * (1 + discount)^years) / (TTM_PAT * Exit_PE))^(1/years) - 1
                        </Typography>
                    </Paper>
                </Grid>

                <Grid size={{ xs: 12, md: 5 }}>
                    <Paper
                        elevation={0}
                        sx={{
                            p: 2.5,
                            borderRadius: 2,
                            border: '1px solid #d7dbe6',
                            background: 'linear-gradient(180deg, #f7f9ff 0%, #ffffff 100%)',
                        }}
                    >
                        <Typography variant="subtitle1" fontWeight={700}>
                            Result
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                            Implied growth needed to justify current valuation.
                        </Typography>
                        <Typography
                            variant="h3"
                            fontWeight={900}
                            sx={{
                                color: impliedGrowthRate != null && impliedGrowthRate >= 0 ? '#15803d' : '#b91c1c',
                                mb: 1,
                            }}
                        >
                            {impliedGrowthRate == null ? 'N/A' : `${formatNumber(impliedGrowthRate, 2)}%`}
                        </Typography>
                        <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
                            <Chip size="small" label={`Exit PE ${formatNumber(exitPe, 2)}`} />
                            <Chip size="small" label={`${exitYear}Y horizon`} />
                        </Stack>
                        <Typography variant="body2" color="text.secondary">
                            Derived Market Cap from TTM PAT and current PE: {formatCr(derivedMarketCapFromCurrentPe)}
                        </Typography>
                    </Paper>
                </Grid>
            </Grid>

            {marketCapGapPct != null && Math.abs(marketCapGapPct) > 20 && (
                <Alert severity="warning" sx={{ mt: 2.5 }}>
                    Current inputs are internally inconsistent: Market Cap differs from TTM PAT x Current PE by{' '}
                    {formatNumber(Math.abs(marketCapGapPct), 2)}%.
                </Alert>
            )}

            <Paper variant="outlined" sx={{ mt: 2.5, borderRadius: 2, overflow: 'hidden' }}>
                <Box sx={{ p: 2, borderBottom: '1px solid #e5e7eb', bgcolor: '#fafbff' }}>
                    <Typography variant="subtitle1" fontWeight={700}>Sensitivity (Bull / Base / Bear)</Typography>
                    <Typography variant="body2" color="text.secondary">
                        Exit PE and discount rate held constant. Growth varies around implied base.
                    </Typography>
                </Box>
                <Box sx={{ p: 2 }}>
                    <Grid container sx={{ fontSize: 14, fontWeight: 700, color: '#334155', mb: 1 }}>
                        <Grid size={{ xs: 2 }}>Case</Grid>
                        <Grid size={{ xs: 2 }}>Growth</Grid>
                        <Grid size={{ xs: 2 }}>Future PAT</Grid>
                        <Grid size={{ xs: 2 }}>Future MCap</Grid>
                        <Grid size={{ xs: 2 }}>PV MCap</Grid>
                        <Grid size={{ xs: 2 }}>Upside</Grid>
                    </Grid>
                    {scenarios.map((row) => (
                        <Grid
                            key={row.label}
                            container
                            alignItems="center"
                            sx={{ py: 1.2, borderTop: '1px solid #f1f5f9', fontSize: 14 }}
                        >
                            <Grid size={{ xs: 2 }}>
                                <Chip
                                    size="small"
                                    color={row.label === 'Bull' ? 'success' : row.label === 'Bear' ? 'error' : 'default'}
                                    label={row.label}
                                />
                            </Grid>
                            <Grid size={{ xs: 2 }}>{formatNumber(row.growthPct, 2)}%</Grid>
                            <Grid size={{ xs: 2 }}>{formatCr(row.futurePatCr)}</Grid>
                            <Grid size={{ xs: 2 }}>{formatCr(row.futureMarketCapCr)}</Grid>
                            <Grid size={{ xs: 2 }}>{formatCr(row.presentValueCr)}</Grid>
                            <Grid
                                size={{ xs: 2 }}
                                sx={{
                                    color: row.upsidePct != null && row.upsidePct >= 0 ? '#15803d' : '#b91c1c',
                                    fontWeight: 700,
                                }}
                            >
                                {row.upsidePct == null ? 'N/A' : `${formatNumber(row.upsidePct, 2)}%`}
                            </Grid>
                        </Grid>
                    ))}
                </Box>
            </Paper>

            <Paper variant="outlined" sx={{ mt: 2.5, borderRadius: 2, overflow: 'hidden' }}>
                <Box sx={{ p: 2, borderBottom: '1px solid #e5e7eb', bgcolor: '#fffaf5' }}>
                    <Stack direction="row" alignItems="center" spacing={1}>
                        <Typography variant="subtitle1" fontWeight={700}>EV / EBITDA Scenario Calculator</Typography>
                        <Chip size="small" label="Bull / Base / Bear" color="secondary" variant="outlined" />
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                        Scenario model : project future EBITDA, apply EV/EBITDA, adjust for cash/debt.
                    </Typography>
                </Box>

                <Box sx={{ p: 2 }}>
                    <Grid container spacing={2} sx={{ mb: 2 }}>
                        <Grid size={{ xs: 12, sm: 4, md: 3 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Base Revenue (INR Cr)"
                                type="number"
                                value={baseRevenueCr}
                                onChange={(e) => setBaseRevenueCr(clamp(safeNumber(e.target.value), 0, 1_000_000_000))}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, sm: 4, md: 3 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Base EBITDA (INR Cr)"
                                type="number"
                                value={baseEbitdaCr}
                                onChange={(e) => setBaseEbitdaCr(clamp(safeNumber(e.target.value), 0, 1_000_000_000))}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, sm: 4, md: 3 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Exit Year"
                                type="number"
                                value={evExitYear}
                                onChange={(e) => setEvExitYear(clamp(safeNumber(e.target.value), 1, 25))}
                            />
                        </Grid>
                        <Grid size={{ xs: 12, sm: 4, md: 3 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Discount Rate (%)"
                                type="number"
                                value={discountRate}
                                onChange={(e) => setDiscountRate(clamp(safeNumber(e.target.value), 1, 40))}
                            />
                        </Grid>
                    </Grid>

                    <Box sx={{ overflowX: 'auto' }}>
                        <Box sx={{ minWidth: 980 }}>
                            <Box
                                sx={{
                                    display: 'grid',
                                    gridTemplateColumns: '140px repeat(5, minmax(140px, 1fr))',
                                    gap: 1,
                                    fontWeight: 700,
                                    fontSize: 13,
                                    color: '#334155',
                                    pb: 1,
                                }}
                            >
                                <Box>Scenario</Box>
                                <Box>Revenue Growth %</Box>
                                <Box>EBITDA Growth %</Box>
                                <Box>EV/EBITDA</Box>
                                <Box>Cash (INR Cr)</Box>
                                <Box>Debt (INR Cr)</Box>
                            </Box>

                            {evScenarios.map((scenario, index) => (
                                <Box
                                    key={scenario.label}
                                    sx={{
                                        display: 'grid',
                                        gridTemplateColumns: '140px repeat(5, minmax(140px, 1fr))',
                                        gap: 1,
                                        py: 1,
                                        borderTop: '1px solid #f1f5f9',
                                        alignItems: 'center',
                                    }}
                                >
                                    <Box>
                                        <Chip
                                            size="small"
                                            label={scenario.label}
                                            color={scenario.label === 'Bull' ? 'success' : scenario.label === 'Bear' ? 'error' : 'default'}
                                        />
                                    </Box>
                                    <TextField
                                        size="small"
                                        type="number"
                                        value={scenario.revenueGrowthPct}
                                        onChange={(e) => updateEvScenario(index, 'revenueGrowthPct', safeNumber(e.target.value))}
                                    />
                                    <TextField
                                        size="small"
                                        type="number"
                                        value={scenario.ebitdaGrowthPct}
                                        onChange={(e) => updateEvScenario(index, 'ebitdaGrowthPct', safeNumber(e.target.value))}
                                    />
                                    <TextField
                                        size="small"
                                        type="number"
                                        value={scenario.evToEbitda}
                                        onChange={(e) => updateEvScenario(index, 'evToEbitda', safeNumber(e.target.value))}
                                    />
                                    <TextField
                                        size="small"
                                        type="number"
                                        value={scenario.cashCr}
                                        onChange={(e) => updateEvScenario(index, 'cashCr', safeNumber(e.target.value))}
                                    />
                                    <TextField
                                        size="small"
                                        type="number"
                                        value={scenario.debtCr}
                                        onChange={(e) => updateEvScenario(index, 'debtCr', safeNumber(e.target.value))}
                                    />
                                </Box>
                            ))}
                        </Box>
                    </Box>
                </Box>
            </Paper>

            {baseEbitdaCr > baseRevenueCr && (
                <Alert severity="warning" sx={{ mt: 2.5 }}>
                    Base EBITDA is higher than base revenue. Please review the baseline assumptions.
                </Alert>
            )}

            <Paper variant="outlined" sx={{ mt: 2.5, borderRadius: 2, overflow: 'hidden' }}>
                <Box sx={{ p: 2, borderBottom: '1px solid #e5e7eb', bgcolor: '#f8fafc' }}>
                    <Typography variant="subtitle1" fontWeight={700}>EV / EBITDA Output</Typography>
                    <Typography variant="body2" color="text.secondary">
                        Future value and present value per scenario, benchmarked to current market cap.
                    </Typography>
                </Box>
                <Box sx={{ p: 2, overflowX: 'auto' }}>
                    <Box sx={{ minWidth: 1180 }}>
                        <Box
                            sx={{
                                display: 'grid',
                                gridTemplateColumns: '120px repeat(7, minmax(130px, 1fr))',
                                gap: 1,
                                fontWeight: 700,
                                fontSize: 13,
                                color: '#334155',
                                pb: 1,
                            }}
                        >
                            <Box>Case</Box>
                            <Box>Future Revenue</Box>
                            <Box>Future EBITDA</Box>
                            <Box>EBITDA Margin</Box>
                            <Box>Enterprise Value</Box>
                            <Box>Equity Value</Box>
                            <Box>PV (INR Cr)</Box>
                            <Box>Upside</Box>
                        </Box>

                        {evScenarioResults.map((row) => (
                            <Box
                                key={row.label}
                                sx={{
                                    display: 'grid',
                                    gridTemplateColumns: '120px repeat(7, minmax(130px, 1fr))',
                                    gap: 1,
                                    py: 1.2,
                                    borderTop: '1px solid #f1f5f9',
                                    alignItems: 'center',
                                    fontSize: 14,
                                }}
                            >
                                <Box>
                                    <Chip
                                        size="small"
                                        label={row.label}
                                        color={row.label === 'Bull' ? 'success' : row.label === 'Bear' ? 'error' : 'default'}
                                    />
                                </Box>
                                <Box>{formatCr(row.futureRevenueCr)}</Box>
                                <Box>{formatCr(row.futureEbitdaCr)}</Box>
                                <Box>{row.ebitdaMarginPct == null ? 'N/A' : `${formatNumber(row.ebitdaMarginPct, 2)}%`}</Box>
                                <Box>{formatCr(row.enterpriseValueCr)}</Box>
                                <Box>{formatCr(row.equityValueCr)}</Box>
                                <Box>{formatCr(row.presentValueCr)}</Box>
                                <Box
                                    sx={{
                                        color: row.upsidePct != null && row.upsidePct >= 0 ? '#15803d' : '#b91c1c',
                                        fontWeight: 700,
                                    }}
                                >
                                    {row.upsidePct == null ? 'N/A' : `${formatNumber(row.upsidePct, 2)}%`}
                                </Box>
                            </Box>
                        ))}
                    </Box>
                </Box>
            </Paper>
        </Box>
    );
};

export default CalculatorTab;
