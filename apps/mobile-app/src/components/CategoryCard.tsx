import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, shadow, spacing } from '@/theme';

/** A category as an icon card, for the horizontal category rows on Home and Catalog. */
export default function CategoryCard({
  label,
  icon,
  selected = false,
  onPress,
}: {
  label: string;
  icon: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.card, selected && styles.cardSelected]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <View style={[styles.icon, selected && styles.iconSelected]}>
        <Ionicons name={icon as never} size={24} color={selected ? colors.white : colors.primaryDark} />
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {label}
      </Text>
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
});
