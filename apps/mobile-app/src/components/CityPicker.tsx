import Ionicons from '@expo/vector-icons/Ionicons';
import { CITIES } from '@stroybazaar/shared';
import { useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import { cityLabel } from '@/utils/format';

/** The buyer's city, as a chip that opens the list of cities. */
export default function CityPicker() {
  const { t } = useTranslation();
  const city = useStore((state) => state.city);
  const setCity = useStore((state) => state.setCity);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        style={styles.chip}
        onPress={() => setOpen(true)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t('city.choose')}
      >
        <Ionicons name="location-outline" size={15} color={colors.primaryDark} />
        <Text style={styles.chipText}>{cityLabel(city)}</Text>
        <Ionicons name="chevron-down" size={14} color={colors.primaryDark} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet}>
            <Text style={styles.title}>{t('city.choose')}</Text>
            <Text style={styles.hint}>{t('city.hint')}</Text>
            <ScrollView>
              {CITIES.map((option) => (
                <Pressable
                  key={option}
                  style={styles.row}
                  onPress={() => {
                    setCity(option);
                    setOpen(false);
                    void queryClient.invalidateQueries();
                  }}
                >
                  <Text style={[styles.rowText, option === city && styles.rowSelected]}>{cityLabel(option)}</Text>
                  {option === city ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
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
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: spacing.lg },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, maxHeight: '80%' },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  hint: { fontSize: 12, color: colors.muted, marginTop: 4, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  rowText: { fontSize: 15, color: colors.ink },
  rowSelected: { fontWeight: '800', color: colors.primaryDark },
});
