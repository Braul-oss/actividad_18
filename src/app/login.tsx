import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CredentialsValidationError, signIn, signUp } from '../api/auth';
import { toUserMessage } from '../api/errors';
import { isSupabaseConfigured, NOT_CONFIGURED_MESSAGE } from '../api/supabase';
import { FormField } from '../components/FormField';
import { StateView } from '../components/StateView';
import { colors, radius, spacing } from '../theme';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, type CredentialErrors } from '../utils/reportValidation';

type Mode = 'sign-in' | 'sign-up';

export default function LoginScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<CredentialErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const isSignUp = mode === 'sign-up';
  const title = isSignUp ? 'Crear cuenta' : 'Iniciar sesión';

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/reports');
  };

  const submit = async () => {
    Keyboard.dismiss();
    setFieldErrors({});
    setError(null);
    setInfo(null);
    setSending(true);
    try {
      if (isSignUp) {
        const hasSession = await signUp({ email, password });
        if (!hasSession) {
          setPassword('');
          setMode('sign-in');
          setInfo('Te enviamos un correo para confirmar la cuenta. Después podrás iniciar sesión.');
          return;
        }
      } else {
        await signIn({ email, password });
      }
      leave();
    } catch (e) {
      setPassword('');
      if (e instanceof CredentialsValidationError) setFieldErrors(e.fields);
      else setError(toUserMessage(e));
    } finally {
      setSending(false);
    }
  };

  const switchMode = () => {
    setMode(isSignUp ? 'sign-in' : 'sign-up');
    setFieldErrors({});
    setError(null);
    setInfo(null);
  };

  if (!isSupabaseConfigured) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
        <Stack.Screen options={{ title: 'Acceso' }} />
        <StateView
          testID="state-not-configured"
          variant="error"
          title={NOT_CONFIGURED_MESSAGE.title}
          message={NOT_CONFIGURED_MESSAGE.message}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>
          {isSignUp
            ? 'Crea una cuenta para enviar reportes de clima desde cualquier dispositivo.'
            : 'Inicia sesión para enviar y editar tus reportes de clima.'}
        </Text>
        {info ? (
          <View style={styles.info} testID="login-info" accessibilityRole="alert">
            <Text style={styles.infoText}>{info}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox} testID="login-error" accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
        <FormField
          testID="login-email"
          label="Correo"
          value={email}
          onChangeText={setEmail}
          error={fieldErrors.email}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          maxLength={254}
          editable={!sending}
        />
        <FormField
          testID="login-password"
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          error={fieldErrors.password}
          hint={isSignUp ? `Al menos ${PASSWORD_MIN_LENGTH} caracteres.` : undefined}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={isSignUp ? 'new-password' : 'current-password'}
          textContentType={isSignUp ? 'newPassword' : 'password'}
          maxLength={PASSWORD_MAX_LENGTH + 1}
          editable={!sending}
          onSubmitEditing={submit}
        />
        <Pressable
          testID="login-submit"
          onPress={submit}
          disabled={sending}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, sending && styles.buttonDisabled]}
        >
          <Text style={styles.buttonText}>{sending ? 'Enviando…' : title}</Text>
        </Pressable>
        <Pressable testID="login-switch" onPress={switchMode} disabled={sending} accessibilityRole="button" hitSlop={10}>
          <Text style={styles.link}>{isSignUp ? 'Ya tengo cuenta: iniciar sesión' : 'No tengo cuenta: crear una'}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg },
  intro: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  info: { backgroundColor: '#E3F6E8', borderRadius: radius.md, padding: spacing.md },
  infoText: { color: '#1B6B34', fontSize: 13, lineHeight: 18 },
  errorBox: { backgroundColor: colors.dangerBg, borderRadius: radius.md, padding: spacing.md },
  errorText: { color: colors.danger, fontSize: 13, lineHeight: 18 },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  buttonPressed: { backgroundColor: colors.primaryDark },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: colors.onPrimary, fontWeight: '700', fontSize: 15 },
  link: { textAlign: 'center', color: colors.primary, fontWeight: '600', fontSize: 14 },
});
