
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
  private readonly transporter: Transporter | null;
  private readonly from: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('MAIL_HOST');
    const port = Number(
      this.configService.get<string>('MAIL_PORT', '587'),
    );
    const user = this.configService.get<string>('MAIL_USER');
    const password = this.configService.get<string>('MAIL_PASSWORD');

    const fromName = this.configService.get<string>(
      'MAIL_FROM_NAME',
      'PHAOS TRACE',
    );

    const fromEmail =
      this.configService.get<string>('MAIL_FROM_EMAIL', 'noreply@phaos.mg');

    this.from = `"${fromName}" <${fromEmail}>`;

    if (host && user && password) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: {
          user,
          pass: password,
        },
      });
    } else {
      this.transporter = null;
      this.logger.warn(
        'Configuration SMTP (MAIL_HOST/MAIL_USER/MAIL_PASSWORD) absente : envoi d’e-mails désactivé.',
      );
    }
  }

  /**
   * Vérifie la connexion au serveur SMTP Brevo.
   */
  async verifyConnection(): Promise<boolean> {
    if (!this.transporter) {
      return false;
    }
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
   * Envoie les accès générés (identifiant + mot de passe) à un compte
   * institutionnel (Ministère / Responsable d'entreprise).
   */
  async sendInstitutionalCredentials(data: {
    name: string;
    email: string;
    username: string;
    password: string;
    roleLabel: string;
    organisationNom: string;
    dolibarrTiersId?: string | null;
    lienConnexion?: string;
  }): Promise<void> {
    const escapeHtml = (val: string) =>
      val.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));

    const lien =
      data.lienConnexion ||
      this.configService.get<string>('FRONTEND_URL', 'http://localhost:5173');

    const subject = `PHAOS TRACE — Vos accès ${data.roleLabel} (${data.organisationNom})`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
        <h2 style="color: #174c70;">Bienvenue sur PHAOS TRACE</h2>
        <p>Bonjour <strong>${escapeHtml(data.name)}</strong>,</p>
        <p>Vos identifiants d'accès pour <strong>${escapeHtml(data.organisationNom)}</strong> (${escapeHtml(data.roleLabel)}) ont été générés :</p>
        <ul>
          <li><strong>Email :</strong> ${escapeHtml(data.email)}</li>
          <li><strong>Nom d'utilisateur :</strong> ${escapeHtml(data.username)}</li>
          <li><strong>Mot de passe temporaire :</strong> <code>${escapeHtml(data.password)}</code></li>
          ${data.dolibarrTiersId ? `<li><strong>Référence Dolibarr :</strong> ${escapeHtml(data.dolibarrTiersId)}</li>` : ''}
        </ul>
        <p><a href="${escapeHtml(lien)}" style="display: inline-block; background: #174c70; color: #ffffff; padding: 10px 18px; border-radius: 6px; text-decoration: none;">Accéder à la plateforme</a></p>
        <p>Veuillez modifier votre mot de passe lors de votre première connexion.</p>
      </div>
    `;
    const text = [
      `Bonjour ${data.name},`,
      `Vos identifiants PHAOS TRACE pour ${data.organisationNom} (${data.roleLabel}) :`,
      `- Email : ${data.email}`,
      `- Nom d'utilisateur : ${data.username}`,
      `- Mot de passe temporaire : ${data.password}`,
      data.dolibarrTiersId ? `- Référence Dolibarr : ${data.dolibarrTiersId}` : '',
      `- Accès à la plateforme : ${lien}`,
    ]
      .filter(Boolean)
      .join('\n');

    await this.sendMail({
      to: data.email,
      subject,
      html,
      text,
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
    if (!this.transporter) {
      throw new InternalServerErrorException(
        'Configuration SMTP absente (MAIL_HOST / MAIL_USER / MAIL_PASSWORD).',
      );
    }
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
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Erreur lors de l'envoi du mail à ${options.to}.`,
        error instanceof Error ? error.stack : String(error),
      );

      throw new InternalServerErrorException(
        `Échec SMTP (${detail}).`,
      );
    }
  }
}
