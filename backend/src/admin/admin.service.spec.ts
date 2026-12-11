import { ConflictException, NotFoundException } from '@nestjs/common';
import { AdminService } from './admin.service';

function setup() {
  const prisma = {
    provider: { findUnique: jest.fn() },
    referralLink: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'r1', ...data })),
    },
  };
  const service = new AdminService(prisma as any, {} as any);
  return { service, prisma };
}

describe('AdminService.createReferralLink', () => {
  const input = {
    providerId: '0b6a2c55-6f0e-4d63-9a7a-1f2b3c4d5e6f',
    url: 'https://partner.example.com/ref',
    utmMedium: 'referral',
  };

  it("stores the link under the provider's slug", async () => {
    const t = setup();
    t.prisma.provider.findUnique.mockResolvedValue({ slug: 'westernunion' });

    const link = await t.service.createReferralLink(input);

    expect(t.prisma.referralLink.create).toHaveBeenCalledWith({
      data: { url: input.url, utmMedium: 'referral', provider: 'westernunion' },
    });
    expect(link.provider).toBe('westernunion');
  });

  it('rejects an unknown provider', async () => {
    const t = setup();
    t.prisma.provider.findUnique.mockResolvedValue(null);
    await expect(t.service.createReferralLink(input)).rejects.toThrow(NotFoundException);
  });

  it('rejects a second link for the same provider', async () => {
    const t = setup();
    t.prisma.provider.findUnique.mockResolvedValue({ slug: 'wise' });
    t.prisma.referralLink.findUnique.mockResolvedValue({ id: 'existing' });
    await expect(t.service.createReferralLink(input)).rejects.toThrow(ConflictException);
  });
});
