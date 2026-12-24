import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formStyles } from '@/components/Field';
import { Button } from '@/components/ui';
import { logOut } from '@/api/client';
import { useT } from '@/i18n';
import { useSession } from '@/store/session';
import { colors, spacing } from '@/theme';

/** Signed in, but this phone number is not staff of any supplier (website /no-access). */
export default function NoAccessScreen() {
  const { t } = useT();
  const { phone } = useSession();
  return (
    <View style={styles.root}>
      <Ionicons name="lock-closed-outline" size={40} color={colors.primaryDark} />
      <Text style={[formStyles.title, styles.center]}>{t('noAccess.title')}</Text>
      <Text style={[formStyles.hint, styles.center]}>{t('noAccess.body')}</Text>
      {phone ? <Text style={styles.phone}>{t('account.signedInAs', { phone })}</Text> : null}
      <Button label={t('nav.logout')} icon="log-out-outline" onPress={() => void logOut()} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm, backgroundColor: colors.background },
  center: { textAlign: 'center' },
  phone: { fontSize: 13, color: colors.muted, marginBottom: spacing.md },
});
