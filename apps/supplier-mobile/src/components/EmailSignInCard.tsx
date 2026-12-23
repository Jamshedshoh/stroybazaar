import { passwordProblem } from '@stroybazaar/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { auth } from '@/api/client';
import { useT } from '@/i18n';
import { colors, spacing } from '@/theme';
import { Field, FormError } from './Field';
import { Button } from './ui';

/**
 * Adding or changing email sign-in for the signed-in account, as on the supplier website:
 * the email, a code sent to it, then a password of 12+ characters with a special character.
 */
export function EmailSignInCard({ email }: { email: string | null }) {
  const { t } = useT();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [address, setAddress] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const problem = password ? passwordProblem(password) : null;

  const reset = () => {
    setSentTo(null);
    setCode('');
    setPassword('');
    send.reset();
    confirm.reset();
  };
  const send = useMutation({
    mutationFn: () => auth.requestEmailLink(address).then(() => address.trim().toLowerCase()),
    onSuccess: setSentTo,
  });
  const confirm = useMutation({
    mutationFn: (to: string) => auth.confirmEmailLink(to, code, password),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['me'] });
      setSaved(true);
      setOpen(false);
      reset();
    },
  });

  return (
    <View>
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
          <Field label={t('emailSignIn.address')} value={address} onChangeText={setAddress} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <FormError message={send.error?.message} />
          <Button label={t('emailSignIn.sendCode')} icon="mail-outline" disabled={send.isPending || !address.includes('@')} onPress={() => send.mutate()} />
          <Button label={t('emailSignIn.cancel')} variant="outline" small style={styles.gap} onPress={() => { setOpen(false); reset(); }} />
        </>
      ) : (
        <>
          <Text style={styles.hint}>{t('emailSignIn.codeSent', { email: sentTo })}</Text>
          <Field
            label={t('emailSignIn.code')}
            value={code}
            onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            placeholder="000000"
          />
          <Field
            label={t('emailSignIn.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            error={problem ? t(problem === 'short' ? 'password.short' : 'password.special') : null}
          />
          <Text style={styles.hint}>{t('emailSignIn.passwordHint')}</Text>
          <FormError message={confirm.error?.message} />
          <Button
            label={t('emailSignIn.save')}
            icon="checkmark"
            disabled={confirm.isPending || code.length !== 6 || !password || Boolean(problem)}
            onPress={() => confirm.mutate(sentTo)}
          />
          <Button label={t('emailSignIn.cancel')} variant="outline" small style={styles.gap} onPress={() => { setOpen(false); reset(); }} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  text: { fontSize: 14, color: colors.ink, marginBottom: spacing.sm },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm, lineHeight: 19 },
  saved: { color: colors.success, fontSize: 13, marginBottom: spacing.sm },
  gap: { marginTop: spacing.sm },
});
