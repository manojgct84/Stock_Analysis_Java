import axios from 'axios';
import type { GlobalIndicesResponse, MarketIndexOption, Stock } from './types';
import type { AnalysisResult, UserProfile } from '../types';

const resolveApiBaseUrl = (): string => {
    const configured = import.meta.env.VITE_API_BASE_URL;
    if (configured && configured.trim().length > 0) {
        return configured.trim();
    }

    if (typeof window !== 'undefined') {
        const host = window.location.hostname || '127.0.0.1';
        const protocol = window.location.protocol || 'http:';
        return `${protocol}//${host}:8080/api`;
    }

    return 'http://127.0.0.1:8080/api';
};

const API_BASE_URL = resolveApiBaseUrl();

const client = axios.create({
    baseURL: API_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
    },
});

export const api = {
    searchStocks: async (query: string, marketCap: string = 'Any'): Promise<Stock[]> => {
        const response = await client.get<Stock[]>(`/market-data/search`, { params: { query, marketCap } });
        return response.data;
    },

    searchEtfs: async (query: string): Promise<Stock[]> => {
        const response = await client.get<Stock[]>(`/market-data/etfs`, { params: { query } });
        return response.data;
    },

    analyzeStock: async (
        symbol: string,
        profile?: Partial<UserProfile>,
        includeML: boolean = false
    ): Promise<AnalysisResult> => {
        const response = await client.get<AnalysisResult>(`/analysis/${symbol}`, {
            params: { ...(profile ?? {}), includeML }
        });
        return response.data;
    },

    getAnalysis: async (symbol: string, params: any = {}): Promise<AnalysisResult> => {
        const query = new URLSearchParams(params).toString();
        const response = await axios.get(`${API_BASE_URL}/analysis/${symbol}?${query}`);
        return response.data;
    },

    getFundamentals: async (symbol: string): Promise<any> => {
        const response = await axios.get(`${API_BASE_URL}/analysis/${symbol}/fundamentals`);
        return response.data;
    },

    getIndicators: async (symbol: string): Promise<any> => {
        const response = await axios.get(`${API_BASE_URL}/analysis/${symbol}/indicators`);
        return response.data;
    },

    getSystemHealth: async (): Promise<any> => {
        const response = await client.get('/health');
        return response.data;
    },

    getStockHistory: async (symbol: string, years: number = 1): Promise<any[]> => {
        const response = await axios.get(`${API_BASE_URL}/market-data/history`, {
            params: { symbol, years }
        });
        return response.data;
    },

    getGlobalIndices: async (): Promise<GlobalIndicesResponse> => {
        const response = await client.get<GlobalIndicesResponse>('/market-data/indices');
        return response.data;
    },

    getAvailableIndices: async (): Promise<MarketIndexOption[]> => {
        const response = await client.get<MarketIndexOption[]>('/market-data/available-indices');
        return response.data;
    },

    initMlModels: async (config: any = {}): Promise<any> => {
        const response = await client.post('/ml/init', config);
        return response.data;
    },

    uploadCustomModel: async (file: File): Promise<any> => {
        const formData = new FormData();
        formData.append('file', file);
        try {
            const response = await client.post('/custom-model/upload-model', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            return response.data;
        } catch (error) {
            console.error('Error uploading custom model:', error);
            throw error;
        }
    },

    uploadCustomData: async (file: File): Promise<any> => {
        const formData = new FormData();
        formData.append('file', file);
        try {
            const response = await client.post('/custom-model/upload-data', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            return response.data;
        } catch (error) {
            console.error('Error uploading custom data:', error);
            throw error;
        }
    },

    trainCustomModel: async (config: any): Promise<any> => {
        const response = await client.post('/custom-model/train', config);
        return response.data;
    },

    getCustomModelStatus: async (): Promise<any> => {
        const response = await client.get('/custom-model/status');
        return response.data;
    },

    getAvailableModels: async (): Promise<any[]> => {
        const response = await client.get('/ml/available-models');
        if (response.data && Array.isArray(response.data.models)) {
            return response.data.models;
        }
        if (Array.isArray(response.data)) {
            return response.data;
        }
        if (response.data?.status === 'error') {
            throw new Error(response.data?.message || 'ML service unavailable');
        }
        throw new Error('Unexpected response structure from /ml/available-models');
    },

    downloadModel: async (modelId: string): Promise<any> => {
        try {
            const response = await client.post('/ml/download-model', { model_id: modelId });
            return response.data;
        } catch (error) {
            console.error(`Error downloading model ${modelId}:`, error);
            throw error;
        }
    },

    cancelDownload: async (modelId: string): Promise<any> => {
        try {
            const response = await client.post('/ml/cancel-download', { model_id: modelId });
            return response.data;
        } catch (error) {
            console.error(`Error cancelling download for ${modelId}:`, error);
            throw error;
        }
    }
};
