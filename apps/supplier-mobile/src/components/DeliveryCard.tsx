import Ionicons from '@expo/vector-icons/Ionicons';
import type { DeliveryApi, SupplierApi } from '@stroybazaar/api-client';
import { addDays, CANDIDATE_SORTS, fromTajikInput, sortCandidates, tajikToday, type CandidateSort } from '@stroybazaar/shared';
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { delivery as deliveryApi, deliveryErrorMessage } from '@/api/client';
import { useCandidates, useDelivery, useDeliveryStep, useOwnDrivers } from '@/hooks/useDelivery';
import { useNavigation } from '@react-navigation/native';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { colors, spacing } from '@/theme';
import { Field, FormError } from './Field';
import { Badge, Button, Card, Chip } from './ui';

type Load = DeliveryApi['SupplierLoad'];
type Order = SupplierApi['Order'];
type Step = ReturnType<typeof useDeliveryStep>;

const TONES = { open: 'info', assigned: 'info', picked_up: 'primary', delivered: 'success', cancelled: 'neutral', expired: 'neutral' } as const;
const HOUR = 60 * 60 * 1000;

/** How an order gets to its buyer, as on the website: who brings it, a driver's progress, or the pickup. The order works without it. */
export function DeliveryCard({ order }: { order: Order }) {
  const { t, locale } = useT();
  const { data, isPending, isError } = useDelivery(order.id);
  const step = useDeliveryStep(order.id);
  if (isPending) return null;
  if (isError && !data) return <Text style={styles.muted}>{t('delivery.unavailable')}</Text>;
  const { load } = data;
  const ended = !load || load.status === 'cancelled' || load.status === 'expired';
  const parts = { order, delivery: data, step };

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>{t('delivery.title')}</Text>
        {!ended ? <Badge label={t(`delivery.status.${load.status}`)} tone={TONES[load.status]} /> : null}
      </View>
      {order.way === 'pickup' ? <Pickup {...parts} /> : null}
      {order.way === 'buyer_driver' && ended && order.status === 'confirmed' ? <HandoverPart key={JSON.stringify(data.handover)} {...parts} /> : null}
      {!ended ? <Progress load={load} remind={data.remindToChoose} step={step} /> : null}
      {order.way === 'supplier' && ended ? (
        <>
          <OwnDriver {...parts} />
          {load?.status === 'expired' ? <Text style={styles.warning}>{t('delivery.expired')}</Text> : null}
          {order.status === 'confirmed' && data.enabled ? <RequestForm {...parts} /> : null}
        </>
      ) : null}
      {order.canTakeOver ? <TakeOver {...parts} /> : null}
      <FormError message={deliveryErrorMessage(step.error, locale)} />
    </Card>
  );
}

/** Ready times a phone offers without a date picker: soon, or tomorrow morning in Tajikistan. */
function readyChoices() {
  const now = Date.now();
  return [now, now + HOUR, now + 3 * HOUR].map((ms) => new Date(ms).toISOString()).concat(fromTajikInput(`${addDays(tajikToday(), 1)}T09:00`)!);
}

type Parts = { order: Order; delivery: DeliveryApi['OrderDelivery']; step: Step };

function OwnDriver({ order, step }: Parts) {
  const { t } = useT();
  const navigation = useNavigation<Nav>();
  const { data: drivers = [] } = useOwnDrivers();
  const sent = order.ownDriver;
  // The order keeps a copy; its driver in the list is the one with the same details.
  const current = drivers.find((d) => sent && d.name === sent.name && d.phone === sent.phone && d.vehicle === sent.vehicle && d.plate === sent.plate)?.id;
  const send = (id: string | null) => !step.isPending && step.mutate(() => deliveryApi.sendOwnDriver(order.id, id));
  return (
    <View>
      {sent ? (
        <Text style={styles.text}>
          {t('ownDrivers.sent')}: {sent.name} · {sent.phone} · {sent.vehicle} · {sent.plate}
        </Text>
      ) : null}
      <Text style={[styles.label, styles.gap]}>{t('ownDrivers.send')}</Text>
      <View style={styles.chips}>
        <Chip label={t('ownDrivers.nobody')} selected={!sent} onPress={() => send(null)} />
        {drivers.map((driver) => (
          <Chip key={driver.id} label={`${driver.name}, ${driver.vehicle}`} selected={driver.id === current} onPress={() => send(driver.id)} />
        ))}
      </View>
      <Button label={t('ownDrivers.add')} icon="add" variant="outline" small onPress={() => navigation.navigate('Delivery')} />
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

/** Weight, address and time for a buyer who chooses the driver. */
function HandoverPart({ order, delivery: { handover, lastPickup }, step }: Parts) {
  const { t, number, dateTime } = useT();
  const [open, setOpen] = useState(!handover);
  const [weight, setWeight] = useState(handover ? String(handover.weightKg) : '');
  const [address, setAddress] = useState(handover?.pickupAddress ?? lastPickup?.address ?? '');
  const [area, setArea] = useState(handover?.pickupArea ?? lastPickup?.area ?? '');
  const [note, setNote] = useState(handover?.note ?? '');
  const [times] = useState(() => (handover && Date.parse(handover.readyAt) > Date.now() ? [handover.readyAt, ...readyChoices()] : readyChoices()));
  const [readyAt, setReadyAt] = useState(times[0]!);
  const [agreed, setAgreed] = useState(handover !== null);
  const weightKg = Math.ceil(Number(weight.replace(',', '.')));
  const cod = order.paymentMethod === 'cod';
  const send = () =>
    step.mutate(() =>
      deliveryApi.handover(order.id, {
        weightKg,
        pickupAddress: address.trim(),
        pickupArea: area.trim(),
        readyAt: Date.parse(readyAt) < Date.now() ? new Date().toISOString() : readyAt,
        ...(note.trim() && { note: note.trim() }),
        goodsPaymentAgreed: agreed,
      }),
    );
  return (
    <View>
      {handover ? (
        <Text style={styles.muted}>
          {t('handover.sent')} {t('delivery.kg', { kg: number(handover.weightKg) })} · {handover.pickupAddress} · {t('delivery.readyAt')}: {dateTime(handover.readyAt)}
        </Text>
      ) : (
        <Text style={styles.warning}>{t('handover.hint')}</Text>
      )}
      {!open ? (
        <Button label={t('handover.change')} variant="outline" small onPress={() => setOpen(true)} style={styles.gap} />
      ) : (
        <View style={styles.gap}>
          <Field label={t('delivery.weightKg')} value={weight} onChangeText={setWeight} keyboardType="numeric" maxLength={9} />
          <Field label={t('delivery.pickupAddress')} value={address} onChangeText={setAddress} maxLength={300} />
          <Field label={t('delivery.pickupArea')} value={area} onChangeText={setArea} maxLength={100} />
          <Text style={styles.label}>{t('delivery.readyField')}</Text>
          <View style={styles.chips}>
            {times.map((time) => (
              <Chip key={time} label={dateTime(time)} selected={time === readyAt} onPress={() => setReadyAt(time)} />
            ))}
          </View>
          <Field label={t('delivery.noteField')} value={note} onChangeText={setNote} multiline maxLength={500} />
          {cod ? <PaymentAgreed agreed={agreed} onChange={setAgreed} /> : null}
          <Button label={t('handover.save')} disabled={!(weightKg > 0) || !address.trim() || !area.trim() || (cod && !agreed) || step.isPending} onPress={send} />
        </View>
      )}
    </View>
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

function PaymentAgreed({ agreed, onChange }: { agreed: boolean; onChange: (agreed: boolean) => void }) {
  const { t } = useT();
  return (
    <Pressable style={styles.agree} accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} onPress={() => onChange(!agreed)}>
      <Ionicons name={agreed ? 'checkbox' : 'square-outline'} size={22} color={colors.primaryDark} />
      <Text style={styles.agreeText}>{t('delivery.codAgreed')}</Text>
    </Pressable>
  );
}

function RequestForm({ order, delivery, step }: Parts) {
  const { t, text, money, number, dateTime } = useT();
  const [open, setOpen] = useState(false);
  const [sizeId, setSizeId] = useState(delivery.offers[0]?.size.id ?? '');
  const [weight, setWeight] = useState('');
  const [pickupAddress, setPickupAddress] = useState(delivery.lastPickup?.address ?? '');
  const [pickupArea, setPickupArea] = useState(delivery.lastPickup?.area ?? '');
  const [dropoffArea, setDropoffArea] = useState('');
  const [note, setNote] = useState('');
  const [times] = useState(readyChoices);
  const [readyAt, setReadyAt] = useState(times[0]!);
  const [agreed, setAgreed] = useState(false);

  if (delivery.offers.length === 0) return <Text style={styles.muted}>{t('delivery.noOffers')}</Text>;
  if (!open) {
    return (
      <>
        <Text style={styles.muted}>{t('delivery.choice')}</Text>
        <Button label={t('delivery.request')} icon="car-outline" variant="outline" onPress={() => setOpen(true)} />
      </>
    );
  }
  const weightKg = Math.ceil(Number(weight.replace(',', '.')));
  const cod = order.paymentMethod === 'cod';
  const ready = weightKg > 0 && pickupAddress.trim() && pickupArea.trim() && dropoffArea.trim() && (!cod || agreed);
  const send = () => {
    // "Now" was a few minutes ago if the form took a while.
    const at = Date.parse(readyAt) < Date.now() ? new Date().toISOString() : readyAt;
    step.mutate(() =>
      deliveryApi.request(order.id, {
        sizeId,
        weightKg,
        pickupAddress: pickupAddress.trim(),
        pickupArea: pickupArea.trim(),
        dropoffArea: dropoffArea.trim(),
        readyAt: at,
        ...(note.trim() && { note: note.trim() }),
        goodsPaymentAgreed: agreed,
      }),
    );
  };
  return (
    <View>
      <Text style={styles.label}>{t('delivery.vehicle')}</Text>
      <View style={styles.chips}>
        {delivery.offers.map(({ size, price }) => (
          <Chip key={size.id} label={`${text(size.name)}, ${t('delivery.upTo', { kg: number(size.maxKg) })}: ${money(price)}`} selected={size.id === sizeId} onPress={() => setSizeId(size.id)} />
        ))}
      </View>
      <Text style={styles.hint}>{t('delivery.youPay')}</Text>
      <Field label={t('delivery.weightKg')} value={weight} onChangeText={setWeight} keyboardType="numeric" maxLength={9} />
      <Field label={t('delivery.pickupAddress')} value={pickupAddress} onChangeText={setPickupAddress} maxLength={300} />
      <Field label={t('delivery.pickupArea')} value={pickupArea} onChangeText={setPickupArea} maxLength={100} />
      <Field label={t('delivery.dropoffArea')} value={dropoffArea} onChangeText={setDropoffArea} maxLength={100} />
      <Text style={styles.hint}>{t('delivery.areaHint')}</Text>
      <Text style={styles.label}>{t('delivery.readyField')}</Text>
      <View style={styles.chips}>
        {times.map((time) => (
          <Chip key={time} label={dateTime(time)} selected={time === readyAt} onPress={() => setReadyAt(time)} />
        ))}
      </View>
      <Field label={t('delivery.noteField')} value={note} onChangeText={setNote} multiline maxLength={500} />
      {cod ? <PaymentAgreed agreed={agreed} onChange={setAgreed} /> : null}
      <Button label={t('delivery.send')} onPress={send} disabled={!ready || step.isPending} />
    </View>
  );
}

function Progress({ load, remind, step }: { load: Load; remind: boolean; step: Step }) {
  const { t, text, money, number, dateTime } = useT();
  const { driver } = load;
  // The buyer's own load is theirs to manage; the supplier only sees who comes.
  const mine = load.arrangedBy === 'supplier';
  const cancel = <Button label={t('delivery.stop')} variant="outline" small disabled={step.isPending} onPress={() => step.mutate(() => deliveryApi.cancel(load.id))} />;
  return (
    <>
      <Text style={styles.muted}>
        {text(load.size.name)} · {t('delivery.kg', { kg: number(load.weightKg) })} · {load.pickupArea} → {load.dropoffArea} · {t('delivery.readyAt')}: {dateTime(load.readyAt)} · {money(load.price)}
      </Text>
      {!mine && load.status === 'open' ? <Text style={styles.text}>{t('handover.sent')}</Text> : null}
      {!mine && driver && load.status !== 'delivered' ? <Text style={styles.text}>{t('handover.driver')}</Text> : null}
      {load.status === 'open' && mine ? (
        <>
          {remind ? <Text style={styles.warning}>{t('delivery.remind')}</Text> : null}
          <CandidateList loadId={load.id} step={step} />
          {cancel}
        </>
      ) : null}
      {driver ? (
        <View>
          <Text style={styles.name}>{driver.name}</Text>
          <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${driver.phone}`).catch(() => undefined)}>
            {driver.phone}
          </Text>
          <Text style={styles.muted}>
            {text(driver.vehicle)} · {driver.plate}
          </Text>
          {load.status === 'assigned' && load.arriveAt ? (
            <Text style={styles.text}>
              {t('delivery.arriveAt')}: {dateTime(load.arriveAt)}
            </Text>
          ) : null}
        </View>
      ) : null}
      {load.status === 'assigned' && mine ? (
        <>
          <Button label={t('delivery.drop')} variant="outline" small disabled={step.isPending} onPress={() => step.mutate(() => deliveryApi.drop(load.id))} />
          <Text style={styles.hint}>{t('delivery.dropHint')}</Text>
          {cancel}
        </>
      ) : null}
      {load.yourRating ? <Text style={styles.text}>{t('delivery.yourRating', { stars: load.yourRating.stars })}</Text> : null}
      {load.canRate ? <RatingForm load={load} step={step} /> : null}
    </>
  );
}

function CandidateList({ loadId, step }: { loadId: string; step: Step }) {
  const { t, text, number, dateTime } = useT();
  const [sort, setSort] = useState<CandidateSort>('soonest');
  const { data: candidates, isError } = useCandidates(loadId);
  if (!candidates) return isError ? <Text style={styles.muted}>{t('delivery.unavailable')}</Text> : null;
  if (candidates.length === 0) return <Text style={styles.text}>{t('delivery.nobodyYet')}</Text>;
  return (
    <View>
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
            <Text style={styles.name}>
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
          <Button label={t('delivery.choose')} small disabled={step.isPending} onPress={() => step.mutate(() => deliveryApi.choose(loadId, c.requestId))} />
        </View>
      ))}
    </View>
  );
}

function RatingForm({ load, step }: { load: Load; step: Step }) {
  const { t } = useT();
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  return (
    <View>
      <Text style={styles.label}>{t('delivery.rateDriver')}</Text>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => setStars(n)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${n}/5`} accessibilityState={{ selected: n === stars }}>
            <Ionicons name={n <= stars ? 'star' : 'star-outline'} size={26} color="#F59E0B" />
          </Pressable>
        ))}
      </View>
      <Field label={t('delivery.comment')} value={comment} onChangeText={setComment} maxLength={1000} />
      <Button
        label={t('delivery.sendRating')}
        small
        disabled={step.isPending}
        onPress={() => step.mutate(() => deliveryApi.rate(load.id, { stars, ...(comment.trim() && { comment: comment.trim() }) }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 15, fontWeight: '700', color: colors.ink },
  gap: { marginTop: spacing.sm },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  hint: { fontSize: 12, color: colors.muted, marginBottom: spacing.md },
  muted: { fontSize: 13, color: colors.muted },
  text: { fontSize: 13, color: colors.ink },
  warning: { fontSize: 13, color: colors.primaryDark, fontWeight: '600' },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink },
  link: { fontSize: 14, fontWeight: '600', color: colors.primaryDark, paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: spacing.sm },
  agree: { flexDirection: 'row', gap: 8, marginBottom: spacing.md },
  agreeText: { flex: 1, fontSize: 13, color: colors.ink },
  candidate: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  candidateText: { flex: 1, gap: 2 },
  stars: { flexDirection: 'row', gap: 6, marginBottom: spacing.sm },
});
