import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  TouchableWithoutFeedback,
  Keyboard,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { useAuthStore } from '../src/store/auth.store';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';

export default function LoginScreen() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const { login, isLoading, error, clearError } = useAuthStore();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  const handleLogin = async () => {
    Keyboard.dismiss();
    setLocalError(null);
    clearError();

    if (!identifier.trim()) {
      setLocalError("Veuillez saisir votre email ou votre nom d'utilisateur.");
      return;
    }
    if (!password) {
      setLocalError('Veuillez saisir votre mot de passe.');
      return;
    }

    try {
      const nextRoute = await login(identifier.trim(), password);
      // Redirection automatique vers l'accueil métier selon le rôle
      router.replace(nextRoute as any);
    } catch (err: any) {
      setLocalError(err.message || 'Échec de connexion.');
    }
  };

  const displayedError = localError || error;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={[styles.container, isDark ? styles.bgDark : styles.bgLight]}>
          <View style={styles.content}>
            {/* Logo / Header */}
            <View style={styles.header}>
              <View style={styles.badgeContainer}>
                <Text style={styles.badgeText}>PHAOS TRACE</Text>
              </View>
              <Text style={[styles.title, isDark ? styles.textDark : styles.textLight]}>
                COOK<Text style={styles.accentText}>TRACE</Text>
              </Text>
              <Text style={styles.subtitle}>Opérations et traçabilité sur le terrain</Text>
            </View>

            {/* Bannière d'erreur non-bloquante */}
            {displayedError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorIcon}>⚠️</Text>
                <Text style={styles.errorText}>{displayedError}</Text>
              </View>
            ) : null}

            {/* Formulaire */}
            <View style={styles.form}>
              <Text style={[styles.label, isDark ? styles.labelDark : styles.labelLight]}>
                Identifiant (Email ou Nom d'utilisateur)
              </Text>
              <TextInput
                style={[
                  styles.input,
                  isDark ? styles.inputDark : styles.inputLight,
                ]}
                placeholder="ex: agent.terrain ou agent@phaos.mg"
                placeholderTextColor="#8892a4"
                value={identifier}
                onChangeText={(text) => {
                  setIdentifier(text);
                  if (displayedError) {
                    setLocalError(null);
                    clearError();
                  }
                }}
                autoCapitalize="none"
                autoCorrect={false}
              />

              <Text style={[styles.label, isDark ? styles.labelDark : styles.labelLight, { marginTop: 16 }]}>
                Mot de passe
              </Text>
              <TextInput
                style={[
                  styles.input,
                  isDark ? styles.inputDark : styles.inputLight,
                ]}
                placeholder="••••••••"
                placeholderTextColor="#8892a4"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  if (displayedError) {
                    setLocalError(null);
                    clearError();
                  }
                }}
                secureTextEntry
                autoCapitalize="none"
              />

              {/* Bouton de connexion */}
              <TouchableOpacity
                style={[styles.button, isLoading && styles.buttonDisabled]}
                onPress={handleLogin}
                disabled={isLoading}
                activeOpacity={0.8}
              >
                {isLoading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.buttonText}>Se connecter</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  bgLight: {
    backgroundColor: '#f8fafc',
  },
  bgDark: {
    backgroundColor: '#0f172a',
  },
  content: {
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
  },
  badgeContainer: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: 'rgba(249,115,22,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.3)',
    marginBottom: 8,
  },
  badgeText: {
    color: '#f97316',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  textLight: {
    color: '#0f172a',
  },
  textDark: {
    color: '#f8fafc',
  },
  accentText: {
    color: '#f97316',
  },
  subtitle: {
    fontSize: 14,
    color: '#8892a4',
    marginTop: 4,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: 8,
    padding: 12,
    marginBottom: 20,
  },
  errorIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  errorText: {
    flex: 1,
    color: '#f87171',
    fontSize: 13,
    lineHeight: 18,
  },
  form: {
    width: '100%',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  labelLight: {
    color: '#475569',
  },
  labelDark: {
    color: '#94a3b8',
  },
  input: {
    height: 48,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  inputLight: {
    backgroundColor: '#ffffff',
    borderColor: '#cbd5e1',
    color: '#0f172a',
  },
  inputDark: {
    backgroundColor: '#1e293b',
    borderColor: '#334155',
    color: '#f8fafc',
  },
  button: {
    height: 48,
    backgroundColor: '#f97316',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
    shadowColor: '#f97316',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
});
