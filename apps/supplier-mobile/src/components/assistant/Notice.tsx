import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/theme';

const TONES = {
  error: { backgroundColor: '#FEF2F2', color: '#B91C1C' },
  warning: { backgroundColor: colors.primaryLight, color: colors.primaryDark },
  success: { backgroundColor: colors.successLight, color: '#047857' },
} as const;

export function Notice({ tone = 'error', children }: { tone?: keyof typeof TONES; children: string }) {
  const { backgroundColor, color } = TONES[tone];
  return (
    <View style={[styles.box, { backgroundColor }]} accessibilityRole={tone === 'error' ? 'alert' : undefined}>
      <Text style={[styles.text, { color }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, alignSelf: 'stretch' },
  text: { fontSize: 13, lineHeight: 18 },
});
