import Ionicons from '@expo/vector-icons/Ionicons';
import { CATALOG_ICONS } from '@stroybazaar/shared';
import React from 'react';
import { Image } from 'react-native';
import type { CatalogIcon } from '@/types';

const IONICONS = new Map<string, string>(CATALOG_ICONS.map((icon) => [icon.name, icon.ionicon]));

/**
 * A catalog node's icon: a built-in one as its Ionicons glyph, or the image moderators uploaded.
 * `fallback` (an Ionicons name) stands in for no icon, or one this app doesn't know.
 */
export default function CatalogIconView({
  icon,
  size,
  color,
  fallback = 'cube-outline',
}: {
  icon: CatalogIcon | undefined;
  size: number;
  color: string;
  fallback?: string;
}) {
  if (icon?.kind === 'image') {
    return <Image source={{ uri: icon.url }} style={{ width: size, height: size, borderRadius: 6 }} resizeMode="cover" accessibilityIgnoresInvertColors />;
  }
  const name = (icon?.kind === 'builtin' && IONICONS.get(icon.name)) || fallback;
  return <Ionicons name={name as never} size={size} color={color} />;
}
