import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

export interface ExpeditionLivraisonBrouillonCreeEvent {
  expeditionId: string;
  commandeId: string;
  referenceDolibarr: string;
  bonCommandeRef: string;
  bonLivraisonRef: string | null;
  bonLivraisonUrl: string | null;
  quantiteLivree: number;
  quantiteBrouillonDeduction: number;
  dateLivraison: Date;
  dolibarrNotifie: boolean;
  dolibarrEnFileAttente: boolean;
}

export interface NotificationSuperadminBrouillon {
  id: string;
  type: 'expedition.livraison.brouillon_cree';
  titre: string;
  message: string;
  expeditionId: string;
  commandeId: string;
  referenceDolibarr: string;
  bonLivraisonRef: string | null;
  quantiteBrouillonDeduction: number;
  creeAt: Date;
}

@Injectable()
export class ExpeditionsListener {
  private readonly logger = new Logger(ExpeditionsListener.name);
  private readonly notificationsSuperadmin: NotificationSuperadminBrouillon[] = [];

  @OnEvent('expedition.livraison.brouillon_cree')
  handleLivraisonBrouillonCree(
    payload: ExpeditionLivraisonBrouillonCreeEvent,
  ): void {
    const notification: NotificationSuperadminBrouillon = {
      id: `${payload.expeditionId}-${Date.now()}`,
      type: 'expedition.livraison.brouillon_cree',
      titre: `Brouillon de stock à valider — ${payload.referenceDolibarr}`,
      message: `Livraison constatée (${payload.quantiteBrouillonDeduction} unité(s) en brouillon de déduction)${payload.bonLivraisonRef ? ` • BL ${payload.bonLivraisonRef}` : ''}. En attente de validation Superadmin.`,
      expeditionId: payload.expeditionId,
      commandeId: payload.commandeId,
      referenceDolibarr: payload.referenceDolibarr,
      bonLivraisonRef: payload.bonLivraisonRef,
      quantiteBrouillonDeduction: payload.quantiteBrouillonDeduction,
      creeAt: new Date(),
    };

    this.notificationsSuperadmin.unshift(notification);
    if (this.notificationsSuperadmin.length > 100) {
      this.notificationsSuperadmin.length = 100;
    }

    this.logger.log(
      `[NOTIFICATION SUPERADMIN] ${notification.titre} — brouillon=${payload.quantiteBrouillonDeduction} — BL=${payload.bonLivraisonRef ?? 'N/A'}`,
    );
  }

  listerNotificationsSuperadmin(): NotificationSuperadminBrouillon[] {
    return [...this.notificationsSuperadmin];
  }
}