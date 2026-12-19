import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useCategoryIcon } from '@/hooks/useCatalog';
import { colors } from '@/theme';
import type { Product } from '@/types';
import { localize } from '@/utils/format';

/**
 * The product's image (from media-api, or the supplier's image link), or its category icon when it
 * has none or it fails to load. The moderator-approved caption is read out by screen readers.
 */
export default function ProductImage({
  product,
  iconSize = 42,
  style,
  children,
}: {
  product: Product;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const icon = useCategoryIcon();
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
        <Ionicons name={icon(product.categoryId) as never} size={iconSize} color={colors.primaryDark} />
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
