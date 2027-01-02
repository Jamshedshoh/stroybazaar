import { useMutation } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { askToDelete, WEBSITE_URL } from '@/api/client';
import { FormError } from '@/components/Field';
import { LanguagePicker } from '@/components/LanguagePicker';
import { openSettings } from '@/components/SharingBar';
import { PasswordCard } from '@/components/PasswordCard';
import { Button, Card } from '@/components/ui';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation';
import { decide, logOut } from '@/sharing/share';
import { useSession } from '@/store/session';
import { useAgreed, useSharing } from '@/store/sharing';
import { colors, spacing } from '@/theme';

export default function ProfileScreen() {
  const { t } = useT();
  const navigation = useNavigation<Nav>();
  const phone = useSession((state) => state.phone);
  const agreed = useAgreed();
  const state = useSharing((sharing) => sharing.state);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // In English for StroyBazaar's staff; the number is the account's own, so nobody can ask for someone else.
  const remove = useMutation({ mutationFn: () => askToDelete(`Delete my account (drivers' app): ${phone ?? ''}`) });
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={styles.phone}>{phone}</Text>
        <LanguagePicker />
      </Card>
      <Card style={styles.gap}>
        <Text style={styles.title}>{t('share.title')}</Text>
        <Text style={styles.text}>{t(agreed !== true ? 'share.off' : state === 'off' ? 'share.ready' : `share.${state}`)}</Text>
        {agreed === true ? (
          <>
            <Text style={styles.muted}>{t('share.battery')}</Text>
            <Button label={t('share.settings')} variant="outline" small onPress={() => openSettings(state)} />
            <Button label={t('share.stop')} variant="outline" small onPress={() => void decide(false)} />
          </>
        ) : (
          <Button label={t('share.yes')} variant="outline" small onPress={() => navigation.navigate('Consent')} />
        )}
      </Card>
      <Card>
        <PasswordCard />
      </Card>
      {WEBSITE_URL ? <Button label={t('profile.privacy')} variant="outline" onPress={() => void Linking.openURL(`${WEBSITE_URL}/privacy`).catch(() => undefined)} /> : null}
      <Button
        label={t('nav.logout')}
        icon="log-out-outline"
        variant="outline"
        disabled={leaving}
        onPress={() => {
          setLeaving(true);
          void logOut();
        }}
      />
      <Card style={styles.gap}>
        {remove.isSuccess ? (
          <Text style={styles.text}>{t('profile.deleteSent')}</Text>
        ) : asking ? (
          <>
            <Text style={styles.text}>{t('profile.deleteBody')}</Text>
            <FormError message={remove.error?.message} />
            <Button label={t('profile.deleteSure')} disabled={remove.isPending} onPress={() => remove.mutate()} />
            <Button label={t('common.back')} variant="outline" onPress={() => setAsking(false)} />
          </>
        ) : (
          <Button label={t('profile.delete')} variant="outline" small onPress={() => setAsking(true)} />
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  gap: { gap: spacing.sm },
  phone: { fontSize: 18, fontWeight: '700', color: colors.ink, marginBottom: spacing.md },
  title: { fontSize: 16, fontWeight: '800', color: colors.ink },
  text: { fontSize: 15, lineHeight: 22, color: colors.ink },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
