import { CANDIDATE_SORTS, deliveryErrorText, sortCandidates, type CandidateSort } from '@stroybazaar/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError, askDrivers, changeWay, chooseDriver, dropDriver, fetchArrangement, fetchDeliveryWays, fetchOrders, stopAskingDrivers } from '@/api/client';
import DeliveryStatus, { DriverDetails } from '@/components/DeliveryStatus';
import { RadioRow } from '@/components/RadioRow';
import { Button, Card, Chip, ErrorState, LoadingState } from '@/components/ui';
import { useDeliveryWords } from '@/hooks/useDeliveryWords';
import { useLiveInterval } from '@/hooks/useLiveInterval';
import type { RootProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import type { Arrangement, DeliveryWay, Order } from '@/types';

type Step = { run: (work: () => Promise<unknown>) => void; busy: boolean };

/** How one order gets to the buyer: choosing a driver, the pickup, and changing it while that is possible. */
export default function OrderDeliveryScreen({ navigation, route }: RootProps<'OrderDelivery'>) {
  const { t, language, dateTime } = useDeliveryWords();
  const { orderId } = route.params;
  const phone = useStore((state) => state.session?.phone);
  const queryClient = useQueryClient();
  const refetchInterval = useLiveInterval();
  const orders = useQuery({ queryKey: ['orders', phone], queryFn: fetchOrders, refetchInterval, enabled: Boolean(phone) });
  const order = orders.data?.find((row) => row.id === orderId);
  const choosing = order?.way === 'buyer_driver' && order.status !== 'placed';
  const arrangement = useQuery({ queryKey: ['arrangement', orderId], queryFn: () => fetchArrangement(orderId), refetchInterval, enabled: choosing });
  const step = useMutation({
    mutationFn: (work: () => Promise<unknown>) => work(),
    // Also after a refusal: something changed meanwhile.
    onSettled: () => Promise.all(['orders', 'arrangement', 'delivery'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
  const title = order && t(`checkout.way.${order.way}`);
  useEffect(() => navigation.setOptions({ title: title ?? '' }), [navigation, title]);

  if (orders.error && !order) return <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />;
  if (!order) return <LoadingState />;
  const act: Step = { run: (work) => step.mutate(work), busy: step.isPending };
  const load = arrangement.data?.load;
  const driverChosen = load?.status === 'assigned' || load?.status === 'picked_up' || load?.status === 'delivered';
  const error = step.error && ((step.error instanceof ApiError && deliveryErrorText(step.error.code, language)) || step.error.message);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => void Promise.all([orders.refetch(), choosing && arrangement.refetch()])} />}
    >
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
      {order.way === 'buyer_driver' ? (
        <Card style={styles.card}>
          {order.status === 'placed' ? (
            <Text style={styles.text}>{t('way.waitAccept')}</Text>
          ) : arrangement.data ? (
            <ChooseDriver order={order} arrangement={arrangement.data} step={act} />
          ) : arrangement.isError ? (
            <Text style={styles.warning}>{t('delivery.unavailable')}</Text>
          ) : (
            <LoadingState />
          )}
        </Card>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {(order.status === 'placed' || (order.status === 'confirmed' && order.way !== 'supplier')) && !driverChosen ? <ChangeWay key={order.way} order={order} step={act} /> : null}
    </ScrollView>
  );
}

function ChooseDriver({ order, arrangement, step }: { order: Order; arrangement: Arrangement; step: Step }) {
  const { t, text, money, number, dateTime } = useDeliveryWords();
  const { handover, offers, load, candidates } = arrangement;
  const [sizeId, setSizeId] = useState<string>();
  const [area, setArea] = useState('');
  const [sort, setSort] = useState<CandidateSort>('soonest');

  if (!load || load.status === 'cancelled' || load.status === 'expired') {
    if (order.status !== 'confirmed') return null;
    if (!handover) return <Text style={styles.text}>{t('way.waitDetails')}</Text>;
    const chosen = offers.find((offer) => offer.fits && offer.size.id === sizeId) ?? offers.find((offer) => offer.fits);
    return (
      <>
        {load?.status === 'expired' ? <Text style={styles.warning}>{t('delivery.expired')}</Text> : null}
        <Text style={styles.muted}>
          {t('delivery.weight')}: {t('delivery.kg', { kg: number(handover.weightKg) })} · {t('delivery.readyAt')}: {dateTime(handover.readyAt)}
        </Text>
        <Text style={styles.muted}>
          {t('delivery.pickup')}: {handover.pickupAddress}
        </Text>
        <Text style={styles.label}>{t('way.chooseVehicle')}</Text>
        {offers.map(({ size, price, fits }) => (
          <RadioRow
            key={size.id}
            selected={size.id === chosen?.size.id}
            disabled={!fits}
            title={`${text(size.name)}: ${fits ? money(price) : t('way.tooSmall')}`}
            subtitle={t('delivery.upTo', { kg: number(size.maxKg) })}
            onPress={() => setSizeId(size.id)}
          />
        ))}
        <Text style={styles.muted}>{t('way.youPay')}</Text>
        <Input label={t('delivery.dropoffArea')} value={area} onChange={setArea} maxLength={100} />
        <Text style={styles.muted}>{t('delivery.areaHint')}</Text>
        <Button
          label={t('way.askDrivers')}
          icon="car-outline"
          disabled={!chosen || !area.trim() || step.busy}
          onPress={() => chosen && step.run(() => askDrivers(order.id, { sizeId: chosen.size.id, dropoffArea: area.trim() }))}
        />
      </>
    );
  }

  const stop = <Button label={t('delivery.stop')} variant="outline" small disabled={step.busy} onPress={() => step.run(() => stopAskingDrivers(load.id))} />;
  return (
    <>
      <Text style={styles.text}>
        {text(load.size.name)} · {money(load.price)}
      </Text>
      {load.status !== 'delivered' ? <Text style={styles.muted}>{t('way.youPay')}</Text> : null}
      {load.status === 'open' ? (
        <>
          {arrangement.remindToChoose ? <Text style={styles.warning}>{t('way.remind')}</Text> : null}
          {candidates.length === 0 ? <Text style={styles.text}>{t('delivery.nobodyYet')}</Text> : null}
          {candidates.length > 1 ? (
            <View style={styles.chips}>
              {CANDIDATE_SORTS.map((value) => (
                <Chip key={value} label={t(`delivery.sort.${value}`)} selected={value === sort} onPress={() => setSort(value)} />
              ))}
            </View>
          ) : null}
          {sortCandidates(candidates, sort).map((c) => (
            <View key={c.requestId} style={styles.candidate}>
              <View style={styles.candidateText}>
                <Text style={styles.label}>
                  {c.name} · {c.rating === null ? t('delivery.newDriver') : t('delivery.rating', { rating: c.rating, count: c.ratingCount })}
                </Text>
                <Text style={styles.text}>
                  {t('delivery.arriveAt')}: {dateTime(c.arriveAt)}
                </Text>
                <Text style={styles.muted}>
                  {t('delivery.history', { delivered: c.delivered, cancelled: c.cancelled, late: c.late })}
                  {c.deliveredForYou > 0 ? ` · ${t('delivery.forYou', { count: c.deliveredForYou })}` : ''}
                </Text>
                <Text style={styles.muted}>
                  {text(c.size.name)}, {t('delivery.upTo', { kg: number(c.capacityKg) })}
                </Text>
              </View>
              <Button label={t('delivery.choose')} small disabled={step.busy} onPress={() => step.run(() => chooseDriver(load.id, c.requestId))} />
            </View>
          ))}
          {stop}
        </>
      ) : null}
      {load.status === 'assigned' && load.driver ? (
        <>
          <DriverDetails {...load.driver} vehicle={text(load.driver.vehicle)} />
          {load.arriveAt ? (
            <Text style={styles.text}>
              {t('delivery.arriveAt')}: {dateTime(load.arriveAt)}
            </Text>
          ) : null}
          <Button label={t('delivery.drop')} variant="outline" small disabled={step.busy} onPress={() => step.run(() => dropDriver(load.id))} />
          <Text style={styles.muted}>{t('delivery.dropHint')}</Text>
          {stop}
        </>
      ) : null}
      {load.status === 'picked_up' || load.status === 'delivered' ? <DeliveryStatus orderId={order.id} orderStatus={order.status} /> : null}
    </>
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
  const needsAddress = order.way === 'pickup';
  return (
    <Card style={styles.card}>
      <Text style={styles.label}>{t('way.change')}</Text>
      {others.map((value) => (
        <RadioRow key={value} selected={value === way} title={t(`checkout.way.${value}`)} subtitle={value === 'pickup' ? data?.[0]?.pickup?.address : t(`checkout.way.${value}Hint`)} onPress={() => setPicked(value)} />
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  candidate: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  candidateText: { flex: 1, gap: 2 },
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
