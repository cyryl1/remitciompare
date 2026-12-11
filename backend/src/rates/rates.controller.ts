import { Controller, Get, Param, Query, Redirect } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ComparisonService, Priority } from '../comparison/comparison.service';
import { CreateComparisonDto } from '../comparison/dto/create-comparison.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CURRENCY_TO_COUNTRY } from '../utils/currencies';

@ApiTags('rates')
@Controller('api/rates')
export class RatesController {
  constructor(
    private readonly comparisonService: ComparisonService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('compare')
  // Each comparison fans out to every provider.
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Compare rates across providers' })
  @ApiResponse({ status: 200, description: 'Comparison rates' })
  async compare(
    @Query('amount') amount: string,
    @Query('sendCurrency') sendCurrency: string,
    @Query('receiveCurrency') receiveCurrency: string,
    @Query('priority') priority: Priority = Priority.MOST_RECEIVED,
    @Query('providerSlug') providerSlug?: string,
  ) {
    const dto = new CreateComparisonDto();
    dto.sendAmount = amount ? parseFloat(amount) : 500;
    dto.sourceCurrency = sendCurrency || 'GBP';
    dto.targetCurrency = receiveCurrency || 'NGN';
    dto.priority = priority;
    dto.providerSlug = providerSlug;

    dto.fromCountry =
      CURRENCY_TO_COUNTRY[dto.sourceCurrency.toUpperCase()]?.toUpperCase() ||
      dto.sourceCurrency.substring(0, 2).toUpperCase();
    dto.toCountry =
      CURRENCY_TO_COUNTRY[dto.targetCurrency.toUpperCase()]?.toUpperCase() ||
      dto.targetCurrency.substring(0, 2).toUpperCase();

    try {
      const result = await this.comparisonService.compare(
        dto,
        undefined,
        undefined,
        false,
      );
      const providers = await this.prisma.provider.findMany();
      const logoBySlug = new Map<string, string | null>();
      providers.forEach((p) => {
        let logo = p.logoUrl;
        try {
          if (p.websiteUrl) {
            const domain = new URL(p.websiteUrl).hostname;
            logo = `https://www.google.com/s2/favicons?domain=${domain}&sz=128`;
          }
        } catch {
          // Fall back to the stored logo if the URL cannot be parsed
        }
        logoBySlug.set(p.slug, logo);
      });

      const successfulQuotes = result.allQuotes.filter(q => q.status === 'SUCCESS');
      let bestRateSlug: string | undefined;
      if (successfulQuotes.length > 0) {
        bestRateSlug = [...successfulQuotes].sort((a, b) => b.recipientAmount - a.recipientAmount)[0].providerSlug;
      }

      return result.allQuotes.map((q) => {
        const slug = q.providerSlug!;

        const badges: string[] = [];
        if (result.recommended?.providerSlug === slug) {
          badges.push('recommended');
        }
        if (slug === bestRateSlug) {
          badges.push('best_rate');
        }

        return {
          providerId: slug,
          providerName: q.provider,
          providerSlug: slug,
          providerLogo: logoBySlug.get(slug),
          handoffUrl: `/api/rates/referral/${slug}`,
          exchangeRate: q.exchangeRate,
          fee: q.totalFees,
          feeType: 'flat',
          receiveAmount: q.recipientAmount,
          deliveryTime: q.deliveryEstimate || '1-3 days',
          deliveryMethods: [q.paymentMethod || 'Bank Transfer'],
          transferLimit: { min: 10, max: 50000 }, // Mock: TODO: will change later
          updatedAt: q.quoteTimestamp.toISOString(),
          status: q.status,
          dataType: q.dataType ?? 'SAMPLE',
          badges,
        };
      });
    } catch (error) {
      console.error('ERROR in rates.controller.compare:', error);
      throw new (require('@nestjs/common').HttpException)(error.message, 500);
    }
  }

  @Get('history')
  @ApiOperation({ summary: 'Get historical rates' })
  async getHistory(
    @Query('sendCurrency') sendCurrency: string = 'GBP',
    @Query('receiveCurrency') receiveCurrency: string = 'NGN',
    @Query('days') days: string = '30',
  ) {
    const hoursNum = (parseInt(days, 10) || 30) * 24;
    const snapshots = await this.comparisonService.getSnapshots(
      sendCurrency.toUpperCase(),
      receiveCurrency.toUpperCase(),
      hoursNum,
    );
    return snapshots.map((s) => ({
      date: s.createdAt.toISOString(),
      rate: s.exchangeRate,
      provider: s.provider, // Might need the name here later
    }));
  }

  @Get('latest')
  @ApiOperation({ summary: 'Get latest rate' })
  async getLatest(
    @Query('sendCurrency') sendCurrency: string = 'GBP',
    @Query('receiveCurrency') receiveCurrency: string = 'NGN',
  ) {
    const snapshots = await this.comparisonService.getSnapshots(
      sendCurrency.toUpperCase(),
      receiveCurrency.toUpperCase(),
      24,
    );
    if (snapshots.length > 0) {
      const latest = snapshots[snapshots.length - 1];
      return {
        rate: latest.exchangeRate,
        updatedAt: latest.createdAt.toISOString(),
      };
    }
    // Fallback if no history
    return {
      rate: 1.0,
      updatedAt: new Date().toISOString(),
    };
  }

  @Get('referral/:slug')
  @ApiOperation({ summary: 'Redirect to provider via referral link' })
  @Redirect()
  async handleReferralRedirect(@Param('slug') slug: string) {

    const provider = await this.prisma.provider.findUnique({
      where: { slug }
    });

    if (!provider) {
      return { url: '/', statusCode: 302 }; // fallback to home if provider not found
    }

    const referralLink = await this.prisma.referralLink.findFirst({
      where: { provider: provider.slug, isActive: true },
    });

    if (referralLink) {
      await this.prisma.referralLink.update({
        where: { id: referralLink.id },
        data: { clickCount: { increment: 1 } },
      });

      try {
        const urlObj = new URL(referralLink.url);
        if (referralLink.utmSource) urlObj.searchParams.set('utm_source', referralLink.utmSource);
        if (referralLink.utmMedium) urlObj.searchParams.set('utm_medium', referralLink.utmMedium);
        if (referralLink.utmCampaign) urlObj.searchParams.set('utm_campaign', referralLink.utmCampaign);
        return { url: urlObj.toString(), statusCode: 302 };
      } catch {
        // Malformed stored URL: fall through to the provider's own links.
      }
    }

    return { url: provider.affiliateUrl || provider.websiteUrl, statusCode: 302 };
  }
}
