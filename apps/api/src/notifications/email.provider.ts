import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config.js';
import { type ContextiaDb, schema } from '../db/index.js';
import type { NotificationMessage, NotificationProvider } from './provider.js';

export class EmailNotificationProvider implements NotificationProvider {
  private readonly transporter: Transporter | null;

  constructor(private readonly db: ContextiaDb) {
    if (config.EMAIL_ENABLED) {
      this.transporter = nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_SECURE,
        ...(config.SMTP_USER
          ? {
              auth: {
                user: config.SMTP_USER,
                pass: config.SMTP_PASS ?? '',
              },
            }
          : {}),
      });
    } else {
      this.transporter = null;
    }
  }

  async send(message: NotificationMessage): Promise<void> {
    if (!this.transporter) {
      await this.recordLog(message, 'sent', 'EMAIL_ENABLED=false (dispatch skipped)');
      return;
    }

    try {
      await this.transporter.sendMail({
        from: config.EMAIL_FROM,
        to: message.recipientEmail,
        subject: message.subject,
        text: message.textBody,
        ...(message.htmlBody ? { html: message.htmlBody } : {}),
      });
      await this.recordLog(message, 'sent', null);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown SMTP error';
      await this.recordLog(message, 'failed', errorMessage);
    }
  }

  private async recordLog(
    message: NotificationMessage,
    status: 'sent' | 'failed',
    errorMessage: string | null,
  ): Promise<void> {
    try {
      await this.db.insert(schema.notificationLogs).values({
        projectId: message.projectId,
        recipientEmail: message.recipientEmail,
        eventType: message.eventType,
        referenceCode: message.referenceCode ?? null,
        status,
        errorMessage,
      });
    } catch {
      // Non-blocking: never fail caller due to notification log write error
    }
  }
}
