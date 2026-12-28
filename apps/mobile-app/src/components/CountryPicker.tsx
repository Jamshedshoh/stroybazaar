import Ionicons from '@expo/vector-icons/Ionicons';
import type { CountryId, PhoneCountry } from '@stroybazaar/shared';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '@/theme';

/**
 * The country code on the left of a phone field. With one country allowed it is the gray code; with more, the code
 * opens a list of the allowed countries (`name  +code`), the chosen one ticked.
 */
export function CountryPicker({
  countries,
  value,
  onChange,
  label,
}: {
  countries: readonly PhoneCountry[];
  value: CountryId;
  onChange: (id: CountryId) => void;
  /** The picker's accessible name ("Country"). */
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const chosen = countries.find((c) => c.id === value) ?? countries[0];
  if (!chosen) return null;
  if (countries.length < 2) {
    return (
      <View style={styles.code}>
        <Text style={styles.codeText}>{chosen.code}</Text>
      </View>
    );
  }
  return (
    <>
      <Pressable
        style={styles.code}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${chosen.name} ${chosen.code}`}
      >
        <Text style={styles.codeText}>{chosen.code}</Text>
        <Ionicons name="chevron-down" size={14} color={colors.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet}>
            <Text style={styles.title}>{label}</Text>
            <ScrollView>
              {countries.map((c) => (
                <Pressable
                  key={c.id}
                  style={styles.row}
                  onPress={() => {
                    onChange(c.id);
                    setOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: c.id === chosen.id }}
                >
                  <Text style={[styles.rowText, c.id === chosen.id && styles.rowSelected]}>
                    {c.name} <Text style={styles.rowCode}>{c.code}</Text>
                  </Text>
                  {c.id === chosen.id ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  code: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 12,
    backgroundColor: colors.background,
    borderRightWidth: 1,
    borderRightColor: colors.line,
  },
  codeText: { fontSize: 16, color: colors.muted },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: spacing.lg },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, maxHeight: '80%' },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  rowText: { fontSize: 15, color: colors.ink },
  rowSelected: { fontWeight: '800' },
  rowCode: { color: colors.muted, fontWeight: '400' },
});
