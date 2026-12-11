import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { ComparisonService, Priority } from './comparison.service';
import { SaveComparisonDto } from './dto/save-comparison.dto';
import { CURRENCY_TO_COUNTRY } from '../utils/currencies';
import type { ComparisonQuote } from '@prisma/client';
import { CreateComparisonDto } from './dto/create-comparison.dto';
import type { Request, Response } from 'express';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { randomUUID } from 'crypto';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('comparison')
@Controller('api/comparison')
export class ComparisonController {
  constructor(
    private readonly comparisonService: ComparisonService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('history')
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get comparison history for logged in or anonymous user',
  })
  @ApiResponse({ status: 200, description: 'User history' })
  async getHistory(
    @Req() req: Request,
    @Query('page') page: string = '1',
    @Query('limit') limit: string = '20',
  ) {
    const user = req.user as any;
    const anonymousSessionId = req.cookies?.anonymous_session;

    if (!user && !anonymousSessionId) {
      return {
        data: [],
        total: 0,
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
      };
    }

    const whereClause = user ? { userId: user.id } : { anonymousSessionId };

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const take = parseInt(limit, 10);

    const [comparisons, total] = await Promise.all([
      this.prisma.comparison.findMany({
        where: whereClause,
        include: { quotes: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.comparison.count({ where: whereClause }),
    ]);

    const names = await this.providerNames();
    const data = comparisons.map((c) => {
      const successful = c.quotes.filter((q) => q.status === 'SUCCESS');
      const bestQuote =
        successful.length > 0
          ? successful.reduce((prev, curr) =>
              prev.recipientAmount > curr.recipientAmount ? prev : curr,
            )
          : null;

      return {
        id: c.id,
        sendAmount: c.sendAmount,
        sendCurrency: c.fromCurrency,
        receiveCurrency: c.toCurrency,
        createdAt: c.createdAt.toISOString(),
        bestProviderName: bestQuote
          ? (names.get(bestQuote.provider) ?? bestQuote.provider)
          : 'Unknown',
        bestReceiveAmount: bestQuote ? bestQuote.recipientAmount : 0,
        results: c.quotes.map((q) => this.toResult(q, names)),
      };
    });

    return { data, total, page: parseInt(page, 10), limit: take };
  }

  @Get(':id')
  @UseGuards(OptionalJwtGuard)
  @ApiOperation({ summary: 'Get one of your comparisons by ID' })
  @ApiResponse({ status: 404, description: 'Not found or not yours' })
  async getComparisonById(@Param('id') id: string, @Req() req: Request) {
    const user = req.user as any;
    const anonymousSessionId = req.cookies?.anonymous_session;
    const c = await this.prisma.comparison.findUnique({
      where: { id },
      include: { quotes: true },
    });

    // Only the owner (signed-in user or the same guest session) may read it.
    const isOwner =
      !!c &&
      ((user && c.userId === user.id) ||
        (!c.userId &&
          !!anonymousSessionId &&
          c.anonymousSessionId === anonymousSessionId));
    if (!c || !isOwner) throw new NotFoundException('Comparison not found');

    const names = await this.providerNames();
    return {
      id: c.id,
      sendAmount: c.sendAmount,
      sendCurrency: c.fromCurrency,
      receiveCurrency: c.toCurrency,
      priority: c.priority,
      createdAt: c.createdAt.toISOString(),
      results: c.quotes.map((q) => this.toResult(q, names)),
    };
  }

  @Post()
  @UseGuards(OptionalJwtGuard)
  @ApiOperation({ summary: 'Save a comparison to your history' })
  @ApiResponse({ status: 400, description: 'Invalid comparison payload' })
  async saveComparison(
    @Body() payload: SaveComparisonDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = req.user as any;
    let anonymousSessionId = req.cookies?.anonymous_session;

    if (!user && !anonymousSessionId) {
      anonymousSessionId = randomUUID();
      const isProduction = process.env.NODE_ENV === 'production';
      res.cookie('anonymous_session', anonymousSessionId, {
        httpOnly: true,
        // Frontend and API are on different sites in production.
        secure: isProduction,
        sameSite: isProduction ? 'none' : 'lax',
        maxAge: 72 * 60 * 60 * 1000, // 72 hours
      });
    }

    const staleAt = new Date();
    staleAt.setHours(staleAt.getHours() + 1);

    const comparison = await this.prisma.comparison.create({
      data: {
        userId: user?.id,
        anonymousSessionId: user ? undefined : anonymousSessionId,
        fromCurrency: payload.sendCurrency,
        toCurrency: payload.receiveCurrency,
        fromCountry: countryFor(payload.sendCurrency),
        toCountry: countryFor(payload.receiveCurrency),
        sendAmount: payload.sendAmount,
        priority: payload.priority ?? Priority.MOST_RECEIVED,
        staleAt,
        quotes: {
          create: payload.results.map((q) => ({
            provider: q.providerSlug,
            exchangeRate: q.exchangeRate,
            totalFees: q.fee,
            recipientAmount: q.receiveAmount,
            grossRecipientAmount: q.receiveAmount + q.fee * q.exchangeRate,
            deliveryEstimate: q.deliveryTime ?? '',
            paymentMethod: q.paymentMethod ?? 'BANK_TRANSFER',
            fees: { fixed: q.fee, percentage: 0, tax: 0, discount: 0, other: 0 },
            isBestValue: q.isBestValue ?? false,
            status: q.status,
            errorType:
              q.status === 'TIMEOUT'
                ? 'TIMEOUT'
                : q.status === 'FAILED'
                  ? 'API_ERROR'
                  : null,
            quoteTimestamp: new Date(),
          })),
        },
      },
      include: { quotes: true },
    });

    await this.prisma.activityLog.create({
      data: {
        userId: user?.id || null,
        action: 'QUOTE_SEARCH',
        entity: 'Comparison',
        entityId: comparison.id,
        metadata: {
          fromCurrency: payload.sendCurrency,
          toCurrency: payload.receiveCurrency,
          sendAmount: payload.sendAmount,
        },
        ipAddress: req.ip,
      },
    });

    const names = await this.providerNames();
    return {
      id: comparison.id,
      sendAmount: comparison.sendAmount,
      sendCurrency: comparison.fromCurrency,
      receiveCurrency: comparison.toCurrency,
      priority: comparison.priority,
      createdAt: comparison.createdAt.toISOString(),
      results: comparison.quotes.map((q) => this.toResult(q, names)),
    };
  }

  private async providerNames(): Promise<Map<string, string>> {
    const providers = await this.prisma.provider.findMany({
      select: { slug: true, name: true },
    });
    return new Map(providers.map((p) => [p.slug, p.name]));
  }

  private toResult(q: ComparisonQuote, names: Map<string, string>) {
    return {
      providerId: q.provider,
      providerName: names.get(q.provider) ?? q.provider,
      providerSlug: q.provider,
      exchangeRate: q.exchangeRate,
      fee: Number(q.totalFees),
      receiveAmount: q.recipientAmount,
      deliveryTime: q.deliveryEstimate || '1-3 days',
      status: q.status,
      badges: q.isBestValue ? ['best_rate'] : [],
    };
  }
}

function countryFor(currency: string): string {
  return (
    CURRENCY_TO_COUNTRY[currency]?.toUpperCase() ?? currency.slice(0, 2)
  );
}
