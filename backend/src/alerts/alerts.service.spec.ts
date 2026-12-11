import { AlertsService } from './alerts.service';

describe('AlertsService.getAlerts', () => {
  const row = (overrides: Record<string, unknown> = {}) => ({
    id: 'a1',
    fromCurrency: 'GBP',
    toCurrency: 'NGN',
    sendAmount: 500,
    targetRecipientAmount: 1_000_000,
    status: 'ACTIVE',
    lastCheckedAt: new Date('2026-12-11T10:00:00Z'),
    lastBestAmount: 960_000,
    lastBestProvider: 'Wise',
    triggeredValue: null,
    lastTriggeredAt: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  });

  function serviceWith(rows: unknown[]) {
    const prisma = { alert: { findMany: jest.fn().mockResolvedValue(rows) } };
    return new AlertsService(prisma as any, {} as any);
  }

  it('returns the real best amount and last check time', async () => {
    const [alert] = await serviceWith([row()]).getAlerts('user-1');
    expect(alert).toMatchObject({
      status: 'active',
      targetReceiveAmount: 1_000_000,
      targetRate: 2000,
      bestReceiveAmount: 960_000,
      bestProvider: 'Wise',
      lastCheckedAt: '2026-12-11T10:00:00.000Z',
    });
  });

  it('reports a never-checked alert as such', async () => {
    const [alert] = await serviceWith([
      row({ lastCheckedAt: null, lastBestAmount: null, lastBestProvider: null }),
    ]).getAlerts('user-1');
    expect(alert.lastCheckedAt).toBeNull();
    expect(alert.bestReceiveAmount).toBeNull();
  });
});
