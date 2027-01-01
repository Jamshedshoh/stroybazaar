import Ionicons from '@expo/vector-icons/Ionicons';
import type { AssistantPage } from '@stroybazaar/shared';
import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useAssistantHidden } from '@/hooks/usePayments';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { colors, radius, spacing } from '@/theme';

/** Opens the assistant from a screen's header; `page` tells it what the supplier was looking at. */
export function AssistantButton({ page }: { page: AssistantPage }) {
  const { t } = useT();
  const navigation = useNavigation<Nav>();
  const hidden = useAssistantHidden();
  if (hidden) return null;
  return (
    <Pressable style={styles.button} onPress={() => navigation.navigate('Assistant', { page })} accessibilityRole="button" hitSlop={8}>
      <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.primaryDark} />
      <Text style={styles.label}>{t('assistant.open')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 5, marginRight: spacing.md, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.primaryLight },
  label: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
});
