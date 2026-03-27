import { useEffect } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { theme } from './theme';
import { MainLayout } from './layouts/MainLayout';
import { Dashboard } from './components/Dashboard/Dashboard';

import { useAppStore } from './store/useAppStore';
import { AIStudio } from './components/Sidebar/AIStudio/AIStudio';

function App() {
  const { currentView, setView, checkHealth } = useAppStore();

  useEffect(() => {
    checkHealth();
    const interval = setInterval(checkHealth, 30000); // Check every 30s
    return () => clearInterval(interval);
  }, [checkHealth]);

  return (
    <ThemeProvider theme={theme}>
      <MainLayout>
        {currentView === 'ai_studio' ? (
          <AIStudio onClose={() => setView('dashboard')} />
        ) : (
          <Dashboard />
        )}
      </MainLayout>
    </ThemeProvider>
  );
}

export default App;
