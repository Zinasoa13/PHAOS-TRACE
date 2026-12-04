# Rapport des tests unitaires PHAOS TRACE

- Exécution : 2026-12-04T14:51:59.899Z
- État global : **OK**
- Modules exécutés : 21
- Tests : 31 — 31 OK, 0 KO, 0 ignoré(s)

## Résultats détaillés

### abonnements
- test 1 : OK calcule une expiration et la validité restante
- test 2 : OK refuse un abonnement expiré ou suspendu

### alertes
- test 1 : OK clôture une alerte en conservant les données d’arbitrage
- test 2 : OK maintient un transfert bloqué en litige actif

### audit
- test 1 : OK enregistre un événement d’audit avec son contexte

### beneficiaires
- test 1 : OK relie le ménage à son projet et à sa distribution
- test 2 : OK expose des statuts explicites de validation d’achat

### commandes
- test 1 : OK calcule les unités mises en transit sans double comptage

### distributions
- test 1 : OK exige une preuve valide avant toute écriture
- test 2 : OK retourne les mouvements avec produit et preuves associés
- test 3 : OK enregistre le mouvement, la preuve GPS et le rattachement au ménage

### dolibarr
- test 1 : OK retrouve une fiche produit à partir du numéro de série scanné

### entrepots
- test 1 : OK agrège le stock et les unités en transit par entrepôt

### expeditions
- test 1 : OK crée une notification traçable pour un brouillon de livraison

### identity
- test 1 : OK émet un jeton d’accès lié au rôle et à la session

### imports
- test 1 : OK analyse les colonnes françaises et valide une ligne conforme
- test 2 : OK signale les colonnes obligatoires absentes sans persister

### inventaire
- test 1 : OK calcule une distance GPS et traite les coordonnées identiques

### mail
- test 1 : OK échappe les données du courriel dans le modèle de réinitialisation
- test 2 : OK refuse les liens de réinitialisation non HTTP

### organizations
- test 1 : OK liste les organisations en les triant par date

### products
- test 1 : OK autorise un agent de l’entreprise propriétaire du produit
- test 2 : OK bloque l’accès d’une autre entreprise et autorise le superadmin

### projets
- test 1 : OK fournit le référentiel complet des 24 régions

### qr
- test 1 : OK génère et vérifie une charge QR unique par numéro de série

### risk
- test 1 : OK évalue un écart manquant important comme un risque rouge
- test 2 : OK retourne un risque nul lorsque les quantités sont conformes

### stock
- test 1 : OK calcule le stock local par lot en excluant les produits distribués

### subscriptions
- test 1 : OK vérifie l’accès à une fonctionnalité du forfait actif

### transferts
- test 1 : OK détecte le volume et le sens d’un écart réceptionné
- test 2 : OK respecte la machine à états du transfert
