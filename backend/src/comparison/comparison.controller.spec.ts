import { NotFoundException, ValidationPipe } from '@nestjs/common';
import { ComparisonController } from './comparison.controller';
import { SaveComparisonDto } from './dto/save-comparison.dto';

const validBody = () => ({
  sendAmount: 500,
  sendCurrency: 'GBP',
  receiveCurrency: 'NGN',
  priority: 'FASTEST',
  results: [
    {
      providerSlug: 'wise',
      providerName: 'Wise',
      status: 'SUCCESS',
      exchangeRate: 2000,
      fee: 3,
      receiveAmount: 994_000,
      deliveryTime: 'Instant',
      isBestValue: true,
    },
  ],
});

describe('ComparisonController', () => {
  describe('SaveComparisonDto validation', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const validate = (body: unknown) =>
      pipe.transform(body, { type: 'body', metatype: SaveComparisonDto });

    it('accepts a valid comparison', async () => {
      await expect(validate(validBody())).resolves.toBeInstanceOf(SaveComparisonDto);
    });

    it.each([
      ['missing results', { ...validBody(), results: undefined }],
      ['empty results', { ...validBody(), results: [] }],
      ['a bad currency code', { ...validBody(), sendCurrency: 'pounds' }],
      ['a negative amount', { ...validBody(), sendAmount: -5 }],
      ['an unknown priority', { ...validBody(), priority: 'CHEAPEST' }],
      ['a bad quote status', { ...validBody(), results: [{ ...validBody().results[0], status: 'OK' }] }],
      ['unknown quote fields', { ...validBody(), results: [{ ...validBody().results[0], providerLogo: 'x' }] }],
    ])('rejects %s', async (_label, body) => {
      await expect(validate(body)).rejects.toThrow();
    });
  });

  describe('getComparisonById', () => {
    const stored = (overrides: Record<string, unknown>) => ({
      id: 'c1',
      sendAmount: 500,
      fromCurrency: 'GBP',
      toCurrency: 'NGN',
      priority: 'MOST_RECEIVED',
      createdAt: new Date(),
      quotes: [],
      userId: null,
      anonymousSessionId: null,
      ...overrides,
    });

    function setup(comparison: unknown) {
      const prisma = {
        comparison: { findUnique: jest.fn().mockResolvedValue(comparison) },
        provider: { findMany: jest.fn().mockResolvedValue([]) },
      };
      return new ComparisonController({} as any, prisma as any);
    }
    const req = (user?: unknown, session?: string) =>
      ({ user, cookies: session ? { anonymous_session: session } : {} }) as any;

    it("returns the signed-in owner's comparison", async () => {
      const controller = setup(stored({ userId: 'u1' }));
      await expect(controller.getComparisonById('c1', req({ id: 'u1' }))).resolves.toMatchObject({ id: 'c1' });
    });

    it("returns a guest's comparison to the same session", async () => {
      const controller = setup(stored({ anonymousSessionId: 's1' }));
      await expect(controller.getComparisonById('c1', req(undefined, 's1'))).resolves.toMatchObject({ id: 'c1' });
    });

    it.each([
      ['another user', stored({ userId: 'u1' }), req({ id: 'u2' })],
      ['another guest session', stored({ anonymousSessionId: 's1' }), req(undefined, 's2')],
      ['an anonymous visitor', stored({ userId: 'u1' }), req()],
      ['a missing comparison', null, req({ id: 'u1' })],
    ])('hides it from %s', async (_label, comparison, request) => {
      const controller = setup(comparison);
      await expect(controller.getComparisonById('c1', request)).rejects.toThrow(NotFoundException);
    });
  });
});
