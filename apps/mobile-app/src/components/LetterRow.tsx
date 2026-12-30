import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { letterRow } from '@stroybazaar/shared';
import { useTranslation } from 'react-i18next';
import { colors, radius, spacing } from '@/theme';
import type { Language } from '@/types';

/**
 * The alphabet in the app's language: a letter lists the products whose name starts with it, and a
 * second tap clears it. Letters missing from `starts` have no products and are greyed out.
 */
export default function LetterRow({
  locale,
  letter,
  starts,
  onPick,
}: {
  locale: Language;
  letter: string | undefined;
  starts: Set<string | null>;
  onPick: (letter: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const button = (label: string, key: string | undefined) => {
    const current = key === letter;
    const empty = key !== undefined && !current && !starts.has(key);
    return (
      <Pressable
        key={label}
        onPress={() => onPick(current ? undefined : key)}
        disabled={empty}
        style={[styles.letter, current && styles.letterOn]}
        accessibilityRole="button"
        accessibilityState={{ selected: current, disabled: empty }}
      >
        <Text style={[styles.text, empty && styles.textEmpty, current && styles.textOn]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.row}
      contentContainerStyle={styles.content}
      accessibilityLabel={t('catalog.letters')}
    >
      {button(t('catalog.allLetters'), undefined)}
      {letterRow(locale).map(({ key, label }) => button(label, key))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // A horizontal ScrollView grows to fill free space by default; keep it as tall as its letters.
  row: { flexGrow: 0, flexShrink: 0 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: 4 },
  letter: { minWidth: 36, height: 36, paddingHorizontal: 8, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  letterOn: { backgroundColor: colors.primary },
  text: { fontSize: 14, fontWeight: '600', color: colors.ink },
  textEmpty: { color: colors.line },
  textOn: { color: colors.white },
});
