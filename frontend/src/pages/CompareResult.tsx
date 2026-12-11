import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Filter, AlertCircle, Edit2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PageSpinner } from '@/components/ui/Spinner';
import { RateRow } from '@/components/providers/RateRow';
import { PageWrapper } from '@/components/layout/PageWrapper';
import { useCompareStore } from '@/store/compareStore';
import { useCompareRates } from '@/hooks/useRates';
import { useSaveComparison } from '@/hooks/useComparison';
import { formatRate } from '@/lib/utils';

type SortOption = 'value' | 'speed' | 'fee';

import { CURRENCY_TO_COUNTRY } from '@/lib/currencies';

export default function CompareResult() {
  const navigate = useNavigate();
  const store = useCompareStore();
  const params = {
    sendAmount: store.sendAmount,
    sendCurrency: store.sendCurrency,
    receiveCurrency: store.receiveCurrency,
    priority: store.priority,
  };
  const { data: rates, isLoading, isError, refetch, isFetching } = useCompareRates(params);
  const { mutate: saveComparison } = useSaveComparison();
  const savedParamsRef = useRef<string | null>(null);

  const [sort, setSort] = useState<SortOption>(() => {
    if (store.priority === 'FASTEST') return 'speed';
    if (store.priority === 'LOWEST_COST') return 'fee';
    return 'value';
  });

  useEffect(() => {
    if (rates && rates.length > 0) {
      const currentParamsKey = JSON.stringify(params);
      if (savedParamsRef.current !== currentParamsKey) {
        saveComparison({
          sendAmount: params.sendAmount,
          sendCurrency: params.sendCurrency,
          receiveCurrency: params.receiveCurrency,
          priority: params.priority,
          results: rates.map((r) => ({
            providerSlug: r.providerSlug,
            providerName: r.providerName,
            status: r.status ?? 'SUCCESS',
            exchangeRate: r.exchangeRate,
            fee: r.fee,
            receiveAmount: r.receiveAmount,
            deliveryTime: r.deliveryTime,
            paymentMethod: r.deliveryMethods?.[0],
            isBestValue: r.badges?.includes('best_rate') ?? false,
          })),
        });
        savedParamsRef.current = currentParamsKey;
      }
    }
  }, [rates, params, saveComparison]);

  const sortedRates = useMemo(() => {
    if (!rates) return [];
    return [...rates].sort((a, b) => {
      // Always put FAILED / TIMEOUT at the bottom
      if (a.status !== 'SUCCESS' && b.status === 'SUCCESS') return 1;
      if (a.status === 'SUCCESS' && b.status !== 'SUCCESS') return -1;
      
      if (sort === 'value') return b.receiveAmount - a.receiveAmount;
      if (sort === 'fee') return a.fee - b.fee;
      // speed sort is complex, let's just leave it basic for MVP
      return 0;
    });
  }, [rates, sort]);

  if (!store.hasSearched) {
    // If they landed here directly without searching, send them back
    navigate('/compare');
    return null;
  }

  return (
    <div className="flex-grow flex flex-col bg-surface min-h-screen">
      {/* ── Subheader / Search Summary ────────────────────────────────── */}
      <div className="bg-surface-white border-b border-surface-variant py-4 sticky top-20 z-40 shadow-sm">
        <div className="max-w-container-max mx-auto px-gutter flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-4 text-primary font-display font-semibold text-headline-sm">
            <span className="flex items-center gap-2">
              {CURRENCY_TO_COUNTRY[params.sendCurrency] ? (
                <img src={`https://flagcdn.com/w40/${CURRENCY_TO_COUNTRY[params.sendCurrency]}.png`} alt={params.sendCurrency} className="w-6 h-4 object-cover rounded-[2px]" />
              ) : (
                <span className="text-2xl">🌍</span>
              )}
              {params.sendAmount.toLocaleString('en-GB')} {params.sendCurrency}
            </span>
            <ArrowRightIcon className="text-secondary opacity-50" />
            <span className="flex items-center gap-2">
              {CURRENCY_TO_COUNTRY[params.receiveCurrency] ? (
                <img src={`https://flagcdn.com/w40/${CURRENCY_TO_COUNTRY[params.receiveCurrency]}.png`} alt={params.receiveCurrency} className="w-6 h-4 object-cover rounded-[2px]" />
              ) : (
                <span className="text-2xl">🌍</span>
              )}
              {params.receiveCurrency}
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate('/compare')}>
            <Edit2 size={14} />
            Edit transfer
          </Button>
        </div>
      </div>

      <PageWrapper className="flex-grow py-section-gap w-full grid grid-cols-1 gap-stack-md md:p-stack-lg">
        {/* ── Header & Toolbar ────────────────────────────────────────── */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end border-b border-surface-variant pb-4 gap-4">
          <div>
            <h1 className="font-display text-title-lg md:text-headline-lg text-primary mb-2">Compare Providers</h1>
            <p className="text-body-md text-on-surface-variant flex items-center gap-2">
              {rates?.length ?? 0} providers compared
              <span className="w-1 h-1 rounded-full bg-data-gray" />
              Updated just now
            </p>
          </div>
          <div className="flex items-center gap-4">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortOption)}
              className="bg-surface-white border border-outline-variant rounded-lg px-4 py-2 text-label-sm text-on-surface focus-ring appearance-none"
            >
              <option value="value">Sort by: Best Value</option>
              <option value="speed">Sort by: Fastest</option>
              <option value="fee">Sort by: Lowest Fee</option>
            </select>
            <Button variant="outline" size="sm">
              <Filter size={16} /> Filters
            </Button>
            <button
              onClick={() => refetch()}
              className={`text-secondary hover:text-primary transition-colors ${isFetching ? 'animate-spin-slow' : ''}`}
              title="Refresh Rates"
            >
              <RefreshCw size={20} />
            </button>
          </div>
        </div>

        {/* ── Content ─────────────────────────────────────────────────── */}
        {isLoading ? (
          <PageSpinner label="Fetching best rates..." />
        ) : isError ? (
          <div className="bg-error-container p-6 rounded-xl flex items-center gap-4">
            <AlertCircle className="text-error" size={32} />
            <div>
              <h3 className="text-headline-sm font-semibold text-error mb-1">Failed to fetch rates</h3>
              <p className="text-body-md text-on-error-container">Please try again later.</p>
            </div>
            <Button variant="danger" className="ml-auto" onClick={() => refetch()}>Retry</Button>
          </div>
        ) : sortedRates.length === 0 ? (
          <div className="text-center py-20 bg-surface-white rounded-xl border border-outline-variant">
            <h3 className="text-headline-sm font-semibold text-primary mb-2">No routes found</h3>
            <p className="text-body-md text-on-surface-variant">
              We couldn't find any providers supporting transfers from {params.sendCurrency} to {params.receiveCurrency}.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {sortedRates.some((r) => r.status === 'SUCCESS' && r.dataType !== 'LIVE') && (
              <div
                role="note"
                className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-4 flex items-start gap-3 text-body-md"
              >
                <AlertCircle size={20} className="shrink-0 mt-0.5" />
                <p>
                  Rates marked <span className="font-semibold">Sample rate</span> are illustrative, not live
                  quotes. Check the final amount with the provider before you send.
                </p>
              </div>
            )}
            {sortedRates.map((rate, idx) => (
              <RateRow
                key={rate.providerId}
                result={rate}
                sendCurrency={params.sendCurrency}
                rank={idx + 1}
              />
            ))}
          </div>
        )}
      </PageWrapper>
    </div>
  );
}

function ArrowRightIcon({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`w-6 h-6 ${className}`}>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}
