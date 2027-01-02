import type { DeliveryApi } from '@stroybazaar/api-client';
import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '@/api/client';
import { useT } from '@/i18n';
import { colors, radius, spacing } from '@/theme';
import { Badge } from './ui';

type Status = DeliveryApi['DriverOrderItem']['status'];
const TONES = { placed: 'neutral', confirmed: 'info', out_for_delivery: 'primary', delivered: 'success', confirmed_receipt: 'success', cancelled: 'neutral' } as const satisfies Record<Status, string>;

export function StatusBadge({ status }: { status: Status }) {
  const { t } = useT();
  return <Badge label={t(`order.status.${status}`)} tone={TONES[status]} />;
}

export function Phone({ number }: { number: string }) {
  return (
    <Text style={styles.phone} accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${number.replace(/[^\d+]/g, '')}`).catch(() => undefined)}>
      {number}
    </Text>
  );
}

/** What is on the screen is from before: there is no connection, or the server doesn't answer. */
export function Stale({ error, at }: { error: unknown; at: number }) {
  const { t, time } = useT();
  if (!error) return null;
  const offline = error instanceof ApiError && error.status === 0;
  return <Text style={styles.stale}>{offline ? t('offline.shown', { time: time(new Date(at)) }) : error instanceof Error ? error.message : t('common.error')}</Text>;
}

const styles = StyleSheet.create({
  phone: { fontSize: 18, fontWeight: '700', color: colors.primaryDark, paddingVertical: spacing.sm },
  stale: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primaryLight, color: colors.ink, fontSize: 14, marginBottom: spacing.md },
});
