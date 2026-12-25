import React, { useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import CatalogIconView from '@/components/CatalogIconView';
import { iconMap, iconOf, useRootNodes } from '@/hooks/useCatalog';
import { colors } from '@/theme';
import type { CatalogIcon, Product } from '@/types';
import { localize } from '@/utils/format';

/**
 * The product's image (from media-api, or the supplier's image link), or a catalog icon when it has
 * none or it fails to load: `icon` when the screen knows a close one, else its department's. The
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
  // Departments in any city: a supplier's page lists products the buyer's city may not have.
  const { data: departments } = useRootNodes(true);
  const shown = icon ?? iconOf(product, iconMap(departments ?? []));
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = Boolean(product.image) && failed !== product.image;
  const caption = localize(product.imageCaption ?? undefined);

  return (
    <View style={[styles.box, style]}>
      {showImage ? (
        <Image
          source={{ uri: product.image! }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          accessible
          accessibilityLabel={caption || localize(product.name)}
          onError={() => setFailed(product.image)}
        />
      ) : (
        <CatalogIconView icon={shown} size={iconSize} color={colors.primaryDark} />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
