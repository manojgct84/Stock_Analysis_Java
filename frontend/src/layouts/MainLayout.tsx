import { Box, CssBaseline, Drawer, Typography, useMediaQuery, useTheme } from '@mui/material';
import { Sidebar } from '../components/Sidebar/Sidebar';
import { useState, useCallback, useEffect } from 'react';
import type { ReactNode } from 'react';

const MIN_DRAWER_WIDTH = 240;
const MAX_DRAWER_WIDTH = 600;
const DEFAULT_DRAWER_WIDTH = 280;
const BOTTOM_STATS_BAR_HEIGHT = 64;

export const MainLayout = ({ children }: { children: ReactNode }) => {
    const theme = useTheme();
    const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
    const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_DRAWER_WIDTH);
    const [isResizing, setIsResizing] = useState(false);

    const startResizing = useCallback(() => {
        setIsResizing(true);
    }, []);

    const stopResizing = useCallback(() => {
        setIsResizing(false);
    }, []);

    const resize = useCallback(
        (mouseMoveEvent: MouseEvent) => {
            if (isResizing) {
                const newWidth = mouseMoveEvent.clientX;
                if (newWidth >= MIN_DRAWER_WIDTH && newWidth <= MAX_DRAWER_WIDTH) {
                    setSidebarWidth(newWidth);
                }
            }
        },
        [isResizing]
    );

    useEffect(() => {
        if (isResizing) {
            document.body.style.userSelect = 'none';
            document.body.style.cursor = 'col-resize';
        } else {
            document.body.style.userSelect = '';
            document.body.style.cursor = '';
        }

        window.addEventListener("mousemove", resize);
        window.addEventListener("mouseup", stopResizing);
        return () => {
            window.removeEventListener("mousemove", resize);
            window.removeEventListener("mouseup", stopResizing);
        };
    }, [isResizing, resize, stopResizing]);

    return (
        <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
            <CssBaseline />

            {/* Sidebar (Permanent on Desktop, Temporary on Mobile - TODO) */}
            <Drawer
                variant={isDesktop ? "permanent" : "temporary"}
                sx={{
                    width: sidebarWidth,
                    flexShrink: 0,
                    '& .MuiDrawer-paper': {
                        width: sidebarWidth,
                        boxSizing: 'border-box',
                        borderRight: '1px solid rgba(0,0,0,0.08)',
                        bgcolor: 'background.paper',
                        overflowX: 'hidden',
                        transition: isResizing ? 'none' : 'width 0.2s ease', // Smooth transition when not resizing
                    },
                }}
                open={true} // Always open for now on desktop
            >
                <Sidebar />

                {/* Resize Handle */}
                <Box
                    onMouseDown={startResizing}
                    sx={{
                        position: 'absolute',
                        top: 0,
                        right: 0,
                        width: 5,
                        height: '100%',
                        cursor: 'col-resize',
                        zIndex: 1200,
                        bgcolor: isResizing ? 'primary.main' : 'transparent',
                        transition: 'background-color 0.2s',
                        '&:hover': {
                            bgcolor: 'rgba(99, 102, 241, 0.3)', // Indigo hint on hover
                        }
                    }}
                />
            </Drawer>

            {/* Main Content */}
            <Box component="main" sx={{
                flexGrow: 1,
                p: 3,
                pb: `calc(${BOTTOM_STATS_BAR_HEIGHT}px + 20px)`,
                width: { sm: `calc(100% - ${sidebarWidth}px)` },
                transition: isResizing ? 'none' : 'width 0.2s ease',
                ml: { sm: `${sidebarWidth}px` } // Offset main content by sidebar width
            }}>
                {children}
            </Box>

            {/* Bottom Stats Bar */}
            <Box
                sx={{
                    position: 'fixed',
                    bottom: 0,
                    left: { xs: 0, sm: `${sidebarWidth}px` },
                    width: { xs: '100%', sm: `calc(100% - ${sidebarWidth}px)` },
                    height: `${BOTTOM_STATS_BAR_HEIGHT}px`,
                    borderTop: '1px solid rgba(0,0,0,0.08)',
                    bgcolor: 'rgba(255,255,255,0.96)',
                    backdropFilter: 'blur(6px)',
                    zIndex: 1200,
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: { xs: 2.5, md: 5 },
                    px: 2,
                    boxSizing: 'border-box',
                }}
            >
                <Box sx={{ textAlign: 'center', minWidth: 86 }}>
                    <Typography sx={{ fontSize: { xs: 20, md: 24 }, lineHeight: 1.1, fontWeight: 800 }}>2232</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: 1, fontWeight: 700 }}>STOCKS</Typography>
                </Box>
                <Box sx={{ width: 1, height: 26, bgcolor: 'rgba(0,0,0,0.12)' }} />
                <Box sx={{ textAlign: 'center', minWidth: 86 }}>
                    <Typography sx={{ fontSize: { xs: 20, md: 24 }, lineHeight: 1.1, fontWeight: 800 }}>v1.0</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: 1, fontWeight: 700 }}>AI ENGINE</Typography>
                </Box>
                <Box sx={{ width: 1, height: 26, bgcolor: 'rgba(0,0,0,0.12)' }} />
                <Box sx={{ textAlign: 'center', minWidth: 86 }}>
                    <Typography sx={{ fontSize: { xs: 20, md: 24 }, lineHeight: 1.1, fontWeight: 800 }}>7</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: 1, fontWeight: 700 }}>DIMENSIONS</Typography>
                </Box>
            </Box>
        </Box>
    );
};
