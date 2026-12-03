import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../../prisma/prisma.service';
import { SYSTEM_PAGES } from '../../common/constants/system-pages';

export interface SendCredentialsEmailInput {
  toEmail: string;
  recipientName: string;
  personalId: string;
  roleTitle: string;
  oneTimePassword: string;
  allowedPages: string[];
  sentByUserId?: string;
  sentByName?: string;
}

export interface EmailDeliveryResult {
  deliveryStatus: 'SENT_SMTP' | 'SANDBOX_LOGGED' | 'FAILED';
  toEmail: string;
  subject: string;
  errorMessage?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly prisma: PrismaService) {}

  private resolvePageLabels(paths: string[]): string[] {
    const labelMap = new Map(SYSTEM_PAGES.map((p) => [p.path, p.label]));
    return paths.map((p) => `${labelMap.get(p) || p} (${p})`);
  }

  async sendOneTimeCredentialsEmail(
    input: SendCredentialsEmailInput,
  ): Promise<EmailDeliveryResult> {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const subject = 'Debitinfo.GE — ერთჯერადი წვდომის მონაცემები და გვერდების უფლებები';
    const pageLines = this.resolvePageLabels(input.allowedPages);

    const bodyForRecipient = [
      `გამარჯობა, ${input.recipientName}!`,
      ``,
      `თქვენი ანგარიში დადასტურდა სისტემის ადმინისტრატორის მიერ Debitinfo.GE პლატფორმაზე.`,
      `პოზიცია: ${input.roleTitle}`,
      ``,
      `ავტორიზაციის მონაცემები (საოპერაციო პორტალი: ${frontendUrl}/ops):`,
      `• ლოგინი (ელფოსტა): ${input.toEmail}`,
      `• ალტერნატიული ლოგინი (პ/ნ): ${input.personalId}`,
      `• ერთჯერადი პაროლი: ${input.oneTimePassword}`,
      ``,
      `მინიჭებული გვერდები (${pageLines.length}):`,
      ...(pageLines.length > 0 ? pageLines.map((l) => `  - ${l}`) : ['  - წვდომები ჯერ არ არის მინიჭებული']),
      ``,
      `უსაფრთხოების წესი: ერთჯერადი პაროლით პირველივე შესვლისას სისტემა მოგთხოვთ მის შეცვლას თქვენს პირად პაროლზე.`,
      ``,
      `პატივისცემით,`,
      `Debitinfo.GE ადმინისტრაცია`,
    ].join('\n');

    const maskedBodyForOutbox = bodyForRecipient.replace(
      input.oneTimePassword,
      `${input.oneTimePassword.slice(0, 2)}••••••`,
    );

    const htmlBody = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <div style="background: #0f172a; color: #ffffff; padding: 20px 24px;">
          <h2 style="margin: 0; font-size: 18px;">Debitinfo.GE — ერთჯერადი წვდომის პარამეტრები</h2>
          <p style="margin: 4px 0 0; font-size: 12px; color: #94a3b8;">ადმინისტრატორის მიერ დადასტურებული ავტორიზაცია</p>
        </div>
        <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
          <p>გამარჯობა, <strong>${input.recipientName}</strong>!</p>
          <p>თქვენი თანამშრომლის ანგარიში (<strong>${input.roleTitle}</strong>) დადასტურდა სისტემის ადმინისტრატორის მიერ.</p>
          <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
            <div><strong>პორტალი:</strong> <a href="${frontendUrl}/ops">${frontendUrl}/ops</a></div>
            <div><strong>ლოგინი (ელფოსტა):</strong> <code>${input.toEmail}</code></div>
            <div><strong>პ/ნ:</strong> <code>${input.personalId}</code></div>
            <div><strong>ერთჯერადი პაროლი:</strong> <code style="font-size: 15px; font-weight: bold; color: #059669;">${input.oneTimePassword}</code></div>
          </div>
          <p style="margin-bottom: 6px;"><strong>დაშვებული გვერდები (${pageLines.length}):</strong></p>
          <ul style="margin-top: 0; padding-left: 20px;">
            ${pageLines.map((l) => `<li>${l}</li>`).join('')}
          </ul>
          <p style="font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px;">
            პირველ შესვლაზე აუცილებელია ერთჯერადი პაროლის შეცვლა თქვენს მუდმივ პაროლზე.
          </p>
        </div>
      </div>
    `;

    const smtpHost = process.env.SMTP_HOST?.trim();
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS?.trim();
    const smtpPort = Number(process.env.SMTP_PORT || 587);
    const smtpFrom = process.env.SMTP_FROM || smtpUser || 'no-reply@debitinfo.ge';

    let deliveryStatus: 'SENT_SMTP' | 'SANDBOX_LOGGED' | 'FAILED' = 'SANDBOX_LOGGED';
    let errorMessage: string | undefined;

    if (smtpHost && smtpUser && smtpPass) {
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: { user: smtpUser, pass: smtpPass },
        });
        await transporter.sendMail({
          from: smtpFrom,
          to: input.toEmail,
          subject,
          text: bodyForRecipient,
          html: htmlBody,
        });
        deliveryStatus = 'SENT_SMTP';
        this.logger.log(`SMTP credential email delivered to ${input.toEmail}`);
      } catch (err: any) {
        deliveryStatus = 'FAILED';
        errorMessage = err?.message || 'SMTP send failed';
        this.logger.error(`SMTP delivery failed for ${input.toEmail}: ${errorMessage}`);
      }
    } else {
      this.logger.log(
        `[MailService Sandbox] One-time credentials queued for ${input.toEmail} (${pageLines.length} pages)`,
      );
    }

    await this.prisma.emailOutbox.create({
      data: {
        toEmail: input.toEmail,
        recipientName: input.recipientName,
        subject,
        bodyText: maskedBodyForOutbox,
        deliveryStatus,
        errorMessage: errorMessage || null,
        sentByUserId: input.sentByUserId || null,
        sentByName: input.sentByName || null,
      },
    });

    return {
      deliveryStatus,
      toEmail: input.toEmail,
      subject,
      errorMessage,
    };
  }
}
