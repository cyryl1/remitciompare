import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    private prisma: PrismaService,
    private emailService: EmailService,
  ) {}

  async getAlerts(userId: string) {
    const alerts = await this.prisma.alert.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return alerts.map((a) => ({
      id: a.id,
      sendCurrency: a.fromCurrency,
      receiveCurrency: a.toCurrency,
      sendAmount: a.sendAmount,
      condition: 'above',
      targetRate: a.sendAmount > 0 ? (a.targetRecipientAmount || 0) / a.sendAmount : 0,
      targetReceiveAmount: a.targetRecipientAmount || 0,
      // Best live amount seen at the last check (null until first check, or
      // when no live quote was available).
      bestReceiveAmount: a.lastBestAmount,
      bestProvider: a.lastBestProvider,
      lastCheckedAt: a.lastCheckedAt?.toISOString() ?? null,
      triggeredValue: a.triggeredValue,
      status: a.status.toLowerCase(),
      notifyEmail: true,
      notifyPush: false,
      createdAt: a.createdAt.toISOString(),
      triggeredAt: a.lastTriggeredAt?.toISOString(),
    }));
  }

  async createAlert(userId: string, data: any, ipAddress?: string) {
    const alert = await this.prisma.alert.create({
      data: {
        userId,
        fromCurrency: data.sendCurrency,
        toCurrency: data.receiveCurrency,
        targetRecipientAmount: data.targetReceiveAmount,
        sendAmount: data.sendAmount || 1000,
        priority: 'MOST_RECEIVED',
        status: 'ACTIVE',
      },
    });

    await this.prisma.activityLog.create({
      data: {
        userId,
        action: 'ALERT_CREATED',
        entity: 'Alert',
        entityId: alert.id,
        ipAddress,
      },
    });

    return {
      id: alert.id,
      sendCurrency: alert.fromCurrency,
      receiveCurrency: alert.toCurrency,
      sendAmount: alert.sendAmount,
      condition: 'above',
      targetRate: 0,
      targetReceiveAmount: alert.targetRecipientAmount,
      status: alert.status.toLowerCase(),
      notifyEmail: data.notifyEmail ?? true,
      notifyPush: data.notifyPush ?? false,
      createdAt: alert.createdAt.toISOString(),
    };
  }

  async updateAlert(userId: string, id: string, data: any, ipAddress?: string) {
    const alert = await this.prisma.alert.update({
      where: { id, userId },
      data: {
        targetRecipientAmount: data.targetReceiveAmount,
        sendAmount: data.sendAmount,
        status: data.status ? data.status.toUpperCase() : undefined,
      },
    });

    await this.prisma.activityLog.create({
      data: {
        userId,
        action: 'ALERT_UPDATED',
        entity: 'Alert',
        entityId: id,
        ipAddress,
      },
    });

    return alert;
  }

  async deleteAlert(userId: string, id: string, ipAddress?: string) {
    const deleted = await this.prisma.alert.delete({
      where: { id, userId },
    });

    await this.prisma.activityLog.create({
      data: {
        userId,
        action: 'ALERT_DELETED',
        entity: 'Alert',
        entityId: id,
        ipAddress,
      },
    });

    return deleted;
  }

  async toggleAlert(userId: string, id: string, ipAddress?: string) {
    const alert = await this.prisma.alert.findUnique({ where: { id, userId } });
    if (!alert) throw new Error('Alert not found');

    const newStatus = alert.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    const updated = await this.prisma.alert.update({
      where: { id },
      data: { status: newStatus as any },
    });

    await this.prisma.activityLog.create({
      data: {
        userId,
        action: 'ALERT_TOGGLED',
        entity: 'Alert',
        entityId: id,
        metadata: { newStatus },
        ipAddress,
      },
    });

    return {
      ...updated,
      status: updated.status.toLowerCase(),
    };
  }
}
