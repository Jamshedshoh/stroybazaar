import { useMutation } from '@tanstack/react-query';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ApiError, auth } from '@/api/client';
import { Field, FormError, formStyles } from '@/components/Field';
import { Button, Card } from '@/components/ui';
import { LanguagePicker } from '@/components/LanguagePicker';
import { useT } from '@/i18n';
import { useSession } from '@/store/session';
import { colors, radius, spacing } from '@/theme';
import { normalizePhone } from '@/utils/phone';

/** Phone + SMS code, like the supplier website's login. */
export default function SignInScreen() {
  const { t } = useT();
  const signIn = useSession((state) => state.signIn);
  const [phone, setPhone] = useState('+992 ');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: (to: string) => auth.requestOtp(to).then(() => to),
    onSuccess: (to) => {
      setSentTo(to);
      setCode('');
    },
  });
  const verify = useMutation({
    mutationFn: (to: string) => auth.verifyOtp(to, code).then(({ token }) => ({ token, to })),
    onSuccess: ({ token, to }) => signIn(token, to),
  });
  const error = (sentTo ? verify.error : send.error) as Error | null;
  // Not staff of any supplier: the website's explanation, not the api's terse message.
  const message = error instanceof ApiError && error.code === 'NO_SUPPLIER' ? t('noAccess.body') : error?.message;
  const digits = phone.replace(/\D/g, '');

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Ionicons name="business" size={26} color={colors.white} />
          </View>
          <Text style={styles.brandName}>{t('app.title')}</Text>
        </View>
        <Card>
          <Text style={formStyles.title}>{t('login.title')}</Text>
          <Text style={formStyles.hint}>{t('login.subtitle')}</Text>
          {sentTo === null ? (
            <>
              <Field
                label={t('login.phone')}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                autoComplete="tel"
                placeholder="+992 92 555 01 01"
              />
              <Button
                label={t('login.sendCode')}
                icon="chatbox-ellipses-outline"
                disabled={send.isPending || digits.length < 9}
                onPress={() => send.mutate(normalizePhone(phone))}
              />
            </>
          ) : (
            <>
              <Text style={formStyles.hint}>{t('login.codeSent', { phone: sentTo })}</Text>
              <Field
                label={t('login.code')}
                value={code}
                onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                autoComplete="sms-otp"
                placeholder="000000"
              />
              <Button
                label={t('login.verify')}
                icon="log-in-outline"
                disabled={verify.isPending || code.length !== 6}
                onPress={() => verify.mutate(sentTo)}
              />
              <Button
                label={t('login.changePhone')}
                variant="outline"
                small
                style={styles.secondary}
                onPress={() => {
                  setSentTo(null);
                  verify.reset();
                }}
              />
            </>
          )}
          <FormError message={message} />
          {__DEV__ ? <Text style={styles.dev}>{t('login.devHint')}</Text> : null}
        </Card>
        <LanguagePicker />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: 64, gap: spacing.lg },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  logo: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 18, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  secondary: { marginTop: spacing.sm },
  dev: { fontSize: 12, color: colors.muted, marginTop: spacing.md },
});
