import type { SupplierApi } from '@stroybazaar/api-client';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Field } from '@/components/Field';
import { Button } from '@/components/ui';
import { useCatalogBrowse, useSubgroupSearch } from '@/hooks/useProducts';
import { useT } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

type Match = SupplierApi['SubgroupMatch'];
type BrowseNode = SupplierApi['SupplierCatalogNode'];

/** Where a subgroup sits, without the subgroup itself: "Building Materials › Cement & concrete". */
const placeOf = (path: SupplierApi['CatalogNodeRef'][], text: (value: SupplierApi['LocalizedText']) => string) =>
  path
    .slice(0, -1)
    .map((node) => text(node.name))
    .join(' › ');

/** Category › group › subgroup: opening a category or group lists what is under it; a subgroup is picked. */
function CatalogBrowser({ onPick }: { onPick: (subgroupId: string) => void }) {
  const { t, text } = useT();
  const [trail, setTrail] = useState<BrowseNode[]>([]);
  const nodes = useCatalogBrowse(trail.at(-1)?.id ?? null, true);
  // A node that has gone since it was listed: start again from the top.
  useEffect(() => {
    if (nodes.isError && trail.length) setTrail([]);
  }, [nodes.isError, trail.length]);

  return (
    <View style={styles.browser}>
      <View style={styles.trail}>
        <Pressable onPress={() => setTrail([])} accessibilityRole="button">
          <Text style={styles.trailLink}>{t('subgroupPicker.top')}</Text>
        </Pressable>
        {trail.map((node, i) => (
          <Pressable key={`${node.id}-${i}`} onPress={() => setTrail(trail.slice(0, i + 1))} accessibilityRole="button">
            <Text style={styles.trailLink}>{` › ${text(node.name)}`}</Text>
          </Pressable>
        ))}
      </View>
      {nodes.isFetching ? <Text style={styles.hint}>{t('subgroupPicker.searching')}</Text> : null}
      {nodes.data && nodes.data.length === 0 && !nodes.isFetching ? <Text style={styles.hint}>{t('subgroupPicker.empty')}</Text> : null}
      {(nodes.data ?? []).map((node) => (
        <Pressable
          key={`${node.id}-${text(node.name)}`}
          onPress={() => (node.level === 'subgroup' ? onPick(node.id) : setTrail([...trail, node]))}
          style={styles.result}
          accessibilityRole="button"
          accessibilityLabel={text(node.name)}
        >
          <Text style={node.level === 'subgroup' ? styles.name : styles.branch}>
            {text(node.name)}
            {node.fallback ? <Text style={styles.other}>{`  ${t('subgroupPicker.other')}`}</Text> : null}
            {node.level !== 'subgroup' ? <Text style={styles.chevron}>{'  ›'}</Text> : null}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Finds where a product belongs, by name in any language or by browsing the catalog. Shows the
 * chosen subgroup with its place in the catalog, or a search whose results show theirs.
 */
export function SubgroupSearch({
  chosen,
  loading,
  onChoose,
  error,
}: {
  /** The chosen subgroup, once loaded. */
  chosen: SupplierApi['SupplierSubgroup'] | undefined;
  /** A subgroup is chosen and still loading. */
  loading: boolean;
  /** A subgroup id, or '' to search again. */
  onChoose: (subgroupId: string) => void;
  error?: string | null;
}) {
  const { t, text } = useT();
  const [search, setSearch] = useState('');
  const [settled, setSettled] = useState('');
  const [browsing, setBrowsing] = useState(false);
  // Searches a moment after typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSettled(search), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const results = useSubgroupSearch(settled);

  if (loading) return <ActivityIndicator color={colors.primary} style={styles.loading} />;
  if (chosen) {
    return (
      <View style={styles.chosen}>
        <View style={styles.body}>
          <Text style={styles.name}>{text(chosen.name)}</Text>
          <Text style={styles.path}>{placeOf(chosen.path, text)}</Text>
        </View>
        <Button label={t('subgroupPicker.change')} variant="outline" small onPress={() => onChoose('')} />
      </View>
    );
  }

  const choose = (subgroupId: string) => {
    setSearch('');
    setSettled('');
    setBrowsing(false);
    onChoose(subgroupId);
  };

  return (
    <View>
      <Field
        label={t('subgroupPicker.placeholder')}
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={() => results.data?.[0] && choose(results.data[0].id)}
        error={error}
      />
      {results.isFetching ? <Text style={styles.hint}>{t('subgroupPicker.searching')}</Text> : null}
      {results.data && results.data.length === 0 && !results.isFetching ? <Text style={styles.hint}>{t('subgroupPicker.none')}</Text> : null}
      {(results.data ?? []).map((match: Match) => (
        <Pressable key={match.id} onPress={() => choose(match.id)} style={styles.result} accessibilityRole="button" accessibilityLabel={text(match.name)}>
          <Text style={styles.name}>
            {text(match.name)}
            {match.fallback ? <Text style={styles.other}>{`  ${t('subgroupPicker.other')}`}</Text> : null}
          </Text>
          <Text style={styles.path}>{placeOf(match.path, text)}</Text>
        </Pressable>
      ))}
      <View style={styles.browse}>
        <Button label={t('subgroupPicker.browse')} variant="outline" small onPress={() => setBrowsing(!browsing)} />
      </View>
      {browsing ? <CatalogBrowser onPick={choose} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { marginVertical: spacing.md },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.background, borderRadius: radius.sm, padding: spacing.md },
  body: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink },
  branch: { fontSize: 15, color: colors.ink },
  chevron: { color: colors.muted },
  other: { fontSize: 12, fontWeight: '600', color: colors.primaryDark },
  path: { fontSize: 12, color: colors.muted },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm },
  result: { paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, gap: 2 },
  browse: { alignSelf: 'flex-start', marginTop: spacing.sm },
  browser: { marginTop: spacing.sm, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, paddingHorizontal: spacing.md },
  trail: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: spacing.sm },
  trailLink: { fontSize: 13, color: colors.primaryDark, fontWeight: '600' },
});
