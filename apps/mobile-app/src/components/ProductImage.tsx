import { categoryArt } from './CategoryArt';
import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { Image, Text, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import CatalogIconView from '@/components/CatalogIconView';
import { iconMap, iconOf, useRootNodes } from '@/hooks/useCatalog';
import { colors } from '@/theme';
import type { CatalogIcon, Product } from '@/types';
import { localize } from '@/utils/format';

/**
 * The product's image (from media-api, or the supplier's image link), or a catalog icon when it has
 * none or it fails to load: `icon` when the screen knows a close one, else its category's. The
 * moderator-approved caption is read out by screen readers.
 */
export default function ProductImage({
  product,
  icon,
  iconSize = 42,
  style,
  children,
}: {
  product: Product;
  icon?: CatalogIcon;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  // Categories in any city: a supplier's page lists products the buyer's city may not have.
  const { data: categories } = useRootNodes(true);
  const shown = icon ?? iconOf(product, iconMap(categories ?? []));
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = Boolean(product.image) && failed !== product.image;
  const { t } = useTranslation();
  const category = product.subgroupPath[0]?.id;
  const size = iconSize > 50 ? 160 : 72;
  const art = shown?.kind === 'image' || category === 'tools' ? null
    : categoryArt(product.subgroupId ?? undefined, size) ?? categoryArt(category, size);
  const caption = localize(product.imageCaption ?? undefined);

  return (
    <View style={[styles.box, style]}>
      {showImage ? (
        <Image
          source={{ uri: product.image! }}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
          accessible
          accessibilityLabel={caption || localize(product.name)}
          onError={() => setFailed(product.image)}
        />
      ) : art && children ? (
        <>
          {art}
          <Text style={{ position: 'absolute', bottom: 5, color: colors.muted, fontSize: 10 }}>{t('common.illustration')}</Text>
        </>
      ) : (
        <CatalogIconView icon={shown} size={iconSize} color={colors.primaryDark} />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
