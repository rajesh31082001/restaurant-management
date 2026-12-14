import { Injectable, Logger } from '@nestjs/common';

export interface DispatchedAuthEmail {
  type: 'verification' | 'password_reset';
  email: string;
  name: string;
  token: string;
}

/**
 * Email dispatch port for authentication flows (verification and password reset).
 * Phase 2 provides a structured non-sending stub until an external email provider
 * (e.g. Amazon SES) is integrated; raw tokens are never logged or returned over HTTP.
 */
@Injectable()
export class AuthEmailService {
  private readonly logger = new Logger(AuthEmailService.name);

  async sendEmailVerification(
    email: string,
    _name: string,
    _token: string,
  ): Promise<void> {
    this.logger.log(
      `Email verification queued for ${email} (email delivery provider not configured in Phase 2)`,
    );
  }

  async sendPasswordReset(
    email: string,
    _name: string,
    _token: string,
  ): Promise<void> {
    this.logger.log(
      `Password reset queued for ${email} (email delivery provider not configured in Phase 2)`,
    );
  }

  async sendStaffInvitation(
    email: string,
    restaurantName: string,
    _token: string,
  ): Promise<void> {
    this.logger.log(
      `Staff invitation queued for ${email} (${restaurantName}) (email delivery provider not configured)`,
    );
  }
}
