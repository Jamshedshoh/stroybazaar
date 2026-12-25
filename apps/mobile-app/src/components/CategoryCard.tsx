import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import CatalogIconView from '@/components/CatalogIconView';
import { colors, radius, shadow, spacing } from '@/theme';
import type { CatalogIcon } from '@/types';

/**
 * A catalog level as an icon card, for the horizontal rows on Home and Catalog. `icon` is the node's
 * icon, or an Ionicons name for cards that are not nodes; `count` is how many products it holds (0: no offers yet).
 */
export default function CategoryCard({
  label,
  icon,
  count,
  selected = false,
  onPress,
}: {
  label: string;
  icon: CatalogIcon | string;
  count?: number;
  selected?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const color = selected ? colors.white : colors.primaryDark;
  return (
    <Pressable
      style={[styles.card, selected && styles.cardSelected]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <View style={[styles.icon, selected && styles.iconSelected]}>
        {typeof icon === 'string' ? <CatalogIconView icon={null} fallback={icon} size={24} color={color} /> : <CatalogIconView icon={icon} size={24} color={color} />}
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {label}
      </Text>
      {count !== undefined ? <Text style={styles.count}>{count > 0 ? t('catalog.found', { count }) : t('catalog.noOffers')}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 96,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: spacing.md,
    marginRight: spacing.md,
    ...shadow.card,
  },
  cardSelected: { borderColor: colors.primary },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSelected: { backgroundColor: colors.primary },
  name: { fontSize: 11, fontWeight: '700', color: colors.ink, textAlign: 'center', marginTop: 8 },
  count: { fontSize: 10, color: colors.muted, textAlign: 'center', marginTop: 2 },
});
