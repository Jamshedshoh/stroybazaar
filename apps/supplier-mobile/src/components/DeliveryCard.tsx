import type { DeliveryApi, SupplierApi } from '@stroybazaar/api-client';
import { useNavigation } from '@react-navigation/native';
import { priceStep, type PriceRange } from '@stroybazaar/shared';
import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { delivery as deliveryApi, deliveryErrorMessage } from '@/api/client';
import { useDeliverySettings, useDeliveryStep, useOldLoad, useOwnDrivers } from '@/hooks/useDelivery';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { colors, spacing } from '@/theme';
import { Field, FormError } from './Field';
import { Badge, Button, Card, Chip } from './ui';

type Order = SupplierApi['Order'];
type Settings = DeliveryApi['DeliverySettings'] | undefined;
type Parts = { order: Order; settings: Settings; step: ReturnType<typeof useDeliveryStep> };

const TONES = { needs_price: 'primary', waiting_buyer: 'info', declined: 'primary', accepted: 'success' } as const;

/** Whether there is anything to show or do about how this order gets to its buyer. */
export const hasDeliveryCard = (order: Order) => order.status === 'confirmed' || order.status === 'out_for_delivery' || (order.delivery !== null && (order.status !== 'cancelled' || order.delivery.price !== null)) || order.ownDriver !== null || order.hasDelivery;

/** How an order gets to its buyer, as on the website: the delivery price, who brings it, or the pickup. The order works without it. */
export function DeliveryCard({ order }: { order: Order }) {
  const { t, locale } = useT();
  const settings = useDeliverySettings();
  const oldLoad = useOldLoad(order);
  const step = useDeliveryStep(order.id);
  const parts = { order, settings: settings.data, step };

  return (
    <Card style={styles.card}>
      <Text style={styles.title}>{t('delivery.title')}</Text>
      {settings.isError && !settings.data ? <Text style={styles.muted}>{t('delivery.unavailable')}</Text> : null}
      {order.delivery ? <Price {...parts} delivery={order.delivery} /> : null}
      {order.way === 'pickup' ? <Pickup {...parts} /> : null}
      {oldLoad.data ? (
        <LoadOfBefore load={oldLoad.data} step={step} />
      ) : settings.data || settings.isError ? (
        // A change from elsewhere starts the form again.
        <OwnDriver key={JSON.stringify([order.ownDriverId, order.driverPickup])} {...parts} />
      ) : null}
      {order.canTakeOver ? <TakeOver {...parts} /> : null}
      {order.canCancel ? <Cancel {...parts} /> : null}
      <FormError message={deliveryErrorMessage(step.error, locale)} />
    </Card>
  );
}

function Price({ order, settings, step, delivery }: Parts & { delivery: NonNullable<Order['delivery']> }) {
  const { t, money } = useT();
  const [changing, setChanging] = useState(false);
  const range = settings?.ranges.find((row) => row.city === order.city) ?? null;
  const open = order.status !== 'cancelled';
  const asks = delivery.state === 'needs_price' || delivery.state === 'declined';
  return (
    <View style={styles.part}>
      {open ? <Badge label={t(`price.state.${delivery.state}`)} tone={TONES[delivery.state]} /> : null}
      {delivery.overdue ? <Text style={styles.warning}>{t('price.overdue')}</Text> : null}
      {delivery.price !== null ? (
        <Text style={styles.text}>
          {t('price.products')} {money(order.total)} + {t('price.delivery')} {money(delivery.price)} = <Text style={styles.strong}>{money(order.finalTotal)}</Text>
        </Text>
      ) : null}
      {delivery.declineNote ? (
        <Text style={styles.text}>
          {t('price.buyerNote')}: {delivery.declineNote}
        </Text>
      ) : null}
      {open && (asks || (changing && delivery.state === 'waiting_buyer')) ? <PriceForm key={delivery.price} order={order} range={range} price={delivery.price} step={step} onSent={() => setChanging(false)} /> : null}
      {open && delivery.state === 'waiting_buyer' && !changing ? <Button label={t('price.change')} variant="outline" small onPress={() => setChanging(true)} /> : null}
    </View>
  );
}

/** The price, with the final one as it is typed. An unusual price is asked about once. */
function PriceForm({ order, range, price, step, onSent }: { order: Order; range: PriceRange | null; price: number | null; step: Parts['step']; onSent: () => void }) {
  const { t, money } = useT();
  const [typed, setTyped] = useState(price === null ? '' : String(price));
  const [asked, setAsked] = useState<number | null>(null);
  const { amount, next } = priceStep(typed, range, asked);
  const press = () => {
    if (amount === null) return;
    if (next === 'ask') setAsked(amount);
    else step.mutate(() => deliveryApi.setPrice(order.id, amount), { onSuccess: onSent });
  };
  return (
    <View>
      <Text style={styles.hint}>{t('price.hint')}</Text>
      <Field label={t('price.field')} value={typed} onChangeText={setTyped} keyboardType="decimal-pad" maxLength={12} error={typed.trim() && amount === null ? t('price.bad') : null} />
      {range ? <Text style={styles.hint}>{t('price.range', { min: money(range.min), max: money(range.max) })}</Text> : null}
      {amount !== null ? (
        <Text style={[styles.text, styles.below]}>
          {t('price.final')}: <Text style={styles.strong}>{money(order.total + amount)}</Text>
        </Text>
      ) : null}
      {next === 'confirm' && range ? <Text style={[styles.warning, styles.below]}>{t('price.outside', { min: money(range.min), max: money(range.max), price: money(amount) })}</Text> : null}
      <Button label={next === 'confirm' ? t('price.sure', { price: money(amount) }) : t('price.send')} disabled={amount === null || step.isPending} onPress={press} />
    </View>
  );
}

/** Who brings the order: shown while one is named, and chosen until it is collected. */
function OwnDriver({ order, settings, step }: Parts) {
  const { t } = useT();
  const navigation = useNavigation<Nav>();
  const { data: drivers } = useOwnDrivers();
  const place = order.driverPickup ?? settings?.pickups.find((row) => row.city === order.city);
  const [driverId, setDriverId] = useState(order.ownDriverId);
  const [address, setAddress] = useState(place?.address ?? '');
  const [note, setNote] = useState(place?.note ?? '');
  const sent = order.ownDriver;
  const save = () =>
    step.mutate(() => deliveryApi.sendOwnDriver(order.id, { ownDriverId: driverId, pickup: address.trim() ? { address: address.trim(), note: note.trim() || null } : undefined }));
  return (
    <>
      {sent ? (
        <View>
          <Text style={styles.muted}>{t('ownDrivers.sent')}</Text>
          <Driver name={sent.name} phone={sent.phone} vehicle={sent.vehicle} plate={sent.plate} />
          {order.driverPickup ? (
            <Text style={styles.muted}>
              {t('ownDrivers.pickup')}: {[order.driverPickup.address, order.driverPickup.note].filter(Boolean).join(', ')}
            </Text>
          ) : null}
        </View>
      ) : null}
      {order.canNameDriver && drivers ? (
        <View>
          {drivers.length > 0 ? (
            <>
              <Text style={styles.label}>{t('ownDrivers.send')}</Text>
              <View style={styles.chips}>
                <Chip label={t('ownDrivers.nobody')} selected={driverId === null} onPress={() => setDriverId(null)} />
                {drivers.map((driver) => (
                  <Chip key={driver.id} label={`${driver.name}, ${driver.vehicle}`} selected={driver.id === driverId} onPress={() => setDriverId(driver.id)} />
                ))}
              </View>
              {driverId ? (
                <>
                  <Field label={t('ownDrivers.pickup')} value={address} onChangeText={setAddress} maxLength={300} />
                  <Field label={t('ownDrivers.pickupNote')} value={note} onChangeText={setNote} maxLength={500} />
                </>
              ) : null}
              <Button label={t('ownDrivers.save')} small disabled={step.isPending} onPress={save} style={styles.below} />
            </>
          ) : null}
          <Button label={t('ownDrivers.add')} icon="add" variant="outline" small onPress={() => navigation.navigate('Delivery')} />
        </View>
      ) : null}
    </>
  );
}

function Driver({ name, phone, vehicle, plate }: { name: string; phone: string; vehicle: string; plate: string }) {
  return (
    <View>
      <Text style={styles.strong}>{name}</Text>
      <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${phone}`).catch(() => undefined)}>
        {phone}
      </Text>
      <Text style={styles.muted}>
        {vehicle} · {plate}
      </Text>
    </View>
  );
}

function Pickup({ order, step }: Parts) {
  const { t, dateTime } = useT();
  if (order.pickup?.readyAt) return <Text style={styles.text}>{t('way.readySince', { time: dateTime(order.pickup.readyAt) })}</Text>;
  if (order.status !== 'confirmed') return null;
  return (
    <>
      <Button label={t('pickup.ready')} icon="checkmark" disabled={step.isPending} onPress={() => step.mutate(() => deliveryApi.ready(order.id))} />
      <Text style={styles.hint}>{t('pickup.readyHint')}</Text>
    </>
  );
}

function TakeOver({ order, step }: Parts) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  if (!open) return <Button label={t('takeOver.open')} variant="outline" small onPress={() => setOpen(true)} />;
  const needsAddress = !order.deliveryAddress;
  return (
    <View>
      <Text style={styles.hint}>{t('takeOver.hint')}</Text>
      {needsAddress ? <Field label={t('field.address')} value={address} onChangeText={setAddress} maxLength={500} /> : null}
      <Button label={t('takeOver.open')} disabled={step.isPending || (needsAddress && !address.trim())} onPress={() => step.mutate(() => deliveryApi.takeOver(order.id, address.trim() || undefined))} />
    </View>
  );
}

function Cancel({ order, step }: Parts) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) return <Button label={t('cancel.open')} variant="outline" small onPress={() => setOpen(true)} />;
  return (
    <View>
      <Text style={styles.hint}>{t('cancel.hint')}</Text>
      <Field label={t('cancel.reason')} value={reason} onChangeText={setReason} maxLength={500} />
      <Button label={t('cancel.open')} disabled={step.isPending || !reason.trim()} onPress={() => step.mutate(() => deliveryApi.cancelOrder(order.id, reason.trim()))} />
    </View>
  );
}

/** A driver from the load board of before who has, or had, the order. */
function LoadOfBefore({ load, step }: { load: DeliveryApi['SupplierLoad']; step: Parts['step'] }) {
  const { t, text, dateTime } = useT();
  return (
    <View style={styles.part}>
      {load.status !== 'open' ? <Badge label={t(`delivery.status.${load.status}`)} tone="info" /> : null}
      {load.driver ? <Driver name={load.driver.name} phone={load.driver.phone} vehicle={text(load.driver.vehicle)} plate={load.driver.plate} /> : null}
      {load.status === 'assigned' && load.arriveAt ? (
        <Text style={styles.text}>
          {t('delivery.arriveAt')}: {dateTime(load.arriveAt)}
        </Text>
      ) : null}
      {load.canDrop ? (
        <>
          <Button label={t('delivery.drop')} variant="outline" small disabled={step.isPending} onPress={() => step.mutate(() => deliveryApi.dropOldDriver(load.id))} />
          <Text style={styles.hint}>{t('delivery.dropHint')}</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  part: { gap: spacing.sm, alignItems: 'stretch' },
  title: { fontSize: 15, fontWeight: '700', color: colors.ink },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  hint: { fontSize: 12, color: colors.muted, marginBottom: spacing.sm },
  muted: { fontSize: 13, color: colors.muted },
  text: { fontSize: 13, color: colors.ink },
  strong: { fontSize: 14, fontWeight: '700', color: colors.ink },
  below: { marginBottom: spacing.sm },
  warning: { fontSize: 13, color: colors.primaryDark, fontWeight: '600' },
  link: { fontSize: 14, fontWeight: '600', color: colors.primaryDark, paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: spacing.sm },
});
