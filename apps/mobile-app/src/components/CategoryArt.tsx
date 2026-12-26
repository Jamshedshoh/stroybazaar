import React from 'react';
import { Image, View } from 'react-native';

// Display one cell of the nine-category contact sheet. Unknown nodes keep their catalog icon.
const cells = [
  ['cement', 'cements'], ['rebar', 'rebar-steel'], ['building-materials', 'bricks'],
  ['tiles', 'ceramic-porcelain', 'floors'], ['paint', 'paints'], ['plumbing'],
  ['electrical', 'wire-cable'], ['timber', 'sawn-timber'], ['tools', 'power-tools'],
];

export function categoryArt(id: string | undefined, size: number) {
  const index = cells.findIndex(ids => ids.includes(id ?? ''));
  if (index < 0) return null;
  return (
    <View style={{ width: size, height: size, overflow: 'hidden' }}>
      <Image source={require('../../assets/categories.jpg')} accessible={false}
        style={{ width: size * 3, height: size * 3, left: -(index % 3) * size, top: -Math.floor(index / 3) * size }} />
    </View>
  );
}
