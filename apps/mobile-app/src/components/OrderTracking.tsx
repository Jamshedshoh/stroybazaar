import { arrivalText, tajikClock } from '@stroybazaar/shared';
import { useQuery } from '@tanstack/react-query';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fetchTracking } from '@/api/client';
import { useDeliveryWords } from '@/hooks/useDeliveryWords';
import { useLiveInterval } from '@/hooks/useLiveInterval';
import { colors, radius, spacing } from '@/theme';
import type { Order } from '@/types';

/** About when the order arrives and whose turn it is, when the supplier lets the buyer follow it. Nothing when tracker-api can't say. */
export default function OrderTracking({ order }: { order: Order }) {
  const { t, language } = useDeliveryWords();
  const refetchInterval = useLiveInterval();
  const underWay = (order.status === 'confirmed' || order.status === 'out_for_delivery') && (order.way === 'supplier' || order.way === 'supplier_priced');
  // The order's status is part of the key: when it moves, the delivery has moved too.
  const { data: tracking } = useQuery({ queryKey: ['tracking', order.id, order.status], queryFn: () => fetchTracking(order.id), refetchInterval, enabled: underWay });
  if (!underWay || !tracking?.on) return null;
  const { arrival, step, pickedUpAt, turn } = tracking;
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{arrival ? arrivalText(arrival, language) : t(`track.step.${step}`)}</Text>
      {!arrival && step === 'on_the_way' ? <Text style={styles.text}>{t('track.noTime')}</Text> : null}
      {turn ? <Text style={turn === 'next' ? styles.next : styles.text}>{t(`track.turn.${turn}`)}</Text> : null}
      {pickedUpAt && step === 'on_the_way' ? <Text style={styles.text}>{t('track.pickedUpAt', { time: tajikClock(pickedUpAt, language) })}</Text> : null}
      {arrival?.late && order.ownDriver ? <Text style={styles.text}>{t('track.callDriver')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.background, gap: spacing.xs },
  title: { fontSize: 17, fontWeight: '700', color: colors.ink },
  text: { fontSize: 14, color: colors.muted },
  next: { fontSize: 14, fontWeight: '600', color: colors.success },
});
