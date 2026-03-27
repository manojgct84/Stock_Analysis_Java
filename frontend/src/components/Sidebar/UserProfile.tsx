import { Box, Typography, Slider, Tooltip, Chip, styled } from '@mui/material';
import { HelpCircle } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

const SectionHeader = styled(Box)(({ theme }) => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing(1.5),
}));

const ValueBadge = styled(Chip)<{ bgcolor?: string }>(({ theme, bgcolor }) => ({
    backgroundColor: bgcolor || '#7C3AED',
    color: '#fff',
    fontWeight: 700,
    fontSize: '0.85rem',
    height: 28,
    borderRadius: 6,
    marginLeft: theme.spacing(1),
    '& .MuiChip-label': { paddingLeft: 8, paddingRight: 8 }
}));

const StyledSlider = styled(Slider)({
    height: 8,
    '& .MuiSlider-thumb': {
        height: 24,
        width: 24,
        backgroundColor: '#fff',
        border: '2px solid currentColor',
        '&:focus, &:hover, &.Mui-active, &.Mui-focusVisible': {
            boxShadow: 'inherit',
        },
        '&:before': { display: 'none' },
    },
    '& .MuiSlider-track': {
        border: 'none',
    },
    '& .MuiSlider-rail': {
        opacity: 0.3,
        backgroundColor: '#bfbfbf',
    },
});

export const UserProfile = () => {
    const { riskAppetite, setRiskAppetite, targetCAGR, setTargetCAGR, horizonYears, setHorizonYears } = useAppStore();

    const handleRiskChange = (_: Event, newValue: number | number[]) => {
        const val = newValue as number;
        if (val <= 25) setRiskAppetite('Low');
        else if (val <= 75) setRiskAppetite('Medium');
        else setRiskAppetite('High');
    };

    const getRiskValue = () => {
        switch (riskAppetite) {
            case 'Low': return 0;
            case 'Medium': return 50;
            case 'High': return 100;
        }
    };

    return (
        <Box sx={{ px: 0, py: 1 }}>
            {/* Risk Appetite */}
            <Box sx={{ mb: 5 }}>
                <SectionHeader>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <Typography variant="subtitle1" fontWeight={500}>Risk Appetite</Typography>
                        <ValueBadge label={riskAppetite} bgcolor="#7C3AED" />
                    </Box>
                    <Tooltip title="Low: Stable blue chips | Medium: Quality growth | High: Aggressive growth">
                        <HelpCircle size={18} color="#9CA3AF" style={{ cursor: 'help' }} />
                    </Tooltip>
                </SectionHeader>
                <Slider
                    value={getRiskValue()}
                    onChange={handleRiskChange}
                    min={0} max={100}
                    step={null}
                    marks={[
                        { value: 0, label: '' },
                        { value: 50, label: '' },
                        { value: 100, label: '' },
                    ]}
                    sx={{
                        height: 8,
                        color: '#7C3AED',
                        '& .MuiSlider-rail': {
                            background: 'linear-gradient(90deg, #EA580C 0%, #F59E0B 50%, #10B981 100%)',
                            opacity: 1,
                        },
                        '& .MuiSlider-track': { display: 'none' },
                        '& .MuiSlider-thumb': {
                            height: 24, width: 24,
                            bgcolor: '#7C3AED', border: '4px solid white',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                        }
                    }}
                />
            </Box>

            {/* Target CAGR */}
            <Box sx={{ mb: 5 }}>
                <SectionHeader>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <Typography variant="subtitle1" fontWeight={500}>Target CAGR %</Typography>
                        <ValueBadge label={`${targetCAGR}%`} bgcolor="#7C3AED" />
                    </Box>
                    <Tooltip title="Your expected annual return">
                        <HelpCircle size={18} color="#9CA3AF" />
                    </Tooltip>
                </SectionHeader>
                <StyledSlider
                    value={targetCAGR}
                    onChange={(_, val) => setTargetCAGR(val as number)}
                    min={5} max={50}
                    valueLabelDisplay="auto"
                    sx={{
                        color: '#7C3AED',
                        '& .MuiSlider-thumb': { bgcolor: '#7C3AED', border: '4px solid white', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }
                    }}
                />
            </Box>

            {/* Horizon */}
            <Box sx={{ mb: 2 }}>
                <SectionHeader>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <Typography variant="subtitle1" fontWeight={500}>Horizon (Years)</Typography>
                        <ValueBadge label={horizonYears} bgcolor="#7C3AED" />
                    </Box>
                    <Tooltip title="How long you plan to hold">
                        <HelpCircle size={18} color="#9CA3AF" />
                    </Tooltip>
                </SectionHeader>
                <StyledSlider
                    value={horizonYears}
                    onChange={(_, val) => setHorizonYears(val as number)}
                    min={1} max={40}
                    valueLabelDisplay="auto"
                    sx={{
                        color: '#7C3AED',
                        '& .MuiSlider-thumb': { bgcolor: '#7C3AED', border: '4px solid white', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }
                    }}
                />
            </Box>
        </Box>
    );
};
