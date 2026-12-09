import { useEffect } from 'react';
import { useRouter, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getAgentTypeLabel } from '../services/auth.service';
import {
  estAgentTerrainPhaos,
  estProfilRevendeur,
} from '../navigation/roleRoutes';
import { useAuthStore } from '../store/auth.store';

interface CanalTerrainProps {
  titre: string;
  description: string;
  icone: string;
  route: Href;
  couleur: string;
}

const CANAUX_AGENT_TERRAIN: CanalTerrainProps[] = [
  {
    titre: 'Vente à revendeur',
    description:
      'Enregistrer une vente à un revendeur et générer automatiquement son compte et code PIN.',
    icone: '🏪',
    route: '/ventes/revendeur' as Href,
    couleur: '#ea580c',
  },
  {
    titre: 'Vente à un client final (ménage)',
    description:
      'Sélectionner un ménage au statut « Non validée » et finaliser la vente.',
    icone: '🏠',
    route: '/ventes/menage-agent' as Href,
    couleur: '#0f766e',
  },
  {
    titre: 'Distribution',
    description: 'Scanner un équipement et enregistrer une remise au bénéficiaire.',
    icone: '📦',
    route: '/distributions/new' as Href,
    couleur: '#1d4ed8',
  },
];

/**
 * Écran de choix de canal pour les Agents Terrain simples.
 * Les profils Revendeur sont redirigés directement vers /ventes/client-final.
 */
export function CanalTerrainScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  const estRevendeur = estProfilRevendeur(
    user?.role?.name,
    user?.agentType,
    user?.subRole || user?.sous_role,
  );
  const estPhaos = estAgentTerrainPhaos(
    user?.role?.name,
    user?.agentType,
    user?.subRole || user?.sous_role,
  );
  const canauxVisibles: CanalTerrainProps[] = estPhaos
    ? [
        ...CANAUX_AGENT_TERRAIN,
        {
          titre: 'Retour SAV',
          description:
            'Enregistrer le retour d’un foyer (scan QR/série, motif, photos, GPS).',
          icone: '↩️',
          route: '/sav/retour' as Href,
          couleur: '#b91c1c',
        },
        {
          titre: 'Rebut SAV',
          description:
            'Déclarer un équipement irréparable hors service (photos, motif, blocage).',
          icone: '🗑️',
          route: '/sav/rebut' as Href,
          couleur: '#7f1d1d',
        },
        {
          titre: "Suivi d'usage SAV",
          description:
            'Évaluer la sensibilisation, l’utilisation/incident et la satisfaction client.',
          icone: '⭐',
          route: '/sav/suivi-usage' as Href,
          couleur: '#2563eb',
        },
      ]
    : CANAUX_AGENT_TERRAIN;

  useEffect(() => {
    if (estRevendeur) {
      router.replace('/ventes/client-final' as Href);
    }
  }, [estRevendeur, router]);

  const nomComplet =
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    user?.username ||
    'Agent terrain';

  async function handleLogout() {
    await logout();
    router.replace('/LoginScreen' as Href);
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.topBar}>
        <View style={styles.roleInfo}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {getAgentTypeLabel(user?.agentType).toUpperCase()} • ESPACE TERRAIN
            </Text>
          </View>
          <Text style={styles.userName}>{nomComplet}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void handleLogout()}
          style={styles.logoutBtn}
        >
          <Text style={styles.logoutText}>Déconnexion</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Choisir un canal d’opération</Text>
        <Text style={styles.subtitle}>
          Sélectionnez le flux à exécuter. Vous pourrez revenir à cet écran pour changer de canal.
        </Text>

        {canauxVisibles.map((canal) => (
          <Pressable
            key={canal.titre}
            accessibilityRole="button"
            onPress={() => router.push(canal.route)}
            style={({ pressed }) => [
              styles.card,
              { borderLeftColor: canal.couleur },
              pressed && styles.cardPressed,
            ]}
          >
            <Text style={styles.cardIcon}>{canal.icone}</Text>
            <View style={styles.cardBody}>
              <Text style={styles.cardTitle}>{canal.titre}</Text>
              <Text style={styles.cardDescription}>{canal.description}</Text>
            </View>
            <Text style={[styles.chevron, { color: canal.couleur }]}>›</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export default CanalTerrainScreen;

const styles = StyleSheet.create({
  wrapper: { flex: 1, backgroundColor: '#f1f5f9' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 12,
    backgroundColor: '#0f172a',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    gap: 8,
  },
  roleInfo: { flex: 1, gap: 4 },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(249,115,22,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.45)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: { color: '#fb923c', fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  userName: { color: '#f8fafc', fontSize: 14, fontWeight: '600' },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
  },
  logoutText: { color: '#e2e8f0', fontSize: 12, fontWeight: '700' },
  content: { padding: 18, gap: 12 },
  title: { fontSize: 24, fontWeight: '800', color: '#0f172a' },
  subtitle: { color: '#475569', lineHeight: 20, marginBottom: 6 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderLeftWidth: 5,
    padding: 16,
  },
  cardPressed: { opacity: 0.75 },
  cardIcon: { fontSize: 28 },
  cardBody: { flex: 1, gap: 3 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
  cardDescription: { fontSize: 13, color: '#64748b', lineHeight: 18 },
  chevron: { fontSize: 30, fontWeight: '300', lineHeight: 32 },
});
