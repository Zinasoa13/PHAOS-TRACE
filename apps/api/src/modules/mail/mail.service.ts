
import {
  Injectable,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

import {
  getAccountActivationTemplate,
  AccountActivationTemplateData,
} from './template/account-activation.template';

import {
  getPasswordResetTemplate,
  PasswordResetTemplateData,
} from './template/password-reset.template';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.getOrThrow<string>('MAIL_HOST');
    const port = Number(
      this.configService.get<string>('MAIL_PORT', '587'),
    );
    const user = this.configService.getOrThrow<string>('MAIL_USER');
    const password =
      this.configService.getOrThrow<string>('MAIL_PASSWORD');

    const fromName = this.configService.get<string>(
      'MAIL_FROM_NAME',
      'PHAOS TRACE',
    );

    const fromEmail =
      this.configService.getOrThrow<string>('MAIL_FROM_EMAIL');

    this.from = `"${fromName}" <${fromEmail}>`;

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {
        user,
        pass: password,
      },
    });
  }

  /**
   * Vérifie la connexion au serveur SMTP Brevo.
   */
  async verifyConnection(): Promise<boolean> {
    try {
      await this.transporter.verify();

      this.logger.log('Connexion SMTP Brevo réussie.');

      return true;
    } catch (error) {
      this.logger.error(
        'Échec de la connexion SMTP Brevo.',
        error instanceof Error ? error.stack : String(error),
      );

      return false;
    }
  }

  /**
   * Envoie un email d'activation de compte.
   */
  async sendAccountActivation(
    data: AccountActivationTemplateData,
  ): Promise<void> {
    const template = getAccountActivationTemplate(data);

    await this.sendMail({
      to: data.email,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }

  /**
   * Envoie un email de réinitialisation du mot de passe.
   */
  async sendPasswordReset(
    data: PasswordResetTemplateData,
  ): Promise<void> {
    const template = getPasswordResetTemplate(data);

    await this.sendMail({
      to: data.email,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }

  /**
   * Méthode privée centralisée pour tous les envois.
   */
  private async sendMail(options: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<void> {
    try {
      const result = await this.transporter.sendMail({
        from: this.from,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
      });

      this.logger.log(
        `Email envoyé à ${options.to}. Message ID: ${result.messageId}`,
      );
    } catch (error) {
      this.logger.error(
        `Erreur lors de l'envoi du mail à ${options.to}.`,
        error instanceof Error ? error.stack : String(error),
      );

      throw new InternalServerErrorException(
        "Impossible d'envoyer l'email pour le moment.",
      );
    }
  }
}
