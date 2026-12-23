import { passwordProblem } from '@stroybazaar/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { confirmEmailLink, fetchMe, requestEmailLink } from '@/api/client';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import { Button, Card } from './ui';

/**
 * Adding or changing email sign-in for the signed-in buyer: the email, a code sent to it, then a
 * password of 12+ characters with a special character.
 */
export function EmailSignInCard() {
  const { t } = useTranslation();
  const client = useQueryClient();
  // Keyed by the login, so another account signing in on this phone never sees this one's email.
  const token = useStore((state) => state.session?.token);
  const me = useQuery({ queryKey: ['me', token], queryFn: fetchMe, enabled: Boolean(token) });
  const email = me.data?.email ?? null;
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [address, setAddress] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const problem = password ? passwordProblem(password) : null;

  const close = () => {
    setOpen(false);
    setSentTo(null);
    setCode('');
    setPassword('');
    send.reset();
    confirm.reset();
  };
  const send = useMutation({
    mutationFn: () => requestEmailLink(address).then(() => address.trim().toLowerCase()),
    onSuccess: setSentTo,
  });
  const confirm = useMutation({
    mutationFn: (to: string) => confirmEmailLink(to, code, password),
    onSuccess: (user) => {
      client.setQueryData(['me', token], user);
      setSaved(true);
      close();
    },
  });
  const error = (sentTo ? confirm.error : send.error) as Error | null;

  return (
    <Card>
      <Text style={styles.title}>{t('emailSignIn.title')}</Text>
      {email ? <Text style={styles.text}>{t('emailSignIn.current', { email })}</Text> : null}
      {saved && !open ? <Text style={styles.saved}>{t('emailSignIn.saved')}</Text> : null}
      {!open ? (
        <>
          {!email ? <Text style={styles.hint}>{t('emailSignIn.intro')}</Text> : null}
          <Button
            label={t(email ? 'emailSignIn.change' : 'emailSignIn.add')}
            icon="mail-outline"
            variant="outline"
            onPress={() => {
              setSaved(false);
              setAddress(email ?? '');
              setOpen(true);
            }}
          />
        </>
      ) : sentTo === null ? (
        <>
          <Text style={styles.hint}>{t('emailSignIn.intro')}</Text>
          <Text style={styles.label}>{t('emailSignIn.address')}</Text>
          <TextInput
            value={address}
            onChangeText={setAddress}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            style={styles.input}
            accessibilityLabel={t('emailSignIn.address')}
          />
          <Button label={t('emailSignIn.sendCode')} icon="mail-outline" disabled={send.isPending || !address.includes('@')} onPress={() => send.mutate()} />
          <Button label={t('emailSignIn.cancel')} variant="outline" small style={styles.gap} onPress={close} />
        </>
      ) : (
        <>
          <Text style={styles.hint}>{t('emailSignIn.codeSent', { email: sentTo })}</Text>
          <Text style={styles.label}>{t('emailSignIn.code')}</Text>
          <TextInput
            value={code}
            onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            style={styles.input}
            placeholder="000000"
            placeholderTextColor={colors.muted}
            accessibilityLabel={t('emailSignIn.code')}
          />
          <Text style={styles.label}>{t('emailSignIn.password')}</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            style={styles.input}
            accessibilityLabel={t('emailSignIn.password')}
          />
          <Text style={problem ? styles.error : styles.hint}>
            {problem ? t(problem === 'short' ? 'emailSignIn.passwordShort' : 'emailSignIn.passwordSpecial') : t('emailSignIn.passwordHint')}
          </Text>
          <Button
            label={t('emailSignIn.save')}
            icon="checkmark"
            disabled={confirm.isPending || code.length !== 6 || !password || Boolean(problem)}
            onPress={() => confirm.mutate(sentTo)}
          />
          <Button label={t('emailSignIn.cancel')} variant="outline" small style={styles.gap} onPress={close} />
        </>
      )}
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  text: { fontSize: 14, color: colors.ink, marginBottom: spacing.sm },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm, lineHeight: 19 },
  saved: { color: colors.success, fontSize: 13, marginBottom: spacing.sm },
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
  error: { color: colors.danger, fontSize: 13, marginBottom: spacing.sm },
  gap: { marginTop: spacing.sm },
});
