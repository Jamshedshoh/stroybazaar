import Ionicons from '@expo/vector-icons/Ionicons';
import { deliveryErrorText } from '@stroybazaar/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError, fetchDelivery, rateDriver } from '@/api/client';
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

/** The StroyBazaar driver bringing the order, then a rating. Shows nothing when delivery-api can't say. */
export default function DeliveryStatus({ orderId, orderStatus }: { orderId: string; orderStatus: OrderStatus }) {
  const { t, text, dateTime, language } = useDeliveryWords();
  const queryClient = useQueryClient();
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  // The order's status is part of the key: when it moves, the delivery has moved too.
  const { data: delivery } = useQuery({ queryKey: ['delivery', orderId, orderStatus], queryFn: () => fetchDelivery(orderId) });
  const rate = useMutation({
    mutationFn: () => rateDriver(orderId, stars, comment),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['delivery', orderId] }),
  });
  if (!delivery) return null;
  const { driver } = delivery;
  const error = rate.error && ((rate.error instanceof ApiError && deliveryErrorText(rate.error.code, language)) || rate.error.message);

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
      {delivery.yourRating ? <Text style={styles.text}>{t('delivery.yourRating', { stars: delivery.yourRating.stars })}</Text> : null}
      {delivery.canRate ? (
        <View style={styles.rate}>
          <Text style={styles.title}>{t('delivery.rateDriver')}</Text>
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setStars(n)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${n}/5`} accessibilityState={{ selected: n === stars }}>
                <Ionicons name={n <= stars ? 'star' : 'star-outline'} size={26} color="#F59E0B" />
              </Pressable>
            ))}
          </View>
          <TextInput
            value={comment}
            onChangeText={setComment}
            maxLength={1000}
            placeholder={t('delivery.comment')}
            accessibilityLabel={t('delivery.comment')}
            placeholderTextColor={colors.muted}
            style={styles.input}
          />
          <Button label={t('delivery.sendRating')} onPress={() => rate.mutate()} disabled={rate.isPending} small variant="outline" />
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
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
  rate: { marginTop: spacing.sm, gap: spacing.sm },
  stars: { flexDirection: 'row', gap: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  error: { fontSize: 12, color: colors.danger },
});
