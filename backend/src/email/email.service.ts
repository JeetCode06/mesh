import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';
import * as he from 'he';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(private readonly mailerService: MailerService) {}

  // validate email address doesn't contain CRLF or newlines (header injection prevention)
  private validateEmailAddress(email: string): void {
    if (/[\r\n]/.test(email)) {
      throw new BadRequestException('Invalid email address format.');
    }
  }

  // escape HTML entities in user-provided strings for safe email rendering
  private escapeHtml(text: string | undefined): string {
    if (!text) return '';
    return he.escape(text);
  }

  async sendRegistrationConfirmed(
    to: string,
    context: {
      name: string;
      eventTitle: string;
      eventDate: string;
      eventVenue: string;
      qrCodeUrl: string;
    },
  ): Promise<void> {
    this.validateEmailAddress(to);
    await this.send(
      to,
      `Your ticket for ${this.escapeHtml(context.eventTitle)} is confirmed! 🎟️`,
      'registration-confirmed',
      {
        ...context,
        name: this.escapeHtml(context.name),
        eventTitle: this.escapeHtml(context.eventTitle),
        eventVenue: this.escapeHtml(context.eventVenue),
      },
    );
  }

  async sendTeamInvite(
    to: string,
    context: {
      inviteeName: string;
      captainName: string;
      teamName: string;
      eventTitle: string;
      acceptUrl: string;
    },
  ): Promise<void> {
    this.validateEmailAddress(to);
    await this.send(
      to,
      `You've been invited to join ${this.escapeHtml(context.teamName)}`,
      'team-invite',
      {
        ...context,
        inviteeName: this.escapeHtml(context.inviteeName),
        captainName: this.escapeHtml(context.captainName),
        teamName: this.escapeHtml(context.teamName),
        eventTitle: this.escapeHtml(context.eventTitle),
      },
    );
  }

  async sendWelcome(to: string, context: { name: string }): Promise<void> {
    this.validateEmailAddress(to);
    await this.send(to, 'Welcome to Mesh! 🎓', 'welcome', {
      ...context,
      name: this.escapeHtml(context.name),
    });
  }

  /**
   * Added `recipientName` parameter so the template receives the
   * user's actual name instead of their email address.
   */
  async sendTicketEmail(
    to: string,
    eventName: string,
    qrCodeUrl: string,
    recipientName?: string,
  ): Promise<void> {
    this.validateEmailAddress(to);
    await this.send(
      to,
      `Ticket Confirmation: ${this.escapeHtml(eventName)}`,
      'registration-confirmed',
      {
        name: this.escapeHtml(recipientName ?? to),
        eventTitle: this.escapeHtml(eventName),
        eventDate: '',
        eventVenue: '',
        qrCodeUrl,
      },
    );
  }

  async sendVerificationEmail(
    to: string,
    context: { name: string; otp: string },
  ): Promise<void> {
    this.validateEmailAddress(to);
    await this.send(to, 'Verify your Mesh email', 'verify-email', {
      ...context,
      name: this.escapeHtml(context.name),
    });
  }

  async sendPasswordReset(
    to: string,
    context: { name: string; token: string },
  ): Promise<void> {
    this.validateEmailAddress(to);
    await this.send(to, 'Reset your Mesh password', 'reset-password', {
      ...context,
      name: this.escapeHtml(context.name),
    });
  }

  async sendCertificateReady(
    to: string,
    context: { name: string; eventTitle: string; certUrl: string },
  ): Promise<void> {
    this.validateEmailAddress(to);
    // Validate and escape certUrl to prevent href attribute injection
    const certUrl = context.certUrl;
    try {
      new URL(certUrl);
      // Ensure URL doesn't contain quotes or special chars that could break href
      if (/['"<>]/.test(certUrl)) {
        throw new Error('Invalid URL characters');
      }
    } catch {
      throw new Error('Invalid certificate URL format');
    }

    await this.send(
      to,
      `Your certificate for ${this.escapeHtml(context.eventTitle)} is ready! 🎖️`,
      'certificate-ready',
      {
        ...context,
        name: this.escapeHtml(context.name),
        eventTitle: this.escapeHtml(context.eventTitle),
        certUrl: certUrl, // Already validated above
      },
    );
  }

  async sendTrialReminder(
    to: string,
    context: {
      collegeName: string;
      daysLeft: number;
      upgradeUrl: string;
    },
  ): Promise<void> {
    this.validateEmailAddress(to);
    const subject =
      context.daysLeft === 0
        ? `⚠️ Your Mesh trial has expired — upgrade to keep access`
        : `⏳ Your Mesh trial ends in ${context.daysLeft} day${context.daysLeft === 1 ? '' : 's'}`;

    await this.send(to, subject, 'trial-reminder', {
      ...context,
      collegeName: this.escapeHtml(context.collegeName),
    });
  }

  async sendEventReminder(
    to: string,
    context: {
      name: string;
      eventTitle: string;
      startTime: string;
      label: string;
    },
  ): Promise<void> {
    this.validateEmailAddress(to);
    const { name, eventTitle, startTime, label } = context;

    const formattedTime = new Date(startTime).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    });

    await this.send(
      to,
      `⏰ Reminder: ${this.escapeHtml(eventTitle)} starts in ${label}`,
      'event-reminder',
      {
        name: this.escapeHtml(name),
        eventTitle: this.escapeHtml(eventTitle),
        formattedTime,
        label: this.escapeHtml(label),
      },
    );
  }

  // Send guest email verification link
  async sendGuestVerificationEmail(
    to: string,
    guestName: string,
    eventTitle: string,
    verificationToken: string,
  ): Promise<void> {
    this.validateEmailAddress(to);
    const verificationLink = `${process.env.FRONTEND_URL || 'https://mesh.local'}/verify-guest?token=${verificationToken}`;

    await this.send(
      to,
      `Verify your email for ${this.escapeHtml(eventTitle)}`,
      'guest-verify-email',
      {
        name: this.escapeHtml(guestName),
        eventTitle: this.escapeHtml(eventTitle),
        verificationLink,
      },
    );
  }

  private async send(
    to: string,
    subject: string,
    template: string,
    context: Record<string, unknown>,
  ): Promise<void> {
    if (/[\r\n]/.test(subject)) {
      throw new BadRequestException('Invalid subject line format.');
    }

    if (process.env.NODE_ENV !== 'production') {
      this.logger.log(
        `[DEV EMAIL] to=${to} subject="${subject}" context=${JSON.stringify(context)}`,
      );
    }

    try {
      await this.mailerService.sendMail({ to, subject, template, context });
      this.logger.log(`Email "${subject}" sent to ${to}`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to send "${subject}" to ${to}: ${message}`);
    }
  }
}
