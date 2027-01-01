import Ionicons from '@expo/vector-icons/Ionicons';
import type { DeliveryApi } from '@stroybazaar/api-client';
import { CITY_NAMES, notCoveredReady, type City } from '@stroybazaar/shared';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { deliveryErrorMessage } from '@/api/client';
import { useSaveDeliverySettings } from '@/hooks/useDelivery';
import { useT } from '@/i18n';
import { colors, spacing } from '@/theme';
import { cityLabel } from '@/utils/format';
import { Field, FormError } from './Field';
import { Notice } from './Stats';
import { Button } from './ui';

type Settings = DeliveryApi['DeliverySettings'];

/**
 * Whether the supplier covers delivery, saved with a tap. On the overview and the Delivery screen.
 * "Not covered" needs another way for buyers: when something is missing, a tap opens the form for it and both are saved together.
 * With `allWays` the form is always there.
 */
export function CoveredChoice({ settings, allWays = false }: { settings: Settings; allWays?: boolean }) {
  const { t, locale } = useT();
  const save = useSaveDeliverySettings();
  const [choosing, setChoosing] = useState(false);
  const ready = notCoveredReady(settings);
  // A city added later can leave "Not covered" without a way there.
  const setup = choosing || (!settings.covered && !ready);
  const covered = settings.covered && !choosing;
  const choose = (next: boolean) => {
    if (next === covered) return;
    save.reset();
    if (!next && !ready) setChoosing(true);
    else if (next && settings.covered) setChoosing(false);
    else save.mutate({ covered: next });
  };
  return (
    <View style={styles.box}>
      {settings.citiesWithoutWay.length > 0 ? <Notice text={t('covered.noWay', { cities: settings.citiesWithoutWay.map((city) => cityLabel(city, locale)).join(', ') })} /> : null}
      {(['yes', 'no'] as const).map((value) => {
        const selected = covered === (value === 'yes');
        return (
          <Pressable
            key={value}
            style={styles.row}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            disabled={save.isPending}
            onPress={() => choose(value === 'yes')}
          >
            <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? colors.primary : colors.muted} />
            <View style={styles.texts}>
              <Text style={styles.title}>{t(`covered.${value}`)}</Text>
              <Text style={styles.hint}>{t(`covered.${value}Hint`)}</Text>
            </View>
          </Pressable>
        );
      })}
      <Text style={styles.hint}>{t('covered.newOrders')}</Text>
      <FormError message={deliveryErrorMessage(save.error, locale)} />
      {allWays || setup ? <OtherWays settings={settings} setup={setup} onSaved={() => setChoosing(false)} /> : null}
    </View>
  );
}

/** What else buyers can choose, and where they pick up. While setting up, "Not covered" is saved with it. */
function OtherWays({ settings, setup, onSaved }: { settings: Settings; setup: boolean; onSaved: () => void }) {
  const { t, locale } = useT();
  const save = useSaveDeliverySettings();
  const [picked, setPicked] = useState<{ pickup?: boolean; buyerDriver?: boolean }>({});
  // Until the supplier says otherwise, pickup is switched on for "Not covered" when nothing else is.
  const ways = { pickup: settings.pickup || (setup && !settings.buyerDriver), buyerDriver: settings.buyerDriver, ...picked };
  // Cities the supplier has left keep their address, and can be cleared.
  const [cities] = useState<City[]>([...new Set([...settings.cities, ...settings.pickups.map((place) => place.city)])]);
  const [places, setPlaces] = useState(() =>
    cities.map((city) => {
      const place = settings.pickups.find((row) => row.city === city);
      return { city, address: place?.address ?? '', area: place?.area ?? '', note: place?.note ?? '' };
    }),
  );
  const change = (city: City, part: Partial<(typeof places)[number]>) => {
    save.reset();
    setPlaces((rows) => rows.map((row) => (row.city === city ? { ...row, ...part } : row)));
  };
  const submit = () =>
    save.mutate(
      {
        ...(setup && { covered: false }),
        ...ways,
        // Without an area the address would be all drivers see, so the city stands in for it.
        pickups: places.filter((p) => p.address.trim()).map((p) => ({ city: p.city, address: p.address.trim(), area: p.area.trim() || CITY_NAMES[p.city].ru, note: p.note.trim() || null })),
      },
      { onSuccess: onSaved },
    );
  return (
    <View style={styles.form}>
      <Text style={styles.title}>{t('ways.title')}</Text>
      {(['pickup', 'buyerDriver'] as const).map((way) => (
        <View key={way}>
          <View style={styles.switchRow}>
            <Text style={styles.switchText}>{t(`ways.${way}`)}</Text>
            <Switch
              value={ways[way]}
              onValueChange={(on) => {
                save.reset();
                setPicked((before) => ({ ...before, [way]: on }));
              }}
              trackColor={{ true: colors.primary }}
              accessibilityLabel={t(`ways.${way}`)}
            />
          </View>
          {way === 'buyerDriver' && !settings.driversOn ? <Text style={styles.hint}>{t('ways.driversOff')}</Text> : null}
        </View>
      ))}
      <Text style={styles.title}>{t('ways.places')}</Text>
      <Text style={styles.hint}>{t('ways.placesHint')}</Text>
      {places.map((place) => (
        <View key={place.city} style={styles.place}>
          <Text style={styles.title}>{cityLabel(place.city, locale)}</Text>
          <Field label={t('ways.address')} value={place.address} onChangeText={(address) => change(place.city, { address })} maxLength={300} />
          <Field label={t('ways.area')} value={place.area} onChangeText={(area) => change(place.city, { area })} maxLength={100} />
          <Field label={t('ways.note')} value={place.note} onChangeText={(note) => change(place.city, { note })} maxLength={500} />
        </View>
      ))}
      <FormError message={deliveryErrorMessage(save.error, locale)} />
      {save.isSuccess ? <Text style={styles.saved}>{t('common.saved')}</Text> : null}
      <Button label={t('settings.save')} icon="checkmark" disabled={save.isPending} onPress={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 4 },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  hint: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  form: { gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 4 },
  switchText: { flex: 1, fontSize: 14, color: colors.ink },
  place: { gap: 4, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line },
  saved: { color: colors.success, fontSize: 13 },
});
