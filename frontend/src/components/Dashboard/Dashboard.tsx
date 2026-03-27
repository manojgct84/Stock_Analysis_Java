import { Box, Container } from '@mui/material';
import { HeroSection } from './HeroSection';
import { MetricsGrid } from './MetricsGrid';
import { StepsCards } from './StepsCards';
import { FeaturesGrid } from './FeaturesGrid';
import DeepAnalysis from '../analysis/DeepAnalysis';
import { useAppStore } from '../../store/useAppStore';

export const Dashboard = () => {
    const { analysisResult } = useAppStore();

    return (
        <Box sx={{ pb: 8 }}>
            <HeroSection />
            <Container maxWidth={false}>
                {!analysisResult && <StepsCards />}
                {analysisResult && (
                    <>
                        <DeepAnalysis analysis={analysisResult} />
                        <Box sx={{ mt: 8 }}>
                            <MetricsGrid />
                        </Box>
                    </>
                )}
                <Box sx={{ mt: 8 }}>
                    <FeaturesGrid />
                </Box>
            </Container>
        </Box>
    );
};
