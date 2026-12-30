import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { byLetter, letterOf, readCatalogQuery, readLetter, type CatalogQuery } from '@stroybazaar/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, fetchProducts } from '@/api/client';
import CityPicker from '@/components/CityPicker';
import FiltersSheet from '@/components/FiltersSheet';
import LetterRow from '@/components/LetterRow';
import ProductCard from '@/components/ProductCard';
import CategoryCard from '@/components/CategoryCard';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { iconMap, iconOf, useFacets, useNode, useRootNodes } from '@/hooks/useCatalog';
import type { Language } from '@/types';
import type { TabProps } from '@/navigation/types';
import { colors, radius, spacing } from '@/theme';
import { cityLabel, localize } from '@/utils/format';
import { selectCartCount, useStore } from '@/store/useStore';

type Sort = 'default' | 'asc' | 'desc';

/**
 * The catalog, one level at a time: the path back up, the levels under this one, its filters and
 * its products. The level and its spec filters are route params, as the website's links carry them;
 * parts a link gets wrong are left out.
 */
export default function CatalogScreen({ navigation, route }: TabProps<'Catalog'>) {
  const { t } = useTranslation();
  const count = useStore(selectCartCount);
  const nodeId = route.params?.nodeId;
  const filters = readCatalogQuery({ filters: route.params?.filters }).filters;
  const open = (next: { nodeId?: string; filters?: string }) => navigation.setParams({ nodeId: next.nodeId, filters: next.filters });

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('catalog.title')}</Text>
        <View style={styles.headerActions}>
          <CityPicker />
          <Pressable onPress={() => navigation.navigate('Cart')} hitSlop={8} style={styles.cartButton}>
            <Ionicons name="cart-outline" size={24} color={colors.ink} />
            {count > 0 ? (
              <View style={styles.cartBadge}>
                <Text style={styles.cartBadgeText}>{count}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>
      </View>
      {/* A new level starts with no price range, search, letter or sort. */}
      <CatalogLevel
        key={nodeId ?? 'root'}
        nodeId={nodeId}
        filters={filters}
        open={open}
        onProduct={(productId) => navigation.navigate('ProductDetail', { productId })}
      />
    </View>
  );
}

function CatalogLevel({
  nodeId,
  filters,
  open,
  onProduct,
}: {
  nodeId: string | undefined;
  filters: string | undefined;
  open: (next: { nodeId?: string; filters?: string }) => void;
  onProduct: (productId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language as Language;
  const { width } = useWindowDimensions();
  const cardWidth = (width - spacing.lg * 2 - spacing.md) / 2;
  const city = useStore((state) => state.city);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string>();
  // A letter picked before the language was changed may not be in the new row.
  const letter = readLetter(picked, locale);
  const [sort, setSort] = useState<Sort>('default');
  const [price, setPrice] = useState<Pick<CatalogQuery, 'priceMin' | 'priceMax'>>({});
  const [sheet, setSheet] = useState(false);
  // The path ends at this level: keep that end in view when it is wider than the screen.
  const pathRow = useRef<ScrollView>(null);

  const categories = useRootNodes();
  const node = useNode(nodeId);
  const facets = useFacets(nodeId, filters, price);
  const page = node.data;

  // A shortcut answers with the node it points at: show that node's own path and filters.
  useEffect(() => {
    if (page && nodeId && page.node.id !== nodeId) open({ nodeId: page.node.id, filters });
  }, [page, nodeId, filters, open]);

  const { data: products, isLoading, error, refetch } = useQuery({
    queryKey: ['products', { city, nodeId, filters, ...price }],
    queryFn: () => fetchProducts({ city, nodeId, filters, ...price }),
  });

  const children = nodeId ? page?.children ?? [] : categories.data ?? [];
  const icons = useMemo(() => iconMap(categories.data ?? [], page ? [page.node] : [], page?.children ?? []), [categories.data, page]);

  const searched = useMemo(() => {
    let list = products ?? [];
    const query = search.trim().toLowerCase();
    if (query) {
      list = list.filter((p) =>
        Object.values(p.name).concat(Object.values(p.attributes)).join(' ').toLowerCase().includes(query),
      );
    }
    return list;
  }, [products, search]);
  const starts = useMemo(() => new Set(searched.map((p) => letterOf(localize(p.name), locale))), [searched, locale]);

  const filtered = useMemo(() => {
    const list = byLetter(searched, (p) => localize(p.name), letter, locale);
    if (sort === 'asc') return [...list].sort((a, b) => a.price - b.price);
    if (sort === 'desc') return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [searched, letter, locale, sort]);

  const chosen = (filters ? filters.split(';').length : 0) + (price.priceMin !== undefined || price.priceMax !== undefined ? 1 : 0);
  const canFilter = Boolean(nodeId) && (chosen > 0 || Boolean(facets.data && (facets.data.facets.length || facets.data.more.length || facets.data.price)));
  const sortLabel = sort === 'asc' ? t('catalog.priceLow') : sort === 'desc' ? t('catalog.priceHigh') : t('catalog.sortLabel');
  const missing = node.error instanceof ApiError && node.error.status === 404;

  return (
    <>
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={page ? t('catalog.searchIn', { name: localize(page.node.name) }) : t('catalog.searchPlaceholder')}
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        {canFilter ? (
          <Pressable style={[styles.squareButton, chosen > 0 && styles.squareButtonOn]} onPress={() => setSheet(true)} accessibilityRole="button" accessibilityLabel={t('catalog.filters')}>
            <Ionicons name="options-outline" size={18} color={chosen > 0 ? colors.white : colors.primaryDark} />
            {chosen > 0 ? <Text style={styles.filterCount}>{chosen}</Text> : null}
          </Pressable>
        ) : null}
        <Pressable
          style={styles.squareButton}
          onPress={() => setSort((s) => (s === 'default' ? 'asc' : s === 'asc' ? 'desc' : 'default'))}
          accessibilityRole="button"
          accessibilityLabel={sortLabel}
        >
          <Ionicons name="swap-vertical" size={18} color={colors.primaryDark} />
        </Pressable>
      </View>

      <LetterRow locale={locale} letter={letter} starts={starts} onPick={setPicked} />

      {nodeId ? (
        <ScrollView
          ref={pathRow}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.path}
          contentContainerStyle={styles.pathContent}
          onContentSizeChange={(contentWidth) => pathRow.current?.scrollTo({ x: contentWidth, animated: false })}
        >
          <Pressable onPress={() => open({})} style={styles.pathChip} accessibilityRole="button">
            <Text style={styles.pathText}>{t('catalog.allCategories')}</Text>
          </Pressable>
          {(page?.path ?? []).map((step, index, path) => {
            const current = index === path.length - 1;
            return (
              <React.Fragment key={step.id}>
                <Ionicons name="chevron-forward" size={14} color={colors.muted} />
                <Pressable
                  onPress={() => (current ? undefined : open({ nodeId: step.id }))}
                  style={[styles.pathChip, current && styles.pathChipCurrent]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: current }}
                >
                  <Text style={[styles.pathText, current && styles.pathTextCurrent]}>{localize(step.name)}</Text>
                </Pressable>
              </React.Fragment>
            );
          })}
        </ScrollView>
      ) : null}

      {children.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipsContent}>
          {children.map((child) => (
            <CategoryCard
              key={child.id}
              label={localize(child.name)}
              icon={child.icon}
              count={child.count}
              onPress={() => open({ nodeId: child.linkToId ?? child.id })}
            />
          ))}
        </ScrollView>
      ) : null}

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        <Text style={styles.resultCount}>{t('catalog.found', { count: filtered.length })}</Text>
        {sort !== 'default' ? <Text style={styles.sortLabel}>{sortLabel}</Text> : null}
        {missing ? (
          <EmptyState icon="file-tray-outline" title={t('catalog.notFound')} actionLabel={t('catalog.allCategories')} onAction={() => open({})} />
        ) : isLoading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : products?.length === 0 && chosen > 0 ? (
          <EmptyState
            icon="options-outline"
            title={t('catalog.emptyFiltered')}
            actionLabel={t('catalog.clear')}
            onAction={() => {
              setPrice({});
              open({ nodeId });
            }}
          />
        ) : products?.length === 0 ? (
          <EmptyState icon="location-outline" title={t('city.noSuppliers', { city: cityLabel(city) })} />
        ) : filtered.length === 0 ? (
          <EmptyState icon="search-outline" title={t('catalog.empty')} />
        ) : (
          <View style={styles.grid}>
            {filtered.map((product) => (
              <ProductCard key={product.id} product={product} width={cardWidth} icon={iconOf(product, icons) ?? undefined} onPress={() => onProduct(product.id)} />
            ))}
          </View>
        )}
      </ScrollView>

      <FiltersSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        facets={facets.data}
        query={{ filters, ...price }}
        onApply={(next) => {
          setSheet(false);
          setPrice({ priceMin: next.priceMin, priceMax: next.priceMax });
          open({ nodeId, filters: next.filters });
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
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
  headerTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cartButton: { position: 'relative', padding: 4 },
  cartBadge: {
    position: 'absolute',
    top: -2,
    right: -4,
    backgroundColor: colors.primary,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadgeText: { color: colors.white, fontSize: 10, fontWeight: '800' },
  searchRow: { flexDirection: 'row', gap: 8, padding: spacing.lg, paddingBottom: spacing.sm },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: { flex: 1, color: colors.ink, fontSize: 14 },
  squareButton: {
    flexDirection: 'row',
    gap: 2,
    minWidth: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareButtonOn: { backgroundColor: colors.primary, borderColor: colors.primary, paddingHorizontal: 8 },
  filterCount: { color: colors.white, fontSize: 12, fontWeight: '800' },
  path: { flexGrow: 0, flexShrink: 0 },
  pathContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, alignItems: 'center', gap: 4 },
  pathChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  pathChipCurrent: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pathText: { fontSize: 12, color: colors.ink },
  pathTextCurrent: { fontWeight: '700', color: colors.primaryDark },
  // A horizontal ScrollView grows to fill free space by default, stretching the chips
  // when few products are listed; keep the row as tall as its chips.
  chips: { flexGrow: 0, flexShrink: 0 },
  chipsContent: { paddingHorizontal: spacing.lg, paddingTop: 2, paddingBottom: spacing.md },
  list: { flex: 1 },
  listContent: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  resultCount: { fontSize: 12, color: colors.muted, marginBottom: spacing.sm },
  sortLabel: { fontSize: 12, color: colors.primaryDark, fontWeight: '600', marginBottom: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
