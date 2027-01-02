import { useRoute, type RouteProp } from '@react-navigation/native';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FormError } from '@/components/Field';
import { DeliveryCard, hasDeliveryCard } from '@/components/DeliveryCard';
import { TrackingCard } from '@/components/TrackingCard';
import { OrderStatusBadge } from '@/components/Status';
import { Button, Card, ErrorState, LoadingState } from '@/components/ui';
import { useAdvanceOrder, useOrder } from '@/hooks/useOrders';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import type { RootStackParamList } from '@/navigation/types';
import { colors, spacing } from '@/theme';
import { cityLabel, shortId } from '@/utils/format';

/** One order: what to deliver where, and the button for its next step. */
export default function OrderDetailScreen() {
  const { t, text, money, number, dateTime, date, locale } = useT();
  const { orderId } = useRoute<RouteProp<RootStackParamList, 'OrderDetail'>>().params;
  const order = useOrder(orderId);
  const advance = useAdvanceOrder();
  const refresh = useRefresh(order.refetch);

  if (order.isPending) return <LoadingState />;
  if (order.isError) return <ErrorState error={order.error} onRetry={refresh.onRefresh} />;
  const o = order.data;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} refreshControl={<RefreshControl {...refresh} />}>
      <View style={styles.head}>
        <Text style={styles.ref}>#{shortId(o.id)}</Text>
        <OrderStatusBadge status={o.status} />
      </View>
      <Text style={styles.meta}>{dateTime(o.createdAt)}</Text>

      <Card>
        {o.lines.map((line) => (
          <View key={line.productId} style={styles.line}>
            <Text style={styles.product}>{text(line.productName)}</Text>
            <Text style={styles.qty}>
              {number(line.quantity)} {text(line.unit)} × {money(line.unitPrice)}
            </Text>
          </View>
        ))}
        {o.delivery?.price != null ? (
          <View style={styles.line}>
            <Text style={styles.product}>{t('price.delivery')}</Text>
            <Text style={styles.qty}>{money(o.delivery.price)}</Text>
          </View>
        ) : null}
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>{t(`payment.${o.paymentMethod}`)}</Text>
          <Text style={styles.total}>{money(o.finalTotal)}</Text>
        </View>
      </Card>

      <Card>
        <Text style={styles.label}>{t('way.title')}</Text>
        <Text style={styles.value}>{t(`way.${o.way}`)}</Text>
        <Text style={[styles.label, styles.gap]}>{t(o.pickup ? 'way.pickupAddress' : 'field.address')}</Text>
        <Text style={styles.value}>{o.pickup?.address ?? o.deliveryAddress}</Text>
        <Text style={[styles.label, styles.gap]}>{t('field.city')}</Text>
        <Text style={styles.value}>{cityLabel(o.city, locale)}</Text>
      </Card>

      {o.cancelled ? (
        <Text style={styles.meta}>
          {t(`cancel.by.${o.cancelled.by}`)}
          {o.cancelled.reason ? `: ${o.cancelled.reason}` : ''}
        </Text>
      ) : null}

      {o.nextStatus ? (
        <View>
          <Button
            label={o.way === 'pickup' && o.nextStatus === 'delivered' ? t('orders.handedOver') : t(`orders.advance.${o.nextStatus}`)}
            icon="checkmark-circle-outline"
            disabled={advance.isPending}
            onPress={() => advance.mutate(o)}
          />
          <FormError message={advance.error?.message} />
        </View>
      ) : o.status === 'delivered' ? (
        <Text style={styles.meta}>{t('orders.waitingBuyer')}</Text>
      ) : o.receiptConfirmedAt ? (
        <Text style={styles.meta}>{t('orders.receivedAt', { date: date(o.receiptConfirmedAt) })}</Text>
      ) : null}

      {hasDeliveryCard(o) ? <DeliveryCard order={o} /> : null}
      <TrackingCard order={o} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ref: { fontSize: 20, fontWeight: '800', fontFamily: 'monospace', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted },
  line: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  product: { fontSize: 14, fontWeight: '700', color: colors.ink },
  qty: { fontSize: 13, color: colors.muted, marginTop: 2 },
  totalRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 10 },
  totalLabel: { flex: 1, fontSize: 13, color: colors.muted },
  total: { fontSize: 18, fontWeight: '800', color: colors.ink },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted },
  value: { fontSize: 14, color: colors.ink, marginTop: 2 },
  gap: { marginTop: spacing.sm },
});
