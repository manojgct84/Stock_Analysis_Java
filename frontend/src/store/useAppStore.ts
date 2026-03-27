import { create } from 'zustand';
import type { AnalysisResult } from '../types';

interface GlobalState {
    currentStock: string;
    setCurrentStock: (symbol: string) => void;
    analysisResult: AnalysisResult | null;
    setAnalysisResult: (result: AnalysisResult | null) => void;
    currentView: 'dashboard' | 'ai_studio';
    setView: (view: 'dashboard' | 'ai_studio') => void;
    mlEnabled: boolean;
    setMlEnabled: (enabled: boolean) => void;
}

interface UserProfileState {
    riskAppetite: 'Low' | 'Medium' | 'High';
    targetCAGR: number;
    horizonYears: number;
    setRiskAppetite: (risk: 'Low' | 'Medium' | 'High') => void;
    setTargetCAGR: (cagr: number) => void;
    setHorizonYears: (years: number) => void;
}

interface DiscoveryFiltersState {
    marketCap: string;
    minPrice: number;
    maxPrice: number;
    setMarketCap: (cap: string) => void;
    setPriceRange: (min: number, max: number) => void;
}

// Duplicate GlobalState removed.

interface HealthState {
    health: any;
    loading: boolean;
    error: string | null;
    successMessage: string | null;
    setHealth: (health: any) => void;
    setLoading: (loading: boolean) => void;
    setError: (error: string | null) => void;
    setSuccessMessage: (msg: string | null) => void;
    checkHealth: () => Promise<void>;
}

interface AppState extends UserProfileState, DiscoveryFiltersState, GlobalState, HealthState { }

export const useAppStore = create<AppState>((set) => ({
    // Global State
    currentStock: 'RELIANCE',
    setCurrentStock: (symbol) => set({ currentStock: symbol }),

    analysisResult: null,
    setAnalysisResult: (result) => set({ analysisResult: result }),

    // Navigation
    currentView: 'dashboard',
    setView: (view) => set({ currentView: view }),

    // User Profile Defaults
    riskAppetite: 'Medium',
    targetCAGR: 15,
    horizonYears: 5,
    setRiskAppetite: (risk) => set({ riskAppetite: risk }),
    setTargetCAGR: (cagr) => set({ targetCAGR: cagr }),
    setHorizonYears: (years) => set({ horizonYears: years }),

    // Discovery Filters Defaults
    marketCap: 'Any',
    minPrice: 1,
    maxPrice: 10000,
    setMarketCap: (cap) => set({ marketCap: cap }),
    setPriceRange: (min, max) => set({ minPrice: min, maxPrice: max }),

    // ML Settings
    mlEnabled: false,
    setMlEnabled: (enabled: boolean) => set({ mlEnabled: enabled }),

    // System Health & ML Status
    health: null,
    loading: false,
    error: null,
    successMessage: null,
    setHealth: (health) => set({ health }),
    setLoading: (loading) => set({ loading }),
    setError: (error) => set({ error }),
    setSuccessMessage: (msg) => set({ successMessage: msg }),

    checkHealth: async () => {
        try {
            const { api } = await import('../api/client');
            const health = await api.getSystemHealth();
            // Clear stale connectivity errors after any successful health response.
            set({ health, error: null });
        } catch (error) {
            console.error("Failed to check system health:", error);
            set({ error: "Failed to connect to backend system." });
        }
    }
}));
