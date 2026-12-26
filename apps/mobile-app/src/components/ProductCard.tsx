import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { colors, radius, shadow, spacing } from '@/theme';
import type { CatalogIcon, Product } from '@/types';
import { dealPercent, formatMoney, localize } from '@/utils/format';
import ProductImage from './ProductImage';

export default function ProductCard({
  product,
  onPress,
  width,
  icon,
}: {
  product: Product;
  onPress: () => void;
  width?: number;
  /** A catalog icon closer than the product's category, when the screen knows one. */
  icon?: CatalogIcon;
}) {
  const { t } = useTranslation();
  const percent = dealPercent(product);
  return (
    <Pressable
      style={[styles.card, width ? { width } : undefined]}
      accessibilityRole="button"
      onPress={onPress}
      android_ripple={{ color: colors.line, borderless: false }}
    >
      <ProductImage product={product} icon={icon} style={styles.image}>
        {product.wholesaleTiers.length > 0 ? (
          <View style={styles.wholesaleFlag}>
            <Text style={styles.wholesaleFlagText}>{t('common.wholesale')}</Text>
          </View>
        ) : null}
        {percent !== null ? (
          <View style={styles.dealFlag}>
            <Text style={styles.dealFlagText}>{t('product.deal', { percent })}</Text>
          </View>
        ) : null}
      </ProductImage>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={2}>
          {localize(product.name)}
        </Text>
        <Text style={styles.attributes} numberOfLines={1}>
          {localize(product.attributes)}
        </Text>
        <View style={styles.footer}>
          <View style={{ flexShrink: 1 }}>
            {product.dealPrice !== null ? (
              <>
                <Text style={styles.oldPrice}>{formatMoney(product.price)}</Text>
                <Text style={[styles.price, styles.dealPrice]}>{formatMoney(product.dealPrice)}</Text>
              </>
            ) : (
              <Text style={styles.price}>{formatMoney(product.price)}</Text>
            )}
            <Text style={styles.unit}>/ {localize(product.unit)}</Text>
          </View>
          <Ionicons name="arrow-forward-circle" size={22} color={colors.primaryDark} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderColor: colors.line, borderWidth: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    overflow: 'hidden',
    marginBottom: spacing.md,
    ...shadow.card,
  },
  image: { height: 130 },
  wholesaleFlag: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  wholesaleFlagText: { fontSize: 10, fontWeight: '700', color: colors.primaryDark },
  dealFlag: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: colors.danger,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  dealFlagText: { fontSize: 10, fontWeight: '700', color: colors.white },
  oldPrice: { fontSize: 11, color: colors.muted, textDecorationLine: 'line-through' },
  dealPrice: { color: colors.danger },
  body: { padding: spacing.md, flex: 1 },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink, minHeight: 36 },
  attributes: { fontSize: 12, color: colors.muted, marginTop: 4 },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  price: { fontSize: 16, fontWeight: '800', color: colors.ink },
  unit: { fontSize: 11, color: colors.muted },
});
