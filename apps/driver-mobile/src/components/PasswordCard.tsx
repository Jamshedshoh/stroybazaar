import { passwordProblem } from '@stroybazaar/shared';
import { useMutation } from '@tanstack/react-query';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { auth } from '@/api/client';
import { useT } from '@/i18n';
import { useSession } from '@/store/session';
import { colors, spacing } from '@/theme';
import { Field, FormError } from './Field';
import { Button } from './ui';

/** Changing the password used with the phone and the email; other devices are signed out. */
export function PasswordCard() {
  const { t } = useT();
  const replaceToken = useSession((state) => state.replaceToken);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [saved, setSaved] = useState(false);
  const problem = next ? passwordProblem(next) : null;

  const change = useMutation({
    mutationFn: () => auth.changePassword(current, next),
    onSuccess: ({ token }) => {
      // This device keeps working with the new token; the others were signed out.
      replaceToken(token);
      setCurrent('');
      setNext('');
      setSaved(true);
    },
  });

  return (
    <View>
      <Text style={styles.title}>{t('passwordSettings.title')}</Text>
      <Text style={styles.hint}>{t('passwordSettings.intro')}</Text>
      {saved ? <Text style={styles.saved}>{t('passwordSettings.saved')}</Text> : null}
      <Field
        label={t('passwordSettings.current')}
        value={current}
        onChangeText={(value) => { setCurrent(value); setSaved(false); }}
        secureTextEntry
        autoComplete="password"
      />
      <Field
        label={t('passwordSettings.new')}
        value={next}
        onChangeText={(value) => { setNext(value); setSaved(false); }}
        secureTextEntry
        autoComplete="new-password"
        error={problem ? t(problem === 'short' ? 'password.short' : 'password.special') : null}
      />
      <Text style={styles.hint}>{t('login.passwordHint')}</Text>
      <FormError message={change.error?.message} />
      <Button
        label={t('passwordSettings.save')}
        icon="key-outline"
        disabled={change.isPending || !current || !next || Boolean(problem)}
        onPress={() => change.mutate()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm, lineHeight: 19 },
  saved: { color: colors.success, fontSize: 13, marginBottom: spacing.sm },
});
