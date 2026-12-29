import type { SupplierApi } from '@stroybazaar/api-client';
import { useNavigation } from '@react-navigation/native';
import React, { useLayoutEffect, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FilterChips } from '@/components/Status';
import { AssistantButton } from '@/components/assistant/AssistantButton';
import { Badge, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useProducts, useSubgroup } from '@/hooks/useProducts';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { colors, radius, shadow, spacing } from '@/theme';

type Visibility = 'true' | 'false';

/** Your listings, filtered visible / hidden like the website; "+" adds one. */
export default function ProductsScreen() {
  const { t, text, money, number } = useT();
  const navigation = useNavigation<Nav>();
  const [visibility, setVisibility] = useState<Visibility | undefined>();
  const products = useProducts(visibility === undefined ? undefined : visibility === 'true');
  const refresh = useRefresh(products.refetch);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.header}>
          <AssistantButton page={{ screen: 'products' }} />
          <Pressable onPress={() => navigation.navigate('ProductForm', {})} accessibilityRole="button" accessibilityLabel={t('products.new')} style={styles.add}>
            <Ionicons name="add-circle" size={28} color={colors.primary} />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, t]);

  return (
    <View style={styles.root}>
      <FilterChips<Visibility>
        value={visibility}
        onChange={setVisibility}
        options={[
          { value: 'true', label: t('products.visible') },
          { value: 'false', label: t('products.hidden') },
        ]}
      />
      {products.isPending ? (
        <LoadingState />
      ) : products.isError ? (
        <ErrorState error={products.error} onRetry={refresh.onRefresh} />
      ) : (
        <FlatList
          data={products.data}
          keyExtractor={(product) => product.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl {...refresh} />}
          ListEmptyComponent={
            <EmptyState
              icon="cube-outline"
              title={t('products.empty')}
              actionLabel={t('products.new')}
              onAction={() => navigation.navigate('ProductForm', {})}
            />
          }
          renderItem={({ item }) => <ProductRow product={item} onPress={() => navigation.navigate('ProductForm', { productId: item.id })} />}
        />
      )}
    </View>
  );

  function ProductRow({ product, onPress }: { product: SupplierApi['Product']; onPress: () => void }) {
    const url = product.media?.url ?? product.image;
    // One request per subgroup, shared by every row in it.
    const subgroup = useSubgroup(product.subgroupId);
    const kind = product.subgroupId ? (subgroup.data ? text(subgroup.data.name) : '') : t('products.noSubgroup');
    return (
      <Pressable style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${t('products.edit')}: ${text(product.name)}`}>
        {url ? (
          <Image source={{ uri: url }} style={styles.thumb} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.thumb, styles.noImage]}>
            <Ionicons name="cube-outline" size={24} color={colors.primaryDark} />
          </View>
        )}
        <View style={styles.body}>
          <Text style={styles.name} numberOfLines={2}>
            {text(product.name)}
          </Text>
          <Text style={styles.meta}>
            {kind ? `${kind} · ` : ''}
            {money(product.price)} / {text(product.unit)}
          </Text>
          <View style={styles.badges}>
            <Text style={styles.stock}>
              {t('field.stock')}: {number(product.stock)}
            </Text>
            {!product.active ? <Badge label={t(product.incomplete ? 'products.draft' : 'products.hidden')} tone="neutral" /> : null}
            {product.active && product.incomplete ? <Badge label={t('products.incomplete')} tone="primary" /> : null}
            {product.catalogNotice ? <Badge label={t('products.hasNotice')} tone="info" /> : null}
            {product.active && product.stock === 0 ? <Badge label={t('products.outOfStock')} tone="primary" /> : null}
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center' },
  add: { paddingHorizontal: spacing.lg },
  list: { padding: spacing.lg, paddingTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm, ...shadow.card },
  thumb: { width: 64, height: 64, borderRadius: radius.sm, backgroundColor: colors.line },
  noImage: { backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 3 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted },
  badges: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  stock: { fontSize: 12, color: colors.muted },
});
