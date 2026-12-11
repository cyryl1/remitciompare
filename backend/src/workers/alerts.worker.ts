import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { ComparisonService, Priority } from '../comparison/comparison.service';
import { ProviderQuote } from '../providers/interfaces/provider-adapter.interface';

const normalize = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, '');

@Injectable()
export class AlertsWorkerService {
  private readonly logger = new Logger(AlertsWorkerService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly comparisonService: ComparisonService,
  ) {}

  @Cron('0 */15 * * * *', { name: 'rate-alerts' }) // every 15 minutes
  async processRateAlerts() {
    if (this.running) {
      this.logger.warn('Previous rate alerts run still in progress; skipping.');
      return;
    }
    this.running = true;
    try {
      await this.checkActiveAlerts();
    } finally {
      this.running = false;
    }
  }

  private async checkActiveAlerts() {
    this.logger.debug('Running rate alerts check...');

    const activeAlerts = await this.prisma.alert.findMany({
      where: {
        status: 'ACTIVE',
        user: { notificationSettings: { emailAlerts: true } },
      },
      include: { user: true },
    });

    if (activeAlerts.length === 0) {
      this.logger.debug('No active rate alerts found.');
      return;
    }

    // One comparison per distinct (route, amount): alerts that share them
    // reuse the same provider quotes instead of each hitting every provider.
    const quotesByKey = new Map<string, Promise<ProviderQuote[]>>();
    const quotesFor = (alert: (typeof activeAlerts)[number]) => {
      const key = `${alert.fromCurrency}-${alert.toCurrency}-${alert.sendAmount}`;
      let quotes = quotesByKey.get(key);
      if (!quotes) {
        quotes = this.comparisonService
          .compare(
            {
              sendAmount: alert.sendAmount,
              sourceCurrency: alert.fromCurrency,
              targetCurrency: alert.toCurrency,
              fromCountry: alert.fromCountry || 'GB',
              toCountry: alert.toCountry || 'NG',
              priority: Priority.MOST_RECEIVED,
            },
            undefined,
            undefined,
            false, // background check, not a user comparison
          )
          .then((result) => result.allQuotes);
        quotesByKey.set(key, quotes);
      }
      return quotes;
    };

    for (const alert of activeAlerts) {
      try {
        const quotes = await quotesFor(alert);

        // Only live quotes may trigger an alert: sample figures from adapters
        // that are not integrated yet must never be emailed as a real rate.
        const eligible = quotes.filter(
          (q) =>
            q.status === 'SUCCESS' &&
            q.dataType === 'LIVE' &&
            (!alert.providerPreference ||
              normalize(q.provider) === normalize(alert.providerPreference)) &&
            (!alert.paymentMethod ||
              normalize(q.paymentMethod) === normalize(alert.paymentMethod)),
        );

        // The target is a recipient amount, so use the highest one on offer.
        const bestQuote = eligible.reduce<ProviderQuote | null>(
          (best, q) =>
            !best || q.recipientAmount > best.recipientAmount ? q : best,
          null,
        );

        const checked = {
          lastCheckedAt: new Date(),
          lastBestAmount: bestQuote?.recipientAmount ?? null,
          lastBestProvider: bestQuote?.provider ?? null,
        };

        if (!bestQuote || bestQuote.recipientAmount < alert.targetRecipientAmount) {
          await this.prisma.alert.update({ where: { id: alert.id }, data: checked });
          continue;
        }

        const currentRecipientAmount = bestQuote.recipientAmount;
        this.logger.log(
          `Alert ${alert.id} triggered (${alert.fromCurrency}->${alert.toCurrency}): ` +
            `${currentRecipientAmount} via ${bestQuote.provider}`,
        );

        await this.emailService.sendRateAlert({
          to: alert.user.email,
          sendAmount: alert.sendAmount,
          fromCurrency: alert.fromCurrency,
          toCurrency: alert.toCurrency,
          recipientAmount: currentRecipientAmount,
          provider: bestQuote.provider,
          targetRecipientAmount: alert.targetRecipientAmount,
        });

        await this.prisma.alert.update({
          where: { id: alert.id },
          data: {
            ...checked,
            status: 'TRIGGERED',
            lastTriggeredAt: new Date(),
            triggeredValue: currentRecipientAmount,
            triggeredProvider: bestQuote.provider,
          },
        });

        await this.prisma.activityLog.create({
          data: {
            userId: alert.userId,
            action: 'ALERT_TRIGGERED',
            entity: 'Alert',
            entityId: alert.id,
            metadata: {
              provider: bestQuote.provider,
              recipientAmount: currentRecipientAmount,
              targetAmount: alert.targetRecipientAmount,
            },
          },
        });
      } catch (err: any) {
        this.logger.error(`Failed to process alert ${alert.id}: ${err.message}`);
      }
    }
  }
}
