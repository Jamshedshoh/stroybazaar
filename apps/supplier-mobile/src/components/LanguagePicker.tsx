import { LOCALES, type Locale } from '@stroybazaar/shared';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocale } from '@/store/locale';
import { Chip } from './ui';

const NAMES: Record<Locale, string> = { tj: 'Тоҷикӣ', ru: 'Русский', en: 'English' };

/** en / ru / tj, each in its own language. */
export function LanguagePicker() {
  const { locale, setLocale } = useLocale();
  return (
    <View style={styles.row}>
      {LOCALES.map((option) => (
        <Chip key={option} label={NAMES[option]} selected={option === locale} onPress={() => setLocale(option)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 } });
