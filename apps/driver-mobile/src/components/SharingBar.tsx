import { useNavigation } from '@react-navigation/native';
import React, { useEffect } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTracking } from '@/hooks/useOrders';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation';
import { shouldShare } from '@/sharing/rules';
import { decide, keepSharing } from '@/sharing/share';
import { useSharing } from '@/store/sharing';
import { colors, spacing } from '@/theme';
import { Button } from './ui';

/** Starts and stops sharing as orders come and go. On every screen with orders, so it also runs when the app is opened again. */
export function useKeepSharing() {
  const { data, dataUpdatedAt } = useTracking();
  const agreed = useSharing((state) => state.agreed);
  const share = data ? shouldShare(agreed, data) : null;
  useEffect(() => {
    // Unknown while tracker-api can't say: what runs goes on, and the server answers each position.
    if (share !== null) void keepSharing(share);
  }, [share, dataUpdatedAt]);
  return data;
}

/** Says that the position is shared, or why not, while a followed order is the next one. */
export function SharingBar() {
  const { t } = useT();
  const navigation = useNavigation<Nav>();
  const orders = useKeepSharing();
  const { agreed, state } = useSharing();
  if (!orders || !shouldShare(true, orders)) return null;
  if (agreed === true && state === 'on') {
    return (
      <View style={[styles.bar, styles.on]}>
        <Text style={styles.text}>{t('share.on')}</Text>
        <Button label={t('share.stop')} variant="outline" small onPress={() => void decide(false)} />
      </View>
    );
  }
  if (agreed === true && (state === 'denied' || state === 'failed')) {
    return (
      <View style={styles.bar}>
        <Text style={styles.text}>{t(state === 'denied' ? 'share.denied' : 'share.failed')}</Text>
        <Button label={t('share.settings')} variant="outline" small onPress={() => void Linking.openSettings()} />
      </View>
    );
  }
  if (agreed === true) return null;
  return (
    <View style={styles.bar}>
      <Text style={styles.text}>{t('share.off')}</Text>
      <Button label={t('share.yes')} variant="outline" small onPress={() => navigation.navigate('Consent')} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing.sm, padding: spacing.md, paddingHorizontal: spacing.lg, backgroundColor: colors.primaryLight, alignItems: 'flex-start' },
  on: { backgroundColor: colors.successLight },
  text: { fontSize: 15, color: colors.ink, lineHeight: 21 },
});
