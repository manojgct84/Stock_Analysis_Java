import React, { useState } from 'react';
import { Box, Tabs, Tab, Paper } from '@mui/material';
import { useMediaQuery, useTheme } from '@mui/material';
import OverviewTab from './OverviewTab';
import TechnicalIndicators from './TechnicalIndicators';
import Fundamentals from './Fundamentals';
import CalculatorTab from './CalculatorTab';
import BuffettTab from './BuffettTab';
import MLInsightTab from './MLInsightTab';
import WhyNotTab from './WhyNotTab';
import { ChartsContainer } from '../Dashboard/ChartsContainer';
import TimeTravelTab from './TimeTravelTab';
import ScenariosTab from './ScenariosTab';
import PerformanceTab from './PerformanceTab';
import type { AnalysisResult } from '../../types';

interface DeepAnalysisProps {
    analysis: AnalysisResult;
}

const DeepAnalysis: React.FC<DeepAnalysisProps> = ({ analysis }) => {
    const [statsTab, setStatsTab] = useState(0);
    const analyzedProfile = analysis.user_profile ?? analysis.userProfile;
    const theme = useTheme();
    const useFullWidthTabs = useMediaQuery(theme.breakpoints.up('lg'));

    const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
        setStatsTab(newValue);
    };

    return (
        <Box sx={{ mt: 4 }}>
            <Paper elevation={0} sx={{ border: '1px solid #e0e0e0', borderRadius: 3, overflow: 'hidden' }}>
                <Box sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: '#fafafa' }}>
                    <Tabs
                        value={statsTab}
                        onChange={handleTabChange}
                        variant={useFullWidthTabs ? 'fullWidth' : 'scrollable'}
                        scrollButtons={useFullWidthTabs ? false : 'auto'}
                        allowScrollButtonsMobile={!useFullWidthTabs}
                        sx={{
                            '& .MuiTab-root': {
                                textTransform: 'none',
                                fontWeight: 600,
                                minHeight: 56,
                                minWidth: 0,
                                px: useFullWidthTabs ? 1 : 2,
                                fontSize: useFullWidthTabs ? '0.86rem' : '0.95rem',
                                lineHeight: 1.15,
                                whiteSpace: 'normal',
                            },
                            '& .Mui-selected': { color: 'primary.main' }
                        }}
                    >
                        <Tab label="Overview" />
                        <Tab label="Technical Indicators" />
                        <Tab label="Fundamentals" />
                        <Tab label="Calculator" />
                        <Tab label="Buffett's Checklist" />
                        <Tab label="ML Insights" />
                        <Tab label="Why NOT to Buy" />
                        <Tab label="Charts" />
                        <Tab label="Time Travel" />
                        <Tab label="Scenarios" />
                        <Tab label="BackTesting" />
                    </Tabs>
                </Box>

                <Box sx={{ p: 3, minHeight: 400 }}>
                    {statsTab === 0 && <OverviewTab analysis={analysis} />}
                    {statsTab === 1 && <TechnicalIndicators symbol={analysis.symbol} />}
                    {statsTab === 2 && <Fundamentals symbol={analysis.symbol} />}
                    {statsTab === 3 && <CalculatorTab analysis={analysis} />}
                    {statsTab === 4 && <BuffettTab analysis={analysis} />}
                    {statsTab === 5 && <MLInsightTab analysis={analysis} />}
                    {statsTab === 6 && <WhyNotTab analysis={analysis} />}
                    {statsTab === 7 && <ChartsContainer symbol={analysis.symbol} />}
                    {statsTab === 8 && <TimeTravelTab symbol={analysis.symbol} />}
                    {statsTab === 9 && <ScenariosTab analysis={analysis} />}
                    {statsTab === 10 && (
                        <PerformanceTab
                            symbol={analysis.symbol}
                            stockInfo={analysis.stock_info}
                            priceHistory={analysis.price_history || []}
                            financials={analysis.financial}
                            userProfile={{
                                risk_appetite: (analyzedProfile?.riskAppetite || "medium").toString().toLowerCase(),
                                expected_return: Number(analyzedProfile?.expectedReturn ?? 15),
                                holding_period: Number(analyzedProfile?.holdingPeriod ?? 5),
                                market_cap_preference: analyzedProfile?.marketCapPreference ?? "Any",
                            }}
                        />
                    )}
                </Box>
            </Paper>
        </Box>
    );
};

export default DeepAnalysis;
