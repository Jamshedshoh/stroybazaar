import { CATALOG_ICONS } from '@stroybazaar/shared';
import { describe, expect, it } from 'vitest';
// The glyph names Ionicons draws (the JSON behind Ionicons.glyphMap, readable without React Native).
import glyphMap from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';

describe('catalog icons', () => {
  it('every catalog icon has an Ionicons glyph', () => {
    const missing = CATALOG_ICONS.filter((icon) => !(icon.ionicon in glyphMap)).map((icon) => `${icon.name} → ${icon.ionicon}`);
    expect(missing).toEqual([]);
  });
});
