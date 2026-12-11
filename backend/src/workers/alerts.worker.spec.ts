import { AlertsWorkerService } from './alerts.worker';
import { ProviderQuote } from '../providers/interfaces/provider-adapter.interface';

function quote(provider: string, recipientAmount: number, overrides: Partial<ProviderQuote> = {}): ProviderQuote {
  return {
    provider,
    providerSlug: provider.toLowerCase(),
    sendAmount: 500,
    sourceCurrency: 'GBP',
    targetCurrency: 'NGN',
    exchangeRate: recipientAmount / 500,
    grossRecipientAmount: recipientAmount,
    fees: { fixed: 0, percentage: 0, tax: 0, discount: 0, other: 0 },
    totalFees: 0,
    recipientAmount,
    deliveryEstimate: 'Instant',
    paymentMethod: 'BANK_TRANSFER',
    quoteTimestamp: new Date(),
    expiresAt: null,
    status: 'SUCCESS',
    dataType: 'LIVE',
    ...overrides,
  };
}

function alert(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    userId: 'user-1',
    user: { email: 'user@example.invalid' },
    fromCurrency: 'GBP',
    toCurrency: 'NGN',
    fromCountry: 'GB',
    toCountry: 'NG',
    sendAmount: 500,
    targetRecipientAmount: 1_000_000,
    providerPreference: null,
    paymentMethod: null,
    ...overrides,
  };
}

function setup(alerts: ReturnType<typeof alert>[], quotes: ProviderQuote[]) {
  const prisma = {
    alert: {
      findMany: jest.fn().mockResolvedValue(alerts),
      update: jest.fn().mockResolvedValue({}),
    },
    activityLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const email = { sendRateAlert: jest.fn().mockResolvedValue(undefined) };
  const comparison = {
    compare: jest.fn().mockResolvedValue({ allQuotes: quotes, recommended: quotes[0] ?? null }),
  };
  const worker = new AlertsWorkerService(prisma as any, email as any, comparison as any);
  const updateFor = (id: string) =>
    prisma.alert.update.mock.calls.find((c) => c[0].where.id === id)?.[0].data;
  return { worker, prisma, email, comparison, updateFor };
}

describe('AlertsWorkerService', () => {
  it('leaves an alert active when no live quote reaches the target, recording the best amount', async () => {
    const t = setup([alert('a1')], [quote('Wise', 960_000)]);

    await t.worker.processRateAlerts();

    expect(t.email.sendRateAlert).not.toHaveBeenCalled();
    const data = t.updateFor('a1');
    expect(data.status).toBeUndefined();
    expect(data.lastBestAmount).toBe(960_000);
    expect(data.lastBestProvider).toBe('Wise');
  });

  it('triggers on the highest live recipient amount, emails, and logs activity', async () => {
    const t = setup([alert('a1')], [quote('Wise', 1_010_000), quote('Remitly', 1_020_000)]);

    await t.worker.processRateAlerts();

    expect(t.email.sendRateAlert).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'user@example.invalid', provider: 'Remitly', recipientAmount: 1_020_000 }),
    );
    expect(t.updateFor('a1')).toMatchObject({ status: 'TRIGGERED', triggeredValue: 1_020_000 });
    expect(t.prisma.activityLog.create).toHaveBeenCalledTimes(1);
  });

  it('never triggers on sample data', async () => {
    const t = setup([alert('a1', { targetRecipientAmount: 1 })], [quote('LemFi', 5_000_000, { dataType: 'SAMPLE' })]);

    await t.worker.processRateAlerts();

    expect(t.email.sendRateAlert).not.toHaveBeenCalled();
    expect(t.updateFor('a1').lastBestAmount).toBeNull();
  });

  it('ignores failed quotes', async () => {
    const t = setup([alert('a1', { targetRecipientAmount: 1 })], [quote('Wise', 5_000_000, { status: 'FAILED' })]);
    await t.worker.processRateAlerts();
    expect(t.email.sendRateAlert).not.toHaveBeenCalled();
  });

  it('respects the provider preference', async () => {
    const t = setup(
      [alert('a1', { providerPreference: 'Western Union' })],
      [quote('Wise', 2_000_000), quote('Western Union', 900_000)],
    );

    await t.worker.processRateAlerts();

    expect(t.email.sendRateAlert).not.toHaveBeenCalled();
    expect(t.updateFor('a1').lastBestProvider).toBe('Western Union');
  });

  it('runs one comparison for alerts that share a route and amount', async () => {
    const t = setup(
      [alert('a1'), alert('a2'), alert('a3', { sendAmount: 1000 })],
      [quote('Wise', 900_000)],
    );

    await t.worker.processRateAlerts();

    expect(t.comparison.compare).toHaveBeenCalledTimes(2);
  });

  it('does not start a second run while one is in progress', async () => {
    const t = setup([alert('a1')], [quote('Wise', 900_000)]);
    let release!: () => void;
    t.prisma.alert.findMany.mockReturnValueOnce(
      new Promise((resolve) => { release = () => resolve([]); }),
    );

    const first = t.worker.processRateAlerts();
    await t.worker.processRateAlerts();
    release();
    await first;

    expect(t.prisma.alert.findMany).toHaveBeenCalledTimes(1);
  });
});
