import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';

export interface SubscriptionBlockedBannerProps {
  /** Indique si l'abonnement du responsable entreprise est expiré ou inactif. */
  blocked: boolean;
  /** Message détaillant le motif du blocage (ex: réponse 403 SUBSCRIPTION_EXPIRED). */
  message?: string;
  /** Action optionnelle pour re-vérifier l'état de l'abonnement. */
  onRetry?: () => void;
  /** Style additionnel optionnel pour le conteneur de bannière. */
  style?: ViewStyle;
}

export interface SubscriptionBlockedGuardProps {
  blocked: boolean;
  message?: string;
  onRetry?: () => void;
  children: React.ReactNode;
}

export const SubscriptionBlockedBanner: React.FC<
  SubscriptionBlockedBannerProps
> = ({
  blocked,
  message = "Abonnement expiré ou inactif : le scan de numéro de série et la recherche de produits sont bloqués. Contactez le Superadmin pour réactivation.",
  onRetry,
  style,
}) => {
  if (!blocked) {
    return null;
  }

  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, style]}
    >
      <View style={styles.headerRow}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>SUBSCRIPTION_EXPIRED</Text>
        </View>
        <Text style={styles.title}>Accès verrouillé</Text>
      </View>

      <Text style={styles.message}>{message}</Text>

      {onRetry && (
        <TouchableOpacity
          onPress={onRetry}
          activeOpacity={0.8}
          style={styles.retryButton}
        >
          <Text style={styles.retryButtonText}>Actualiser le statut</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

/**
 * Composant garde-fou pour les écrans de scan et de recherche :
 * affiche la bannière de blocage et désactive/masque l'interaction avec les enfants
 * lorsque `blocked` est vrai.
 */
export const SubscriptionBlockedGuard: React.FC<
  SubscriptionBlockedGuardProps
> = ({ blocked, message, onRetry, children }) => {
  if (!blocked) {
    return <>{children}</>;
  }

  return (
    <View style={styles.guardContainer}>
      <SubscriptionBlockedBanner
        blocked={blocked}
        message={message}
        onRetry={onRetry}
      />
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        style={styles.disabledContent}
      >
        {children}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  badge: {
    backgroundColor: '#DC2626',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  title: {
    color: '#991B1B',
    fontSize: 15,
    fontWeight: '700',
  },
  message: {
    color: '#7F1D1D',
    fontSize: 13,
    lineHeight: 18,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    backgroundColor: '#991B1B',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  guardContainer: {
    flex: 1,
  },
  disabledContent: {
    opacity: 0.35,
  },
});

export default SubscriptionBlockedBanner;