import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
    palette: {
        mode: 'light',
        primary: {
            main: '#6366F1', // Indigo
            light: '#818CF8',
            dark: '#4F46E5',
        },
        secondary: {
            main: '#F59E0B', // Orange
            light: '#FBBF24',
            dark: '#D97706',
        },
        background: {
            default: '#F3F4F6', // Light Gray
            paper: '#FFFFFF',
        },
        text: {
            primary: '#1F2937',
            secondary: '#6B7280',
        },
    },
    typography: {
        fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif',
        h1: { fontSize: '2rem', fontWeight: 700 },
        h2: { fontSize: '1.5rem', fontWeight: 600 },
        h3: { fontSize: '1.25rem', fontWeight: 600 },
        body1: { fontSize: '1rem', lineHeight: 1.5 },
        button: { textTransform: 'none', fontWeight: 600 },
    },
    shape: {
        borderRadius: 12,
    },
    components: {
        MuiButton: {
            styleOverrides: {
                root: {
                    borderRadius: '8px',
                    boxShadow: 'none',
                    '&:hover': {
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
                    },
                },
            },
        },
        MuiPaper: {
            styleOverrides: {
                rounded: {
                    borderRadius: '16px',
                },
                elevation1: {
                    boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
                },
            },
        },
        MuiSlider: {
            styleOverrides: {
                root: {
                    color: '#6366F1',
                },
                thumb: {
                    backgroundColor: '#6366F1',
                    border: '3px solid #fff',
                    boxShadow: '0 2px 8px rgba(99,102,241,0.32)',
                    width: 20,
                    height: 20,
                    '&:hover': {
                        boxShadow: '0 0 0 8px rgba(99,102,241,0.16)',
                    },
                },
                track: {
                    backgroundColor: '#6366F1',
                },
                rail: {
                    opacity: 0.3,
                    backgroundColor: '#818CF8',
                },
            },
        },
    },
});
