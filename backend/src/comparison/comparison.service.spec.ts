import { ComparisonService, Priority } from './comparison.service';
import {
  BaseProviderAdapter,
  ProviderQuote,
  QuoteRequest,
} from '../providers/interfaces/provider-adapter.interface';

const request = { sendAmount: 500, sourceCurrency: 'GBP', targetCurrency: 'NGN' };

function quote(name: string, overrides: Partial<ProviderQuote> = {}): ProviderQuote {
  return {
    provider: name,
    sendAmount: 500,
    sourceCurrency: 'GBP',
    targetCurrency: 'NGN',
    exchangeRate: 2000,
    grossRecipientAmount: 1_000_000,
    fees: { fixed: 0, percentage: 0, tax: 0, discount: 0, other: 0 },
    totalFees: 0,
    recipientAmount: 1_000_000,
    deliveryEstimate: 'Within 2 hours',
    paymentMethod: 'BANK_TRANSFER',
    quoteTimestamp: new Date(),
    expiresAt: null,
    status: 'SUCCESS',
    dataType: 'LIVE',
    ...overrides,
  };
}

function adapter(
  slug: string,
  name: string,
  getQuote: (r: QuoteRequest) => Promise<ProviderQuote>,
): BaseProviderAdapter {
  return { slug, name, getQuote: jest.fn(getQuote) };
}

function setup(adapters: BaseProviderAdapter[], activeSlugs: string[]) {
  const prisma = {
    provider: {
      findMany: jest.fn().mockResolvedValue(activeSlugs.map((slug) => ({ slug }))),
    },
    quoteFailureLog: { create: jest.fn().mockResolvedValue({}) },
    comparison: { create: jest.fn().mockResolvedValue({}) },
  };
  const service = new ComparisonService(adapters, prisma as any);
  return { service, prisma };
}

const dto = (priority: Priority) => ({ ...request, priority, fromCountry: 'GB', toCountry: 'NG' });

describe('ComparisonService', () => {
  it('only queries adapters whose slug is active, and tags quotes with the slug', async () => {
    const wu = adapter('westernunion', 'Western Union', async () => quote('Western Union'));
    const ria = adapter('ria', 'Ria', async () => quote('Ria'));
    const { service } = setup([wu, ria], ['westernunion']);

    const result = await service.compare(dto(Priority.MOST_RECEIVED), undefined, undefined, false);

    expect(ria.getQuote).not.toHaveBeenCalled();
    expect(result.allQuotes).toHaveLength(1);
    expect(result.allQuotes[0].providerSlug).toBe('westernunion');
  });

  it.each([
    [Priority.MOST_RECEIVED, 'b'],
    [Priority.LOWEST_COST, 'a'],
    [Priority.FASTEST, 'c'],
  ])('recommends by %s', async (priority, expected) => {
    const { service } = setup(
      [
        adapter('a', 'A', async () => quote('A', { recipientAmount: 900, totalFees: 0, deliveryEstimate: '2 days' })),
        adapter('b', 'B', async () => quote('B', { recipientAmount: 1000, totalFees: 5, deliveryEstimate: 'Within 2 hours' })),
        adapter('c', 'C', async () => quote('C', { recipientAmount: 800, totalFees: 9, deliveryEstimate: 'Instant' })),
      ],
      ['a', 'b', 'c'],
    );

    const result = await service.compare(dto(priority), undefined, undefined, false);

    expect(result.recommended?.providerSlug).toBe(expected);
  });

  it('reports the gap between the two best recipient amounts', async () => {
    const { service } = setup(
      [
        adapter('a', 'A', async () => quote('A', { recipientAmount: 1000 })),
        adapter('b', 'B', async () => quote('B', { recipientAmount: 940 })),
      ],
      ['a', 'b'],
    );
    const result = await service.compare(dto(Priority.MOST_RECEIVED), undefined, undefined, false);
    expect(result.moneyLeftOnTable).toBe(60);
  });

  it('marks a thrown adapter error as FAILED and logs it once as API_ERROR', async () => {
    const { service, prisma } = setup(
      [adapter('a', 'A', async () => { throw new Error('boom'); })],
      ['a'],
    );

    const result = await service.compare(dto(Priority.MOST_RECEIVED), undefined, undefined, false);

    expect(result.allQuotes[0].status).toBe('FAILED');
    expect(result.recommended).toBeNull();
    expect(prisma.quoteFailureLog.create).toHaveBeenCalledTimes(1);
    expect(prisma.quoteFailureLog.create.mock.calls[0][0].data).toMatchObject({
      provider: 'a',
      errorType: 'API_ERROR',
      route: 'GBP-NGN',
    });
  });

  it('marks a slow adapter as TIMEOUT', async () => {
    jest.useFakeTimers();
    try {
      const { service, prisma } = setup(
        [adapter('slow', 'Slow', () => new Promise(() => undefined))],
        ['slow'],
      );
      const pending = service.compare(dto(Priority.MOST_RECEIVED), undefined, undefined, false);
      await jest.advanceTimersByTimeAsync(5001);
      const result = await pending;

      expect(result.allQuotes[0].status).toBe('TIMEOUT');
      expect(prisma.quoteFailureLog.create.mock.calls[0][0].data.errorType).toBe('TIMEOUT');
    } finally {
      jest.useRealTimers();
    }
  });

  it('logs failures that an adapter reports without throwing', async () => {
    const { service, prisma } = setup(
      [adapter('a', 'A', async () => quote('A', { status: 'FAILED' }))],
      ['a'],
    );
    await service.compare(dto(Priority.MOST_RECEIVED), undefined, undefined, false);
    expect(prisma.quoteFailureLog.create).toHaveBeenCalledTimes(1);
  });

  it('persists quotes under the provider slug', async () => {
    const { service, prisma } = setup(
      [adapter('westernunion', 'Western Union', async () => quote('Western Union'))],
      ['westernunion'],
    );
    await service.compare(dto(Priority.MOST_RECEIVED), 'user-1');
    const saved = prisma.comparison.create.mock.calls[0][0].data.quotes.create[0];
    expect(saved.provider).toBe('westernunion');
    expect(saved.isBestValue).toBe(true);
  });
});
