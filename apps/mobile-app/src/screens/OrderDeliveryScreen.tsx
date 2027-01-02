import { deliveryErrorText } from '@stroybazaar/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { acceptPrice, ApiError, cancelOrder, changeWay, declinePrice, fetchDeliveryWays, fetchOrders } from '@/api/client';
import DeliveryStatus, { DriverDetails } from '@/components/DeliveryStatus';
import { RadioRow } from '@/components/RadioRow';
import { Button, Card, ErrorState, LoadingState } from '@/components/ui';
import { useDeliveryWords } from '@/hooks/useDeliveryWords';
import { useLiveInterval } from '@/hooks/useLiveInterval';
import type { RootProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import type { DeliveryWay, Order } from '@/types';

type Step = { run: (work: () => Promise<unknown>) => void; busy: boolean };

/** How one order gets to the buyer: the final price, the pickup or the driver, and changing it while that is possible. */
export default function OrderDeliveryScreen({ navigation, route }: RootProps<'OrderDelivery'>) {
  const { t, language, dateTime } = useDeliveryWords();
  const { orderId } = route.params;
  const phone = useStore((state) => state.session?.phone);
  const queryClient = useQueryClient();
  const refetchInterval = useLiveInterval();
  const orders = useQuery({ queryKey: ['orders', phone], queryFn: fetchOrders, refetchInterval, enabled: Boolean(phone) });
  const order = orders.data?.find((row) => row.id === orderId);
  const step = useMutation({
    mutationFn: (work: () => Promise<unknown>) => work(),
    // Also after a refusal: something changed meanwhile, such as the price.
    onSettled: () => Promise.all(['orders', 'delivery'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
  const title = order && t(order.way === 'buyer_driver' ? 'way.buyer_driver' : order.way === 'pickup' ? 'checkout.way.pickup' : 'checkout.way.supplier');
  useEffect(() => navigation.setOptions({ title: title ?? '' }), [navigation, title]);

  if (orders.error && !order) return <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />;
  if (!order) return <LoadingState />;
  const act: Step = { run: (work) => step.mutate(work), busy: step.isPending };
  const error = step.error && ((step.error instanceof ApiError && deliveryErrorText(step.error.code, language)) || step.error.message);
  const canChange = order.status === 'placed' || (order.status === 'confirmed' && order.way !== 'supplier' && order.way !== 'buyer_driver' && order.delivery?.state !== 'accepted');

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => void orders.refetch()} />}
    >
      {order.cancelled ? <Text style={styles.warning}>{[t(`cancel.by.${order.cancelled.by}`), order.cancelled.reason].filter(Boolean).join(': ')}</Text> : null}
      {order.delivery && !order.cancelled ? <PriceAnswer key={order.delivery.price} order={order} delivery={order.delivery} step={act} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {order.pickup ? (
        <Card style={styles.card}>
          <Text style={styles.label}>{t('way.pickupAddress')}</Text>
          <Text style={styles.text}>{order.pickup.address}</Text>
          {order.pickup.note ? <Text style={styles.muted}>{order.pickup.note}</Text> : null}
          {order.status === 'confirmed' ? (
            <Text style={styles.text}>{order.pickup.readyAt ? t('way.readySince', { time: dateTime(order.pickup.readyAt) }) : t('way.waitReady')}</Text>
          ) : null}
        </Card>
      ) : null}
      {order.ownDriver ? (
        <Card style={styles.card}>
          <Text style={styles.label}>{t('way.ownDriver')}</Text>
          <DriverDetails {...order.ownDriver} />
        </Card>
      ) : null}
      {order.hasDelivery ? <DeliveryStatus orderId={order.id} orderStatus={order.status} onDrop={act.run} busy={act.busy} /> : null}
      {canChange ? <ChangeWay key={order.way} order={order} step={act} /> : null}
      {order.canCancel ? <CancelOrder order={order} step={act} /> : null}
    </ScrollView>
  );
}

/** The final price: accepting it or saying no. Each answer sends the price shown here. */
function PriceAnswer({ order, delivery, step }: { order: Order; delivery: NonNullable<Order['delivery']>; step: Step }) {
  const { t, money } = useDeliveryWords();
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState('');
  const { price, state } = delivery;
  const row = (label: string, amount: number, style: object) => (
    <View style={styles.row}>
      <Text style={style}>{label}</Text>
      <Text style={style}>{money(amount)}</Text>
    </View>
  );
  return (
    <Card style={styles.card}>
      <Text style={styles.label}>{t(`price.state.${state}`)}</Text>
      {state === 'needs_price' && delivery.overdue ? <Text style={styles.warning}>{t('price.overdue')}</Text> : null}
      {price !== null ? (
        <>
          {row(t('price.products'), order.total, styles.text)}
          {row(t('price.delivery'), price, styles.text)}
          {row(t('price.final'), order.finalTotal, styles.total)}
          {state === 'waiting_buyer' || state === 'declined' ? (
            <Button label={t('price.accept', { total: money(order.finalTotal) })} icon="checkmark" disabled={step.busy} onPress={() => step.run(() => acceptPrice(order.id, price))} />
          ) : null}
          {state === 'waiting_buyer' && !declining ? <Button label={t('price.decline')} variant="outline" small onPress={() => setDeclining(true)} /> : null}
          {state === 'waiting_buyer' && declining ? (
            <>
              <Input label={t('price.declineNote')} value={note} onChange={setNote} maxLength={500} />
              <Button label={t('price.declineSend')} variant="outline" disabled={step.busy} onPress={() => step.run(() => declinePrice(order.id, price, note.trim() || undefined))} />
            </>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function CancelOrder({ order, step }: { order: Order; step: Step }) {
  const { t } = useDeliveryWords();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) return <Button label={t('cancel.open')} variant="outline" onPress={() => setOpen(true)} />;
  return (
    <Card style={styles.card}>
      <Text style={styles.label}>{t('cancel.open')}</Text>
      <Text style={styles.muted}>{t('cancel.hint')}</Text>
      <Input label={t('cancel.reason')} value={reason} onChange={setReason} maxLength={500} />
      <Button label={t('cancel.open')} disabled={step.busy} onPress={() => step.run(() => cancelOrder(order.id, reason.trim() || undefined))} />
    </Card>
  );
}

function ChangeWay({ order, step }: { order: Order; step: Step }) {
  const { t } = useDeliveryWords();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<DeliveryWay>();
  const [address, setAddress] = useState('');
  const { data } = useQuery({ queryKey: ['delivery-ways', order.city, order.supplierId], queryFn: () => fetchDeliveryWays([order.supplierId], order.city) });
  const others = (data?.[0]?.ways ?? []).filter((way) => way !== order.way && (order.status === 'placed' || way !== 'supplier'));
  if (others.length === 0) return null;
  if (!open) return <Button label={t('way.change')} variant="outline" onPress={() => setOpen(true)} />;
  const way = picked ?? others[0]!;
  // An order picked up so far may have no address yet.
  const needsAddress = !order.deliveryAddress && way !== 'pickup';
  return (
    <Card style={styles.card}>
      <Text style={styles.label}>{t('way.change')}</Text>
      {others.map((value) => (
        <RadioRow
          key={value}
          selected={value === way}
          title={t(`checkout.way.${value}`)}
          subtitle={value === 'pickup' ? data?.[0]?.pickup?.address : t(`checkout.way.${value}Hint`)}
          onPress={() => setPicked(value)}
        />
      ))}
      {needsAddress ? <Input label={t('delivery.dropoff')} value={address} onChange={setAddress} maxLength={500} /> : null}
      <Button label={t('way.changeSave')} disabled={step.busy || (needsAddress && !address.trim())} onPress={() => step.run(() => changeWay(order.id, way, address.trim() || undefined))} />
    </Card>
  );
}

function Input({ label, value, onChange, maxLength }: { label: string; value: string; onChange: (value: string) => void; maxLength: number }) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} maxLength={maxLength} accessibilityLabel={label} style={styles.input} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40, gap: spacing.md },
  card: { gap: spacing.sm },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink },
  text: { fontSize: 14, color: colors.ink },
  muted: { fontSize: 13, color: colors.muted },
  warning: { fontSize: 13, fontWeight: '600', color: colors.primaryDark },
  error: { fontSize: 13, color: colors.danger },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  total: { fontSize: 18, fontWeight: '800', color: colors.ink },
  input: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
});
