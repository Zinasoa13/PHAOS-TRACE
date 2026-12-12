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
import { useAuthStore } from '../store/auth.store';
import { normaliserTelephoneMalagasy } from '../utils/telephone';
import { useColorScheme } from '@/components/useColorScheme';

type LoginMode = 'pin' | 'password';

export default function LoginScreen() {
  const [mode, setMode] = useState<LoginMode>('pin');
  const [telephone, setTelephone] = useState('');
  const [codePin, setCodePin] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const { login, loginWithPin, isLoading, error, clearError } = useAuthStore();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  const handleLogin = async () => {
    Keyboard.dismiss();
    setLocalError(null);
    clearError();

    if (mode === 'pin') {
      const telephoneNormalise = normaliserTelephoneMalagasy(telephone);
      if (!telephoneNormalise.valide) {
        setLocalError(
          telephoneNormalise.message ?? 'Numéro de téléphone invalide.',
        );
        return;
      }
      if (!codePin.trim()) {
        setLocalError('Veuillez saisir votre code PIN.');
        return;
      }

      const pin = codePin.trim();
      if (!/^\d+$/.test(pin) || (pin.length !== 4 && pin.length !== 6)) {
        setLocalError(
          'Le code PIN doit contenir 4 chiffres (agent terrain) ou 6 chiffres (revendeur).',
        );
        return;
      }

      try {
        const nextRoute = await loginWithPin(
          telephoneNormalise.valeur,
          pin,
        );
        router.replace(nextRoute as any);
      } catch (err: any) {
        setLocalError(err.message || 'Échec de connexion.');
      }
      return;
    }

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
      router.replace(nextRoute as any);
    } catch (err: any) {
      setLocalError(err.message || 'Échec de connexion.');
    }
  };

  const displayedError = localError || error;

  const switchMode = (nextMode: LoginMode) => {
    setMode(nextMode);
    setLocalError(null);
    clearError();
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={[styles.container, isDark ? styles.bgDark : styles.bgLight]}>
          <View style={styles.content}>
            <View style={styles.header}>
              <View style={styles.badgeContainer}>
                <Text style={styles.badgeText}>PHAOS TRACE</Text>
              </View>
              <Text style={[styles.title, isDark ? styles.textDark : styles.textLight]}>
                COOK<Text style={styles.accentText}>TRACE</Text>
              </Text>
              <Text style={styles.subtitle}>Opérations et traçabilité sur le terrain</Text>
            </View>

            <View style={styles.modeTabs}>
              <TouchableOpacity
                style={[styles.modeTab, mode === 'pin' && styles.modeTabActive]}
                onPress={() => switchMode('pin')}
              >
                <Text style={[styles.modeTabText, mode === 'pin' && styles.modeTabTextActive]}>
                  Téléphone + PIN
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeTab, mode === 'password' && styles.modeTabActive]}
                onPress={() => switchMode('password')}
              >
                <Text style={[styles.modeTabText, mode === 'password' && styles.modeTabTextActive]}>
                  Email / Mot de passe
                </Text>
              </TouchableOpacity>
            </View>

            {displayedError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorIcon}>⚠️</Text>
                <Text style={styles.errorText}>{displayedError}</Text>
              </View>
            ) : null}

            <View style={styles.form}>
              {mode === 'pin' ? (
                <>
                  <Text style={[styles.label, isDark ? styles.labelDark : styles.labelLight]}>
                    Numéro de téléphone
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      isDark ? styles.inputDark : styles.inputLight,
                    ]}
                    placeholder="ex: 0341234567"
                    placeholderTextColor="#8892a4"
                    keyboardType="phone-pad"
                    value={telephone}
                    onChangeText={(text) => {
                      setTelephone(text);
                      if (displayedError) {
                        setLocalError(null);
                        clearError();
                      }
                    }}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />

                  <Text style={[styles.label, isDark ? styles.labelDark : styles.labelLight, { marginTop: 16 }]}>
                    Code PIN
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      isDark ? styles.inputDark : styles.inputLight,
                    ]}
                    placeholder="••••"
                    placeholderTextColor="#8892a4"
                    keyboardType="number-pad"
                    maxLength={8}
                    value={codePin}
                    onChangeText={(text) => {
                      setCodePin(text);
                      if (displayedError) {
                        setLocalError(null);
                        clearError();
                      }
                    }}
                    secureTextEntry
                    autoCapitalize="none"
                  />
                </>
              ) : (
                <>
                  <Text style={[styles.label, isDark ? styles.labelDark : styles.labelLight]}>
                    Identifiant (Email ou Nom d&apos;utilisateur)
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      isDark ? styles.inputDark : styles.inputLight,
                    ]}
                    placeholder="ex: responsable@phaos.mg"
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
                </>
              )}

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
  flex: { flex: 1 },
  container: { flex: 1, justifyContent: 'center', padding: 24 },
  bgLight: { backgroundColor: '#f8fafc' },
  bgDark: { backgroundColor: '#0f172a' },
  content: { maxWidth: 420, width: '100%', alignSelf: 'center' },
  header: { alignItems: 'center', marginBottom: 24 },
  badgeContainer: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: 'rgba(249,115,22,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.3)',
    marginBottom: 8,
  },
  badgeText: { color: '#f97316', fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  textLight: { color: '#0f172a' },
  textDark: { color: '#f8fafc' },
  accentText: { color: '#f97316' },
  subtitle: { fontSize: 14, color: '#8892a4', marginTop: 4 },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: 'rgba(148, 163, 184, 0.15)',
    borderRadius: 10,
    padding: 4,
    marginBottom: 20,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  modeTabActive: {
    backgroundColor: '#f97316',
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748b',
  },
  modeTabTextActive: {
    color: '#ffffff',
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
  errorIcon: { fontSize: 16, marginRight: 8 },
  errorText: { flex: 1, color: '#f87171', fontSize: 13, lineHeight: 18 },
  form: { width: '100%' },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  labelLight: { color: '#475569' },
  labelDark: { color: '#94a3b8' },
  input: { height: 48, borderRadius: 8, borderWidth: 1, paddingHorizontal: 14, fontSize: 15 },
  inputLight: { backgroundColor: '#ffffff', borderColor: '#cbd5e1', color: '#0f172a' },
  inputDark: { backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc' },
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
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
});
