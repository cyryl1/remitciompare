import apiClient from './client';
import type { RateResult } from './rates';

export interface ComparisonRecord {
  id: string;
  sendAmount: number;
  sendCurrency: string;
  receiveCurrency: string;
  results: RateResult[];
  selectedProvider?: string;
  createdAt: string;
}

/** Matches the backend's SaveComparisonDto (unknown fields are rejected). */
export interface SaveComparisonPayload {
  sendAmount: number;
  sendCurrency: string;
  receiveCurrency: string;
  priority?: 'MOST_RECEIVED' | 'FASTEST' | 'LOWEST_COST';
  results: {
    providerSlug: string;
    providerName: string;
    status: 'SUCCESS' | 'FAILED' | 'TIMEOUT';
    exchangeRate: number;
    fee: number;
    receiveAmount: number;
    deliveryTime?: string;
    paymentMethod?: string;
    isBestValue?: boolean;
  }[];
}

export interface ComparisonHistoryParams {
  page?: number;
  limit?: number;
}

export const comparisonApi = {
  history: (params?: ComparisonHistoryParams) =>
    apiClient
      .get<{ data: ComparisonRecord[]; total: number }>('/comparison/history', { params })
      .then((r) => r.data),

  get: (id: string) =>
    apiClient.get<ComparisonRecord>(`/comparison/${id}`).then((r) => r.data),

  save: (payload: SaveComparisonPayload) => apiClient.post<ComparisonRecord>('/comparison', payload).then((r) => r.data),
};
