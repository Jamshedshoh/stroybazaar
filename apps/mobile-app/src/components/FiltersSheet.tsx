import Ionicons from '@expo/vector-icons/Ionicons';
import { catalogQueryFromFields, parseFilters, type CatalogQuery } from '@stroybazaar/shared';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Button, Chip } from '@/components/ui';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import type { CatalogFacets, Facet } from '@/types';
import { localize } from '@/utils/format';

type Draft = {
  values: Record<string, string[]>;
  ranges: Record<string, { min: string; max: string }>;
  yes: Record<string, boolean>;
  price: { min: string; max: string };
};

/**
 * The filters for a catalog level, read with the website's rules (shared): ticked values, from–to
 * ranges, yes / no and a price range, the most used first and the rest under "More filters".
 * Nothing applies until "Show products".
 */
export default function FiltersSheet({
  visible,
  onClose,
  facets,
  query,
  onApply,
}: {
  visible: boolean;
  onClose: () => void;
  facets: CatalogFacets | undefined;
  /** What is applied now. */
  query: CatalogQuery;
  onApply: (query: CatalogQuery) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const language = useStore((state) => state.language);
  // Numbers show with the reader's decimal mark ("9,5" in Russian and Tajik); either mark reads back.
  const typed = (value: number | undefined) => (value === undefined ? '' : language === 'en' ? String(value) : String(value).replace('.', ','));
  const shown = (value: number) => typed(value);

  const fromQuery = (): Draft => {
    const draft: Draft = { values: {}, ranges: {}, yes: {}, price: { min: typed(query.priceMin), max: typed(query.priceMax) } };
    for (const [label, value] of Object.entries(parseFilters(query.filters))) {
      if (value === true) draft.yes[label] = true;
      else if (Array.isArray(value)) draft.values[label] = value;
      else draft.ranges[label] = { min: typed(value.min), max: typed(value.max) };
    }
    return draft;
  };
  const [draft, setDraft] = useState<Draft>(fromQuery);
  const [showMore, setShowMore] = useState(false);
  // Each opening starts from what is applied.
  useEffect(() => {
    if (!visible) return;
    const next = fromQuery();
    setDraft(next);
    setShowMore((facets?.more ?? []).some((f) => next.values[f.label] || next.ranges[f.label] || next.yes[f.label]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const apply = () => {
    const fields: [string, string][] = [
      ['priceMin', draft.price.min],
      ['priceMax', draft.price.max],
      ...Object.entries(draft.values).flatMap(([label, values]) => values.map((v) => [`v.${label}`, v] as [string, string])),
      ...Object.entries(draft.ranges).flatMap(([label, range]) => [[`min.${label}`, range.min], [`max.${label}`, range.max]] as [string, string][]),
      ...Object.entries(draft.yes).filter(([, on]) => on).map(([label]) => [`b.${label}`, 'true'] as [string, string]),
    ];
    // The search stays as it is; the sheet only sets filters and the price.
    onApply({ ...catalogQueryFromFields(fields), q: query.q });
  };

  const toggle = (label: string, value: string) =>
    setDraft((d) => {
      const current = d.values[label] ?? [];
      return { ...d, values: { ...d.values, [label]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] } };
    });

  const rangeInputs = (value: { min: string; max: string }, low: number, high: number, onChange: (next: { min: string; max: string }) => void) => (
    <View style={styles.range}>
      <TextInput
        value={value.min}
        onChangeText={(min) => onChange({ ...value, min })}
        placeholder={shown(low)}
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
        accessibilityLabel={t('catalog.from')}
        style={styles.input}
      />
      <Text style={styles.dash}>–</Text>
      <TextInput
        value={value.max}
        onChangeText={(max) => onChange({ ...value, max })}
        placeholder={shown(high)}
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
        accessibilityLabel={t('catalog.to')}
        style={styles.input}
      />
    </View>
  );

  const facet = (f: Facet) => (
    <View key={f.label} style={styles.facet}>
      <Text style={styles.facetName}>
        {localize(f.name)}
        {f.kind === 'range' && f.unit ? <Text style={styles.unit}>{` (${f.unit})`}</Text> : null}
      </Text>
      {f.kind === 'values' ? (
        <View style={styles.chips}>
          {f.options.map((option) => (
            <Chip
              key={option.value}
              label={`${localize(option.name)} · ${option.count}`}
              selected={(draft.values[f.label] ?? []).includes(option.value)}
              onPress={() => toggle(f.label, option.value)}
            />
          ))}
        </View>
      ) : f.kind === 'range' ? (
        rangeInputs(draft.ranges[f.label] ?? { min: '', max: '' }, f.min, f.max, (next) => setDraft((d) => ({ ...d, ranges: { ...d.ranges, [f.label]: next } })))
      ) : (
        <View style={styles.chips}>
          <Chip
            label={`${t('catalog.yes')} · ${f.count}`}
            selected={Boolean(draft.yes[f.label])}
            onPress={() => setDraft((d) => ({ ...d, yes: { ...d.yes, [f.label]: !d.yes[f.label] } }))}
          />
        </View>
      )}
    </View>
  );

  const more = facets?.more ?? [];
  const hasPrice = Boolean(facets?.price) || query.priceMin !== undefined || query.priceMax !== undefined;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.sheet, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.close')}>
            <Ionicons name="close" size={24} color={colors.ink} />
          </Pressable>
          <Text style={styles.title}>{t('catalog.filters')}</Text>
          <Pressable onPress={() => setDraft({ values: {}, ranges: {}, yes: {}, price: { min: '', max: '' } })} hitSlop={8} accessibilityRole="button">
            <Text style={styles.clear}>{t('catalog.clear')}</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {hasPrice ? (
            <View style={styles.facet}>
              <Text style={styles.facetName}>
                {t('catalog.price')}
                {facets?.price ? <Text style={styles.unit}>{` (${t('catalog.perUnit', { unit: localize(facets.price.unit) })})`}</Text> : null}
              </Text>
              {rangeInputs(draft.price, facets?.price?.min ?? 0, facets?.price?.max ?? 0, (price) => setDraft((d) => ({ ...d, price })))}
            </View>
          ) : null}
          {(facets?.facets ?? []).map(facet)}
          {more.length ? (
            <Pressable onPress={() => setShowMore(!showMore)} style={styles.more} accessibilityRole="button" accessibilityState={{ expanded: showMore }}>
              <Ionicons name={showMore ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.primaryDark} />
              <Text style={styles.moreText}>{t('catalog.moreFilters', { count: more.length })}</Text>
            </Pressable>
          ) : null}
          {showMore ? more.map(facet) : null}
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: spacing.md + insets.bottom }]}>
          <Button label={t('catalog.showProducts')} onPress={apply} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  clear: { fontSize: 14, fontWeight: '600', color: colors.primaryDark },
  body: { padding: spacing.lg, gap: spacing.lg },
  facet: { gap: spacing.sm },
  facetName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  unit: { fontWeight: '400', color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  range: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: {
    flex: 1,
    // Lets the two boxes share the row on the web, where an input keeps a default width otherwise.
    minWidth: 0,
    height: 44,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    color: colors.ink,
    fontSize: 14,
  },
  dash: { color: colors.muted },
  more: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  moreText: { fontSize: 14, fontWeight: '700', color: colors.primaryDark },
  footer: { padding: spacing.lg, paddingTop: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
});
