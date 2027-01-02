import { ARRIVAL_CHOICES } from '@stroybazaar/shared';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useT } from '@/i18n';
import { nextClock } from '@/lib/clock';
import { spacing } from '@/theme';
import { Field } from './Field';
import { Chip } from './ui';

/** What the driver chose: nothing, a quick answer, the time by road, or a clock time. */
export type Choice = { kind: 'none' } | { kind: 'in'; minutes: number } | { kind: 'clock'; text: string };

/** The moment chosen; null when nothing is said, undefined while a clock time isn't one yet. */
export function momentOf(choice: Choice): string | null | undefined {
  if (choice.kind === 'none') return null;
  if (choice.kind === 'clock') return nextClock(choice.text) ?? undefined;
  return new Date(Date.now() + choice.minutes * 60_000).toISOString();
}

export function ArrivalPicker({ value, onChange, road, optional = false }: { value: Choice; onChange: (choice: Choice) => void; /** Minutes by road, when known. */ road?: number | null; optional?: boolean }) {
  const { t } = useT();
  const quick = ARRIVAL_CHOICES.filter((choice) => choice !== 'other');
  return (
    <View>
      <View style={styles.chips}>
        {optional ? <Chip label={t('track.in.none')} selected={value.kind === 'none'} onPress={() => onChange({ kind: 'none' })} /> : null}
        {road ? <Chip label={t('order.byRoad', { minutes: road })} selected={value.kind === 'in' && value.minutes === road} onPress={() => onChange({ kind: 'in', minutes: road })} /> : null}
        {quick
          .filter((minutes) => Number(minutes) !== road)
          .map((minutes) => (
            <Chip key={minutes} label={t(`track.in.${minutes}`)} selected={value.kind === 'in' && value.minutes === Number(minutes)} onPress={() => onChange({ kind: 'in', minutes: Number(minutes) })} />
          ))}
        <Chip label={t('track.in.other')} selected={value.kind === 'clock'} onPress={() => onChange({ kind: 'clock', text: '' })} />
      </View>
      {value.kind === 'clock' ? <Field label={t('order.clock')} value={value.text} onChangeText={(text) => onChange({ kind: 'clock', text })} keyboardType="numbers-and-punctuation" maxLength={5} autoFocus /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: spacing.md } });
