import { useMutation } from '@tanstack/react-query';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { requestEmailCode, requestOtp, verifyEmailCode, verifyOtp } from '@/api/client';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import { Button, Card, Chip } from './ui';

/** Phone + SMS code, or email + password + emailed code (accounts that added email sign-in). */
export function SignInForm({ reason }: { reason?: string }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  return (
    <Card>
      <Text style={styles.title}>{t('auth.title')}</Text>
      <Text style={styles.hint}>{reason ?? t('auth.hint')}</Text>
      <View style={styles.modes}>
        <Chip label={t('auth.usePhone')} selected={mode === 'phone'} onPress={() => setMode('phone')} />
        <Chip label={t('auth.useEmail')} selected={mode === 'email'} onPress={() => setMode('email')} />
      </View>
      {mode === 'phone' ? <PhoneSignIn /> : <EmailSignIn />}
    </Card>
  );
}

function PhoneSignIn() {
  const { t } = useTranslation();
  const setSession = useStore((state) => state.setSession);
  const [phone, setPhone] = useState('+992');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');

  const normalized = phone.replace(/[^\d+]/g, '');
  const send = useMutation({ mutationFn: () => requestOtp(normalized), onSuccess: () => setStep('code') });
  const verify = useMutation({
    mutationFn: () => verifyOtp(normalized, code.trim()),
    onSuccess: ({ token }) => setSession({ token, phone: normalized }),
  });
  const error = (step === 'phone' ? send.error : verify.error) as Error | null;

  return (
    <>
      {step === 'phone' ? (
        <>
          <Text style={styles.label}>{t('auth.phone')}</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            style={styles.input}
            placeholder="+992 90 000 0000"
            placeholderTextColor={colors.muted}
          />
          <Button
            label={t('auth.sendCode')}
            icon="chatbox-ellipses-outline"
            disabled={send.isPending || normalized.length < 8}
            onPress={() => send.mutate()}
          />
        </>
      ) : (
        <>
          <Text style={styles.label}>{t('auth.code', { phone: normalized })}</Text>
          <TextInput
            value={code}
            onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="sms-otp"
            style={styles.input}
            placeholder="000000"
            placeholderTextColor={colors.muted}
          />
          <Button
            label={t('auth.signIn')}
            icon="log-in-outline"
            disabled={verify.isPending || code.length !== 6}
            onPress={() => verify.mutate()}
          />
          <Button label={t('auth.changePhone')} variant="outline" small onPress={() => setStep('phone')} style={styles.secondary} />
        </>
      )}
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
    </>
  );
}

function EmailSignIn() {
  const { t } = useTranslation();
  const setSession = useStore((state) => state.setSession);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: () => requestEmailCode(email, password).then(() => email.trim().toLowerCase()),
    onSuccess: (to) => {
      setSentTo(to);
      setPassword('');
      setCode('');
    },
  });
  const verify = useMutation({
    mutationFn: (to: string) => verifyEmailCode(to, code),
    // The profile shows `phone` as "signed in as"; the email is what this login used.
    onSuccess: ({ token }, to) => setSession({ token, phone: to }),
  });
  const error = (sentTo ? verify.error : send.error) as Error | null;

  return (
    <>
      {sentTo === null ? (
        <>
          <Text style={styles.hint}>{t('auth.emailHint')}</Text>
          <Text style={styles.label}>{t('auth.email')}</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            style={styles.input}
            accessibilityLabel={t('auth.email')}
          />
          <Text style={styles.label}>{t('auth.password')}</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            style={styles.input}
            accessibilityLabel={t('auth.password')}
          />
          <Button
            label={t('auth.sendCode')}
            icon="mail-outline"
            disabled={send.isPending || !email.includes('@') || !password}
            onPress={() => send.mutate()}
          />
        </>
      ) : (
        <>
          <Text style={styles.label}>{t('auth.emailCode', { email: sentTo })}</Text>
          <TextInput
            value={code}
            onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            style={styles.input}
            placeholder="000000"
            placeholderTextColor={colors.muted}
          />
          <Button label={t('auth.signIn')} icon="log-in-outline" disabled={verify.isPending || code.length !== 6} onPress={() => verify.mutate(sentTo)} />
          <Button label={t('auth.changeEmail')} variant="outline" small onPress={() => setSentTo(null)} style={styles.secondary} />
        </>
      )}
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
    </>
  );
}

/** Shows `children` to a signed-in buyer, and the login form to anyone else. */
export function RequireSession({ children, reason }: { children: React.ReactNode; reason?: string }) {
  const session = useStore((state) => state.session);
  if (session) return <>{children}</>;
  return (
    <View style={styles.gate}>
      <SignInForm reason={reason} />
    </View>
  );
}

const styles = StyleSheet.create({
  gate: { flex: 1, padding: spacing.lg, backgroundColor: colors.background },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  hint: { fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: spacing.md, lineHeight: 19 },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 16,
    color: colors.ink,
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
  },
  secondary: { marginTop: spacing.sm },
  modes: { flexDirection: 'row', marginBottom: spacing.md },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm },
});
