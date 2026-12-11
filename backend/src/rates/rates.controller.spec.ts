import { RatesController } from './rates.controller';
import { Priority } from '../comparison/comparison.service';

const provider = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1',
  slug: 'westernunion',
  name: 'Western Union',
  logoUrl: null,
  websiteUrl: 'https://www.westernunion.com',
  affiliateUrl: null,
  ...overrides,
});

function setup() {
  const prisma = {
    provider: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([provider()]),
    },
    referralLink: {
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const comparison = { compare: jest.fn() };
  const controller = new RatesController(comparison as any, prisma as any);
  return { controller, prisma, comparison };
}

describe('RatesController', () => {
  describe('referral redirect', () => {
    it('looks up the link by provider slug, counts the click and adds UTM tags', async () => {
      const t = setup();
      t.prisma.provider.findUnique.mockResolvedValue(provider());
      t.prisma.referralLink.findFirst.mockResolvedValue({
        id: 'r1',
        url: 'https://partner.example.com/ref?id=1',
        utmSource: 'remitcompare',
        utmMedium: 'referral',
        utmCampaign: 'gbp-ngn',
      });

      const res = await t.controller.handleReferralRedirect('westernunion');

      expect(t.prisma.referralLink.findFirst).toHaveBeenCalledWith({
        where: { provider: 'westernunion', isActive: true },
      });
      expect(t.prisma.referralLink.update).toHaveBeenCalled();
      const url = new URL(res.url);
      expect(url.searchParams.get('id')).toBe('1');
      expect(url.searchParams.get('utm_source')).toBe('remitcompare');
      expect(url.searchParams.get('utm_medium')).toBe('referral');
      expect(url.searchParams.get('utm_campaign')).toBe('gbp-ngn');
    });

    it("falls back to the provider's affiliate URL, then its website", async () => {
      const t = setup();
      t.prisma.referralLink.findFirst.mockResolvedValue(null);

      t.prisma.provider.findUnique.mockResolvedValue(provider({ affiliateUrl: 'https://aff.example.com' }));
      expect((await t.controller.handleReferralRedirect('westernunion')).url).toBe('https://aff.example.com');

      t.prisma.provider.findUnique.mockResolvedValue(provider());
      expect((await t.controller.handleReferralRedirect('westernunion')).url).toBe('https://www.westernunion.com');
    });

    it('sends unknown providers home', async () => {
      const t = setup();
      t.prisma.provider.findUnique.mockResolvedValue(null);
      expect((await t.controller.handleReferralRedirect('nope')).url).toBe('/');
    });
  });

  it('maps quotes by slug and passes through the data type', async () => {
    const t = setup();
    const q = {
      provider: 'Western Union',
      providerSlug: 'westernunion',
      exchangeRate: 2000,
      totalFees: 1,
      recipientAmount: 1_000_000,
      deliveryEstimate: 'Instant',
      paymentMethod: 'BANK_TRANSFER',
      quoteTimestamp: new Date(),
      status: 'SUCCESS',
      dataType: 'SAMPLE',
    };
    t.comparison.compare.mockResolvedValue({ allQuotes: [q], recommended: q, moneyLeftOnTable: 0 });

    const [row] = await t.controller.compare('500', 'GBP', 'NGN', Priority.MOST_RECEIVED);

    expect(row).toMatchObject({
      providerSlug: 'westernunion',
      providerName: 'Western Union',
      handoffUrl: '/api/rates/referral/westernunion',
      providerLogo: expect.stringContaining('westernunion.com'),
      dataType: 'SAMPLE',
    });
    expect(row.badges).toEqual(['recommended', 'best_rate']);
  });
});
