import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, radius, shadow, spacing } from '@/theme';
import type { Order } from '@/types';
import { cityLabel, formatDate, formatMoney, localize } from '@/utils/format';
import { useDeliveryWords } from '@/hooks/useDeliveryWords';
import DeliveryStatus, { DriverDetails } from './DeliveryStatus';
import OrderTracking from './OrderTracking';
import { Badge, Button } from './ui';

export default function OrderCard({
  order,
  onConfirm,
  onReview,
  onDelivery,
}: {
  order: Order;
  onConfirm: () => void;
  onReview: () => void;
  /** Opens how the order arrives: the final price, the pickup, changing it. */
  onDelivery: () => void;
}) {
  const { t } = useTranslation();
  const words = useDeliveryWords();
  const { delivery } = order;
  const title = order.way === 'buyer_driver' ? 'way.buyer_driver' : order.way === 'pickup' ? 'checkout.way.pickup' : 'checkout.way.supplier';
  // Anything the buyer can still do: answer a price, cancel, or change how it arrives.
  const canOpen = order.status === 'placed' || order.canCancel || (order.status === 'confirmed' && order.way !== 'supplier');
  const tone = order.status === 'confirmed_receipt' ? 'success' : order.status === 'delivered' ? 'info' : order.status === 'cancelled' ? 'neutral' : 'primary';
  const paymentLabel = order.paymentMethod === 'cod' ? t('checkout.cod') : t('checkout.bankTransfer');

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.id}>{t('orders.orderNumber', { id: order.id })}</Text>
        <Badge label={t(`orders.status.${order.status}`)} tone={tone} />
      </View>
      <Text style={styles.date}>
        {t('orders.placedOn', { date: formatDate(order.createdAt) })} · {cityLabel(order.city)}
      </Text>

      <View style={styles.lines}>
        {order.lines.map((line, index) => (
          <View style={styles.line} key={`${line.productId}-${index}`}>
            <Text style={styles.lineName} numberOfLines={1}>
              {localize(line.productName)}
            </Text>
            <Text style={styles.lineQty}>
              {line.quantity} {localize(line.unit)}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.summary}>
        <Text style={styles.total}>
          {delivery && delivery.price === null ? words.t('checkout.productsTotal') : t('common.total')}: {formatMoney(order.finalTotal)}
        </Text>
        <Text style={styles.payment}>
          {t('orders.payment')}: {paymentLabel}
        </Text>
      </View>

      <View style={styles.way}>
        <Text style={styles.wayTitle}>{words.t(title)}</Text>
        {order.pickup ? <Text style={styles.payment}>{order.pickup.address}</Text> : null}
        {order.pickup?.readyAt && order.status === 'confirmed' ? <Badge label={words.t('way.ready')} tone="success" /> : null}
        {order.ownDriver ? <DriverDetails {...order.ownDriver} /> : null}
        {order.cancelled ? <Text style={styles.payment}>{[words.t(`cancel.by.${order.cancelled.by}`), order.cancelled.reason].filter(Boolean).join(': ')}</Text> : null}
        {delivery && !order.cancelled ? <Text style={styles.payment}>{words.t(`price.state.${delivery.state}`)}</Text> : null}
        {delivery?.state === 'waiting_buyer' && !order.cancelled ? (
          <Button label={words.t('price.accept', { total: formatMoney(order.finalTotal) })} onPress={onDelivery} small />
        ) : canOpen ? (
          <Button label={words.t('way.open')} onPress={onDelivery} small variant="outline" icon="car-outline" />
        ) : null}
      </View>

      <OrderTracking order={order} />
      {order.hasDelivery ? <DeliveryStatus orderId={order.id} orderStatus={order.status} /> : null}

      <View style={styles.actions}>
        {order.status === 'delivered' && (!delivery || delivery.state === 'accepted') ? (
          <Button label={t('orders.confirmReceipt')} onPress={onConfirm} small icon="checkmark-circle-outline" />
        ) : null}
        {order.status === 'confirmed_receipt' && !order.hasReview ? (
          <Button label={t('orders.reviewSupplier')} onPress={onReview} small variant="outline" icon="star-outline" />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadow.card,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  id: { fontSize: 15, fontWeight: '700', color: colors.ink },
  date: { fontSize: 12, color: colors.muted, marginTop: 4 },
  lines: { marginTop: spacing.md, gap: 6 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  lineName: { fontSize: 13, color: colors.ink, flexShrink: 1 },
  lineQty: { fontSize: 13, color: colors.muted },
  summary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  total: { fontSize: 14, fontWeight: '800', color: colors.primaryDark },
  payment: { fontSize: 12, color: colors.muted },
  way: { marginTop: spacing.md, gap: 6, alignItems: 'flex-start' },
  wayTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  actions: { flexDirection: 'row', gap: 8, marginTop: spacing.md, flexWrap: 'wrap' },
});
