import { useState } from 'react';
import { Box, Tabs, Tab, IconButton, Typography, Button } from '@mui/material';
import { X, Activity, Cpu, FlaskConical, Rocket } from 'lucide-react';
import { Overview } from './Overview';
import { ModelManager } from './ModelManager';
import { TrainingLab } from './TrainingLab';
import { AIStudioWizard } from './AIStudioWizard';

interface AIStudioProps {
    onClose: () => void;
    mode?: 'page' | 'modal';
}

export const AIStudio: React.FC<AIStudioProps> = ({ onClose, mode = 'page' }) => {
    const [tab, setTab] = useState(0);
    const [showWizard, setShowWizard] = useState(false);

    if (showWizard) {
        return <AIStudioWizard onCancel={() => setShowWizard(false)} />;
    }

    return (
        <Box
            sx={{
                height: mode === 'modal' ? '86vh' : 'calc(100vh - 48px)',
                maxHeight: mode === 'modal' ? 900 : 'none',
                display: 'flex',
                flexDirection: 'column',
                bgcolor: 'background.default',
                mx: mode === 'modal' ? 0 : -3,
                my: mode === 'modal' ? 0 : -3
            }}
        >
            {/* Header */}
            <Box sx={{
                p: 2,
                borderBottom: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                bgcolor: 'background.paper'
            }}>
                <Box display="flex" alignItems="center" gap={1.5}>
                    <Cpu size={24} color="#7C3AED" />
                    <Box>
                        <Typography variant="h6" fontWeight={700}>AI Studio</Typography>
                        <Typography variant="caption" color="text.secondary">Model Management & Training</Typography>
                    </Box>
                </Box>
                <Box display="flex" gap={1}>
                    <Button
                        variant="contained"
                        size="small"
                        startIcon={<Rocket size={16} />}
                        onClick={() => setShowWizard(true)}
                        sx={{ textTransform: 'none', borderRadius: 2 }}
                    >
                        New Training
                    </Button>
                    <IconButton onClick={onClose} size="small">
                        <X size={20} />
                    </IconButton>
                </Box>
            </Box>

            {/* Navigation */}
            <Tabs
                value={tab}
                onChange={(_, v) => setTab(v)}
                variant="fullWidth"
                sx={{ borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}
                indicatorColor="secondary"
                textColor="secondary"
            >
                <Tab icon={<Activity size={18} />} label="Overview" iconPosition="start" />
                <Tab icon={<Cpu size={18} />} label="Models" iconPosition="start" />
                <Tab icon={<FlaskConical size={18} />} label="Training Lab" iconPosition="start" />
            </Tabs>

            {/* Content Area */}
            <Box sx={{ flex: 1, overflow: 'auto', p: 0 }}>
                {tab === 0 && <Overview onChangeTab={setTab} />}
                {tab === 1 && <ModelManager />}
                {tab === 2 && <TrainingLab />}
            </Box>
        </Box>
    );
};
