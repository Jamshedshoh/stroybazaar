import type { SupplierApi } from '@stroybazaar/api-client';
import { ARRIVAL_CHOICES, arrivalText, mapLink, readArrival, tajikClock } from '@stroybazaar/shared';
import React, { useState } from 'react';
import { Linking, StyleSheet, Switch, Text, View } from 'react-native';
import { deliveryErrorMessage, tracking as trackerApi } from '@/api/client';
import { useSaveTrackingSettings, useTracking, useTrackingSettings, useTrackingStep } from '@/hooks/useTracking';
import { useT } from '@/i18n';
import { colors, spacing } from '@/theme';
import { FormError } from './Field';
import { Button, Card, Chip } from './ui';

/** Whether the buyer can follow this delivery, and what they see of it. Nothing when tracker-api can't say. */
export function TrackingCard({ order }: { order: SupplierApi['Order'] }) {
  const { t, locale } = useT();
  const { data } = useTracking(order);
  const step = useTrackingStep(order.id);
  const [open, setOpen] = useState(false);
  if (!data?.canTrack || (order.status !== 'confirmed' && order.status !== 'out_for_delivery')) return null;
  const { on, arrival, turn, pickedUpAt, position } = data;
  const say = (choice: string) => {
    const time = readArrival(choice, '');
    if (!('error' in time)) step.mutate(() => trackerApi.setArrival(order.id, time.at), { onSuccess: () => setOpen(false) });
  };
  return (
    <Card style={styles.card}>
      <Toggle label={t('track.switch')} hint={t('track.switchHint')} value={on} disabled={step.isPending} onChange={(next) => step.mutate(() => trackerApi.set(order.id, next))} />
      {on ? (
        <>
          <Text style={arrival?.late ? styles.late : styles.strong}>{arrival ? arrivalText(arrival, locale) : t('track.noTime')}</Text>
          {pickedUpAt ? <Text style={styles.muted}>{t('track.pickedUpAt', { time: tajikClock(pickedUpAt, locale) })}</Text> : null}
          {turn ? <Text style={styles.muted}>{t(`track.supplierTurn.${turn}`)}</Text> : null}
          {position ? (
            <Text style={styles.muted}>
              {t('track.seenAt', { time: tajikClock(position.at, locale) })}{' '}
              <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(mapLink(position)).catch(() => undefined)}>
                {t('track.openMap')}
              </Text>
            </Text>
          ) : null}
          {/* Worked out from the road: a time given now wouldn't be shown. */}
          {arrival?.by === 'road' ? null : open ? (
            <View style={styles.chips}>
              {/* A named time is on the website: phones here have no date picker. */}
              {ARRIVAL_CHOICES.filter((choice) => choice !== 'other').map((choice) => (
                <Chip key={choice} label={t(`track.in.${choice}`)} selected={false} onPress={() => say(choice)} />
              ))}
              {arrival ? <Chip label={t('track.timeClear')} selected={false} onPress={() => say('none')} /> : null}
            </View>
          ) : (
            <Button label={t(arrival ? 'track.timeChange' : 'track.time')} variant="outline" small onPress={() => setOpen(true)} />
          )}
        </>
      ) : null}
      <FormError message={deliveryErrorMessage(step.error, locale)} />
    </Card>
  );
}

/** "Every delivery", in the delivery settings. */
export function TrackEvery() {
  const { t, locale } = useT();
  const settings = useTrackingSettings();
  const save = useSaveTrackingSettings();
  if (!settings.data) return null;
  return (
    <Card>
      <Toggle label={t('track.every')} hint={`${t('track.switchHint')} ${t('track.everyHint')}`} value={save.isPending ? save.variables.every : settings.data.every} disabled={save.isPending} onChange={(every) => save.mutate({ every })} />
      <FormError message={deliveryErrorMessage(save.error, locale)} />
    </Card>
  );
}

function Toggle({ label, hint, value, disabled, onChange }: { label: string; hint: string; value: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <View style={styles.grow}>
        <Text style={styles.strong}>{label}</Text>
        <Text style={styles.muted}>{hint}</Text>
      </View>
      <Switch value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: colors.primary }} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  strong: { fontSize: 15, fontWeight: '600', color: colors.ink },
  muted: { fontSize: 14, color: colors.muted },
  link: { color: colors.primaryDark, fontWeight: '600', textDecorationLine: 'underline' },
  late: { fontSize: 15, fontWeight: '600', color: colors.danger },
});
