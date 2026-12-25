import { FAMILIES } from '@stroybazaar/shared';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui';
import { useStore } from '@/store/useStore';
import { colors, spacing } from '@/theme';
import type { SpecDisplay } from '@/types';
import { localize } from '@/utils/format';

/** A product's specs, grouped by what they describe (identity, material, use, …), as on the website. */
export default function SpecList({ specs }: { specs: SpecDisplay[] }) {
  const { t } = useTranslation();
  const language = useStore((state) => state.language);
  const number = (value: number) => (language === 'en' ? String(value) : String(value).replace('.', ','));
  const shown = (spec: SpecDisplay) => {
    if (spec.values) return spec.values.map((value) => localize(value.name)).join(', ');
    if (spec.number !== undefined) return spec.unit ? `${number(spec.number)} ${spec.unit}` : number(spec.number);
    if (spec.boolean !== undefined) return t(spec.boolean ? 'catalog.yes' : 'catalog.no');
    return spec.text ?? '';
  };
  const groups = FAMILIES.map((family) => ({ family, specs: specs.filter((spec) => spec.family === family) })).filter((group) => group.specs.length);

  return (
    <Card>
      {groups.map((group, index) => (
        <View key={group.family} style={index > 0 ? styles.group : undefined}>
          <Text style={styles.family}>{t(`product.family.${group.family}`)}</Text>
          {group.specs.map((spec) => (
            <View key={spec.label} style={styles.row}>
              <Text style={styles.name}>{localize(spec.name)}</Text>
              <Text style={styles.value}>{shown(spec)}</Text>
            </View>
          ))}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { marginTop: spacing.md },
  family: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase', marginBottom: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  name: { flex: 1, fontSize: 13, color: colors.muted },
  value: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.ink, textAlign: 'right' },
});
