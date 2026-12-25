import type { SupplierApi } from '@stroybazaar/api-client';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Field } from '@/components/Field';
import { Button } from '@/components/ui';
import { useTypeSearch } from '@/hooks/useProducts';
import { useT } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

type Match = SupplierApi['ProductTypeMatch'];

/** Where a type sits, without the type itself: "Building materials › Cement". */
const placeOf = (path: SupplierApi['CatalogNodeRef'][], text: (value: SupplierApi['LocalizedText']) => string) =>
  path
    .slice(0, -1)
    .map((node) => text(node.name))
    .join(' › ');

/**
 * Finds what a product is by name, in any language. Shows the chosen type with its place in the
 * catalog, or a search whose results show theirs.
 */
export function TypeSearch({
  chosen,
  loading,
  onChoose,
  error,
}: {
  /** The chosen type, once loaded. */
  chosen: SupplierApi['SupplierProductType'] | undefined;
  /** A type is chosen and still loading. */
  loading: boolean;
  /** A type id, or '' to search again. */
  onChoose: (typeId: string) => void;
  error?: string | null;
}) {
  const { t, text } = useT();
  const [search, setSearch] = useState('');
  const [settled, setSettled] = useState('');
  // Searches a moment after typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSettled(search), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const results = useTypeSearch(settled);

  if (loading) return <ActivityIndicator color={colors.primary} style={styles.loading} />;
  if (chosen) {
    return (
      <View style={styles.chosen}>
        <View style={styles.body}>
          <Text style={styles.name}>{text(chosen.name)}</Text>
          <Text style={styles.path}>{placeOf(chosen.path, text)}</Text>
        </View>
        <Button label={t('typePicker.change')} variant="outline" small onPress={() => onChoose('')} />
      </View>
    );
  }

  const choose = (match: Match) => {
    setSearch('');
    setSettled('');
    onChoose(match.id);
  };

  return (
    <View>
      <Field
        label={t('typePicker.placeholder')}
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={() => results.data?.[0] && choose(results.data[0])}
        error={error}
      />
      {results.isFetching ? <Text style={styles.hint}>{t('typePicker.searching')}</Text> : null}
      {results.data && results.data.length === 0 && !results.isFetching ? <Text style={styles.hint}>{t('typePicker.none')}</Text> : null}
      {(results.data ?? []).map((match) => (
        <Pressable key={match.id} onPress={() => choose(match)} style={styles.result} accessibilityRole="button" accessibilityLabel={text(match.name)}>
          <Text style={styles.name}>
            {text(match.name)}
            {match.fallback ? <Text style={styles.other}>{`  ${t('typePicker.other')}`}</Text> : null}
          </Text>
          <Text style={styles.path}>{placeOf(match.path, text)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { marginVertical: spacing.md },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.background, borderRadius: radius.sm, padding: spacing.md },
  body: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink },
  other: { fontSize: 12, fontWeight: '600', color: colors.primaryDark },
  path: { fontSize: 12, color: colors.muted },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm },
  result: { paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, gap: 2 },
});
