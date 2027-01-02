import { cityName, mapLink, tajikClock } from '@stroybazaar/shared';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { delivery, tracker } from '@/api/client';
import { ArrivalPicker, momentOf, type Choice } from '@/components/ArrivalPicker';
import { Phone, Stale, StatusBadge } from '@/components/Bits';
import { FormError } from '@/components/Field';
import { SharingBar } from '@/components/SharingBar';
import { Button, Card, ErrorState, LoadingState } from '@/components/ui';
import { useOrder, useStep, useTracking } from '@/hooks/useOrders';
import { useT } from '@/i18n';
import type { Nav, Screens } from '@/navigation';
import { sendSoon } from '@/sharing/sender';
import { whereNow } from '@/sharing/share';
import { useAgreed } from '@/store/sharing';
import { colors, radius, spacing } from '@/theme';

export default function OrderScreen() {
  const { t, locale, money, text, number } = useT();
  const navigation = useNavigation<Nav>();
  const { id } = useRoute<RouteProp<Screens, 'Order'>>().params;
  const query = useOrder(id);
  const all = useTracking();
  const step = useStep();
  const agreed = useAgreed();
  const [choice, setChoice] = useState<Choice>({ kind: 'none' });
  const [changing, setChanging] = useState(false);
  const [timeLost, setTimeLost] = useState(false);
  const order = query.data;
  const tracking = all.data?.find((row) => row.orderId === id);
  const place = tracking?.place ?? null;
  const beforeLeaving = order?.next === 'picked-up' && tracking?.on === true;
  // Only a suggestion: nothing waits for it, and it is made only for drivers who agreed to share where they are.
  const road = useQuery({
    queryKey: ['road', id, place],
    queryFn: async () => {
      const here = await whereNow();
      return here ? (await tracker.roadTime(id, here)).minutes : null;
    },
    enabled: beforeLeaving && place !== null && agreed === true,
    retry: false,
  });
  if (!order) return query.isError ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <LoadingState />;

  // Hidden a day after the delivery.
  const hidden = order.deliveryAddress === null;
  const address = hidden ? t('load.hidden') : `${order.deliveryAddress}, ${cityName(order.city, locale)}`;
  const at = momentOf(choice);

  const pickUp = () =>
    step.mutate(
      async () => {
        // First, so the buyer's notice has the time in it. The goods go whether or not it could be saved.
        const saved = !tracking?.on || at === null || (at !== undefined && (await tracker.setArrival(id, at).then(() => true, () => false)));
        await delivery.step(id, 'picked-up');
        setTimeLost(!saved);
      },
      {
        onSuccess: () => {
          setChoice({ kind: 'none' });
          if (tracking?.on && agreed === null) navigation.navigate('Consent');
        },
      },
    );
  const saveTime = () =>
    at &&
    step.mutate(() => tracker.setArrival(id, at), {
      onSuccess: () => {
        setChanging(false);
        setTimeLost(false);
        setChoice({ kind: 'none' });
      },
    });
  const makeNext = () =>
    step.mutate(async () => {
      await tracker.next(id);
      // The buyer of this order sees nothing until a position comes.
      sendSoon();
    });

  const delivered = () =>
    // It can't be taken back, so a question in the middle of the screen: a second tap on the same button is easily a slip.
    Alert.alert(t('order.sure'), t('order.sureHint'), [
      { text: t('track.markCancel'), style: 'cancel' },
      { text: t('order.delivered'), onPress: () => step.mutate(() => delivery.step(id, 'delivered')) },
    ]);

  const onTheWay = order.next === 'delivered';
  return (
    <View style={styles.root}>
      <SharingBar />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void Promise.all([query.refetch(), all.refetch()])} />}>
        <Stale error={query.error} at={query.dataUpdatedAt} />
        <View style={styles.top}>
          <Text style={styles.title}>{t('orders.from', { supplier: order.supplier.name })}</Text>
          <StatusBadge status={order.status} />
        </View>
        {order.next ? (
          <View style={styles.collect}>
            <Text style={styles.strong}>{order.collect === null ? t('order.collectNothing') : t('order.collect', { amount: money(order.collect), supplier: order.supplier.name })}</Text>
            {order.collect === null ? null : <Text style={styles.text}>{t('order.collectHint')}</Text>}
          </View>
        ) : null}

        <Card>
          <Text style={styles.label}>{t('delivery.pickup')}</Text>
          <Text style={styles.strong}>{hidden ? t('load.hidden') : (order.pickup?.address ?? t('order.noPickup'))}</Text>
          {order.pickup?.note ? <Text style={styles.text}>{order.pickup.note}</Text> : null}
          {order.supplier.phones.map((phone) => (
            <Phone key={phone} number={phone} />
          ))}
        </Card>
        <Card>
          <Text style={styles.label}>{t('delivery.dropoff')}</Text>
          <Text style={styles.strong}>{address}</Text>
          {order.buyer.name ? (
            <Text style={styles.text}>
              {t('load.buyer')}: {order.buyer.name}
            </Text>
          ) : null}
          {order.buyer.phone ? <Phone number={order.buyer.phone} /> : null}
          {place ? <Text style={styles.text}>{t('order.place')}</Text> : null}
          {hidden ? null : (
            <Button
              label={t('order.openMaps')}
              icon="map-outline"
              variant="outline"
              small
              style={styles.start}
              onPress={() => void Linking.openURL(place ? mapLink(place) : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`).catch(() => undefined)}
            />
          )}
        </Card>
        <Card>
          <Text style={styles.label}>{t('load.goods')}</Text>
          {order.goods.map((item, index) => (
            <Text key={index} style={styles.text}>
              {text(item.name)} · {number(item.quantity)} {text(item.unit)}
            </Text>
          ))}
        </Card>

        {beforeLeaving ? (
          <Card>
            <Text style={styles.strong}>{t('track.driverTime')}</Text>
            <ArrivalPicker value={choice} onChange={setChoice} road={road.data} optional />
            <Text style={styles.muted}>
              {t('track.driverTimeHint')} {t('track.driverTimeOptional')}
            </Text>
          </Card>
        ) : null}
        {onTheWay && timeLost ? <Text style={styles.warning}>{t('track.timeNotSaved')}</Text> : null}
        {onTheWay && tracking?.on ? (
          <Card>
            <Text style={styles.strong}>{tracking.arriveAt ? t('track.youArrive', { time: tajikClock(tracking.arriveAt, locale) }) : t('track.driverTime')}</Text>
            {/* Worked out from the road: a time given now wouldn't be shown. */}
            {tracking.byRoad ? null : tracking.arriveAt && !changing ? (
              <Button label={t('track.timeChange')} variant="outline" small style={styles.start} onPress={() => setChanging(true)} />
            ) : (
              <>
                <ArrivalPicker value={choice} onChange={setChoice} />
                <Button label={t('track.timeSave')} variant="outline" disabled={!at || step.isPending} onPress={saveTime} />
              </>
            )}
          </Card>
        ) : null}
        {onTheWay && tracking && !tracking.isNext ? <Button label={t('track.makeNext')} variant="outline" disabled={step.isPending} onPress={makeNext} /> : null}

        <FormError message={step.error?.message} />
        {order.next === 'picked-up' ? <Button label={t('order.pickedUp')} icon="cube-outline" disabled={step.isPending || at === undefined} onPress={pickUp} /> : null}
        {onTheWay ? <Button label={t('order.delivered')} icon="checkmark-circle-outline" disabled={step.isPending} onPress={delivered} /> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl * 2, gap: spacing.md },
  top: { gap: spacing.sm, alignItems: 'flex-start' },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  collect: { backgroundColor: colors.primaryLight, borderRadius: radius.md, padding: spacing.lg, gap: 4 },
  label: { fontSize: 13, color: colors.muted, marginBottom: 4 },
  strong: { fontSize: 17, fontWeight: '700', color: colors.ink, marginBottom: 4 },
  text: { fontSize: 15, lineHeight: 22, color: colors.ink },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
  start: { alignSelf: 'flex-start', marginTop: spacing.sm },
  warning: { fontSize: 15, color: colors.danger },
});
