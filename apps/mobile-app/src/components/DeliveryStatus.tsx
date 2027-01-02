import { useQuery } from '@tanstack/react-query';
import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { dropDriver, fetchDelivery } from '@/api/client';
import { useDeliveryWords } from '@/hooks/useDeliveryWords';
import { colors, radius, spacing } from '@/theme';
import type { OrderStatus } from '@/types';
import { Badge, Button } from './ui';

const TONES = { open: 'neutral', assigned: 'info', picked_up: 'primary', delivered: 'success', cancelled: 'neutral', expired: 'neutral' } as const;

/** Who is coming: name, phone to call, vehicle and plate. */
export function DriverDetails({ name, phone, vehicle, plate }: { name: string; phone: string; vehicle: string; plate: string }) {
  return (
    <View>
      <Text style={styles.name}>{name}</Text>
      <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${phone}`).catch(() => undefined)}>
        {phone}
      </Text>
      <Text style={styles.text}>
        {vehicle} · {plate}
      </Text>
    </View>
  );
}

/** A driver from the load board of before who brings the order; `onDrop` lets the buyer do without them. Shows nothing when delivery-api can't say. */
export default function DeliveryStatus({ orderId, orderStatus, onDrop, busy }: { orderId: string; orderStatus: OrderStatus; onDrop?: (work: () => Promise<unknown>) => void; busy?: boolean }) {
  const { t, text, money, dateTime } = useDeliveryWords();
  // The order's status is part of the key: when it moves, the delivery has moved too.
  const { data: delivery } = useQuery({ queryKey: ['delivery', orderId, orderStatus], queryFn: () => fetchDelivery(orderId) });
  if (!delivery) return null;
  const { driver } = delivery;

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text style={styles.title}>{t('delivery.driver')}</Text>
        <Badge label={t(`delivery.status.${delivery.status}`)} tone={TONES[delivery.status]} />
      </View>
      {driver ? <DriverDetails {...driver} vehicle={text(driver.vehicle)} /> : null}
      {delivery.status === 'assigned' && delivery.arriveAt ? (
        <Text style={styles.text}>
          {t('delivery.arriveAt')}: {dateTime(delivery.arriveAt)}
        </Text>
      ) : null}
      {delivery.youPay !== null && delivery.status !== 'delivered' ? (
        <Text style={styles.text}>
          {t('way.youPay')} {money(delivery.youPay)}
        </Text>
      ) : null}
      {onDrop && delivery.canDrop ? (
        <>
          <Button label={t('delivery.drop')} variant="outline" small disabled={busy} onPress={() => onDrop(() => dropDriver(delivery.id))} />
          <Text style={styles.text}>{t('delivery.dropHint')}</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.background, gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 13, fontWeight: '700', color: colors.ink },
  name: { fontSize: 14, fontWeight: '600', color: colors.ink },
  text: { fontSize: 13, color: colors.muted },
  link: { fontSize: 14, fontWeight: '600', color: colors.primaryDark, paddingVertical: 4 },
});
