import { useNavigation } from '@react-navigation/native';
import React, { useEffect } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { useTracking } from '@/hooks/useOrders';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation';
import { shouldShare } from '@/sharing/rules';
import { decide, forget, keepSharing } from '@/sharing/share';
import { useAgreed, useSharing, type SharingState } from '@/store/sharing';
import { colors, spacing } from '@/theme';
import { Button } from './ui';

/** Starts and stops sharing as orders come and go. On every screen with orders, so it also runs when the app is opened again. */
export function useKeepSharing() {
  const { data, dataUpdatedAt } = useTracking();
  const agreed = useAgreed();
  const share = data ? shouldShare(agreed, data) : null;
  useEffect(() => {
    // Unknown while tracker-api can't say: what runs goes on, and the server answers each position.
    if (share !== null) void keepSharing(share);
    // Stopped without a connection: the server wasn't told yet.
    if (data && agreed === false && useSharing.getState().left) void forget();
  }, [share, agreed, data, dataUpdatedAt]);
  return data;
}

/** The page where it can be put right: location itself is turned on elsewhere than the app's permission. */
export const openSettings = (state: SharingState) =>
  void (state === 'failed' && Platform.OS === 'android' ? Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS') : Linking.openSettings()).catch(() => undefined);

/** Says that the position is shared, or why not, while a followed order is the next one. */
export function SharingBar() {
  const { t } = useT();
  const navigation = useNavigation<Nav>();
  const orders = useKeepSharing();
  const agreed = useAgreed();
  const state = useSharing((sharing) => sharing.state);
  if (!orders || !shouldShare(true, orders)) return null;
  if (agreed === true && state === 'on') {
    return (
      <View style={[styles.bar, styles.on]}>
        <Text style={styles.text}>{t('share.on')}</Text>
        <Button label={t('share.stop')} variant="outline" small onPress={() => void decide(false)} />
      </View>
    );
  }
  if (agreed === true && state !== 'off') {
    return (
      <View style={styles.bar}>
        <Text style={styles.text}>{t(`share.${state}`)}</Text>
        <Button label={t('share.settings')} variant="outline" small onPress={() => openSettings(state)} />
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
