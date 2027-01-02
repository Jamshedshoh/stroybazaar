import type { SupplierApi } from '@stroybazaar/api-client';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useT } from '@/i18n';
import { colors, radius, shadow, spacing } from '@/theme';
import { cityLabel, shortId } from '@/utils/format';
import { OrderStatusBadge } from './Status';

/** An order in a list: reference, status, date, what was ordered, city and total. */
export function OrderCard({ order, onPress, compact }: { order: SupplierApi['Order']; onPress: () => void; compact?: boolean }) {
  const { t, text, money, dateTime, locale } = useT();
  return (
    <Pressable style={[styles.card, compact && styles.compact]} onPress={onPress} accessibilityRole="button">
      <View style={styles.top}>
        <Text style={styles.ref}>#{shortId(order.id)}</Text>
        <OrderStatusBadge status={order.status} />
        <Text style={styles.total}>{money(order.finalTotal)}</Text>
      </View>
      <Text style={styles.lines} numberOfLines={2}>
        {order.lines.map((line) => text(line.productName)).join(', ')}
      </Text>
      <View style={styles.bottom}>
        <Text style={styles.meta}>
          {dateTime(order.createdAt)} · {cityLabel(order.city, locale)}
          {order.way !== 'supplier' ? ` · ${t(`way.${order.way}`)}` : ''}
        </Text>
        {order.delivery && order.status === 'confirmed' && order.delivery.state !== 'accepted' ? <Text style={styles.next}>{t('price.delivery')}</Text> : null}
        {order.nextStatus ? <Text style={styles.next}>{order.way === 'pickup' && order.nextStatus === 'delivered' ? t('orders.handedOver') : t(`orders.advance.${order.nextStatus}`)}</Text> : null}
        <Ionicons name="chevron-forward" size={16} color={colors.muted} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm, gap: 6, ...shadow.card },
  compact: { borderRadius: 0, marginBottom: 0, borderBottomWidth: 1, borderBottomColor: colors.line, shadowOpacity: 0, elevation: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ref: { fontFamily: 'monospace', fontWeight: '700', color: colors.ink },
  total: { marginLeft: 'auto', fontSize: 16, fontWeight: '800', color: colors.ink },
  lines: { fontSize: 13, color: colors.ink },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  meta: { flex: 1, fontSize: 12, color: colors.muted },
  next: { fontSize: 12, fontWeight: '700', color: colors.primaryDark },
});
