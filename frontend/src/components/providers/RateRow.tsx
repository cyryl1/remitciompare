import { Link } from 'react-router-dom';
import { Zap, ArrowRight } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { cn, formatCurrency, formatRate } from '@/lib/utils';
import type { RateResult, TransferDetails } from '@/api/rates';

interface RateRowProps {
  result: RateResult;
  transfer: TransferDetails;
  rank: number;
  className?: string;
}

const BADGE_MAP: Record<string, { label: string; variant: 'success' | 'info' | 'default' }> = {
  recommended: { label: 'Recommended', variant: 'success' },
  best_rate:  { label: 'Best Rate',    variant: 'success' },
  fastest:    { label: 'Fastest',      variant: 'info'    },
  lowest_fee: { label: 'Lowest Fee',   variant: 'success' },
};

export function RateRow({ result, transfer, rank, className }: RateRowProps) {
  const { sendCurrency } = transfer;
  const badges = result.badges || [];
  const isBest = badges.includes('recommended') || badges.includes('best_rate');

  return (
    <div
      className={cn(
        'bg-surface-white rounded-xl p-gutter flex flex-col md:flex-row gap-6 transition-colors hover:bg-slate-50',
        isBest
          ? 'border-2 border-vibrant-green shadow-card relative overflow-hidden'
          : 'border border-outline-variant shadow-card',
        result.status !== 'SUCCESS' && 'opacity-60 bg-surface',
        className,
      )}
    >
      {/* Best badge ribbon */}
      {badges.length > 0 && (
        <div className="absolute top-0 left-0 flex gap-1">
          {badges.map(b => BADGE_MAP[b] && (
            <div key={b} className={cn(
              "text-label-sm font-bold uppercase tracking-widest px-3 py-1 rounded-br-lg",
              b === 'recommended' ? "bg-vibrant-green text-deep-navy" : "bg-primary text-on-primary"
            )}>
              {BADGE_MAP[b].label}
            </div>
          ))}
        </div>
      )}

      {/* Provider info */}
      <div
        className={cn(
          'md:w-1/4 flex flex-col justify-center border-b md:border-b-0 md:border-r border-surface-variant pb-4 md:pb-0 pr-0 md:pr-6',
          isBest && 'pt-6 md:pt-0',
        )}
      >
        <div className="h-12 w-28 bg-surface-container-low rounded-lg flex items-center justify-center font-bold text-primary text-title-sm mb-3">
          {result.providerLogo ? (
            <img src={result.providerLogo} alt={result.providerName} className="object-contain w-full h-full p-1" />
          ) : (
            result.providerName.slice(0, 4)
          )}
        </div>
        <span className="text-label-sm text-on-surface-variant">#{rank}</span>
        {result.status === 'SUCCESS' && result.dataType !== 'LIVE' && (
          <Badge
            variant="warning"
            className="mt-2 self-start"
            title="Illustrative figures, not a live quote from this provider"
          >
            Sample rate
          </Badge>
        )}
      </div>

      {/* Amounts grid */}
      <div className="flex-grow flex flex-col justify-center">
        {result.status === 'SUCCESS' ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
              <div>
                <p className="text-label-sm text-data-gray uppercase tracking-wide mb-1">Exchange Rate</p>
                <p className="text-body-md font-semibold text-on-surface">
                  1 {sendCurrency} = {formatRate(result.exchangeRate)}
                </p>
              </div>
              <div>
                <p className="text-label-sm text-data-gray uppercase tracking-wide mb-1">Transfer Fee</p>
                <p className="text-body-md font-semibold text-on-surface">
                  {formatCurrency(result.fee, sendCurrency)}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-label-sm text-data-gray uppercase tracking-wide mb-1">Delivery</p>
                <p className="text-body-md font-semibold text-on-surface flex items-center gap-1">
                  <Zap size={14} className="text-vibrant-green" />
                  {result.deliveryTime}
                </p>
              </div>
            </div>

            {/* Recipient gets + CTA */}
            <div className="flex flex-col md:flex-row items-start md:items-end justify-between border-t border-surface-variant pt-4 gap-4">
              <div>
                <p className="text-label-sm text-data-gray uppercase tracking-wide mb-1">Recipient Gets</p>
                <p className="text-headline-sm font-bold text-primary">
                  {result.receiveAmount.toLocaleString('en-GB', { minimumFractionDigits: 0 })}
                </p>
              </div>
              <Link
                to={`/providers/${result.providerSlug}/send`}
                state={{ result, transfer }}
                className={cn(
                  'flex items-center gap-2 px-6 py-3 rounded-lg font-semibold text-label-lg shadow-sm transition-colors',
                  isBest
                    ? 'bg-vibrant-green text-deep-navy hover:brightness-110'
                    : 'bg-primary text-on-primary hover:bg-primary-container',
                )}
              >
                Continue with {result.providerName}
                <ArrowRight size={15} />
              </Link>
            </div>
          </>
        ) : (
          <div className="flex flex-col md:flex-row items-center justify-between h-full py-4 md:py-0">
            <div className="text-on-surface-variant text-body-md mb-4 md:mb-0">
              <span className="font-semibold">{result.providerName}</span> does not currently support transfers from <span className="font-semibold">{sendCurrency}</span>.
            </div>
            <div className="px-6 py-3 rounded-lg font-semibold text-label-lg bg-surface-container text-data-gray cursor-not-allowed">
              Route Unavailable
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
