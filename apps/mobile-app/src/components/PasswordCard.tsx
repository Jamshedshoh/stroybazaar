import { passwordProblem } from '@stroybazaar/shared';
import { useMutation } from '@tanstack/react-query';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { changePassword } from '@/api/client';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import { Button, Card } from './ui';

/** Changing the password used with the phone and the email; other devices are signed out. */
export function PasswordCard() {
  const { t } = useTranslation();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [saved, setSaved] = useState(false);
  const problem = next ? passwordProblem(next) : null;

  const change = useMutation({
    mutationFn: () => changePassword(current, next),
    onSuccess: ({ token }) => {
      // This device keeps working with the new token; the others were signed out.
      const session = useStore.getState().session;
      if (session) useStore.getState().setSession({ ...session, token });
      setCurrent('');
      setNext('');
      setSaved(true);
    },
  });
  const field = (label: string, value: string, onChange: (value: string) => void, autoComplete: 'password' | 'new-password') => (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={(text) => {
          onChange(text);
          setSaved(false);
        }}
        secureTextEntry
        autoComplete={autoComplete}
        style={styles.input}
        accessibilityLabel={label}
      />
    </>
  );

  return (
    <Card>
      <Text style={styles.title}>{t('passwordSettings.title')}</Text>
      <Text style={styles.hint}>{t('passwordSettings.intro')}</Text>
      {saved ? <Text style={styles.saved}>{t('passwordSettings.saved')}</Text> : null}
      {field(t('passwordSettings.current'), current, setCurrent, 'password')}
      {field(t('passwordSettings.new'), next, setNext, 'new-password')}
      <Text style={problem ? styles.error : styles.hint}>
        {problem ? t(problem === 'short' ? 'auth.passwordShort' : 'auth.passwordSpecial') : t('auth.passwordHint')}
      </Text>
      <Button
        label={t('passwordSettings.save')}
        icon="key-outline"
        disabled={change.isPending || !current || !next || Boolean(problem)}
        onPress={() => change.mutate()}
      />
      {change.error ? <Text style={styles.error}>{change.error.message}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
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
});
