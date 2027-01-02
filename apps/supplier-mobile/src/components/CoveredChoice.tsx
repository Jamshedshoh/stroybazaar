import Ionicons from '@expo/vector-icons/Ionicons';
import type { DeliveryApi } from '@stroybazaar/api-client';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { deliveryErrorMessage } from '@/api/client';
import { useSaveDeliverySettings } from '@/hooks/useDelivery';
import { useT } from '@/i18n';
import { colors, spacing } from '@/theme';
import { FormError } from './Field';

/** Whether the supplier covers delivery, saved with a tap. On the overview and the Delivery screen. */
export function CoveredChoice({ settings }: { settings: DeliveryApi['DeliverySettings'] }) {
  const { t, locale } = useT();
  const save = useSaveDeliverySettings();
  return (
    <View style={styles.box}>
      {(['yes', 'no'] as const).map((value) => {
        const selected = settings.covered === (value === 'yes');
        return (
          <Pressable
            key={value}
            style={styles.row}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            disabled={save.isPending}
            onPress={() => !selected && save.mutate({ covered: value === 'yes' })}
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
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 4 },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  hint: { fontSize: 12, color: colors.muted, lineHeight: 17 },
});
