import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import CategoryCard from '@/components/CategoryCard';
import CityPicker from '@/components/CityPicker';
import ProductCard from '@/components/ProductCard';
import SupplierCard from '@/components/SupplierCard';
import { EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/ui';
import { fetchProducts, fetchSuppliers } from '@/api/client';
import { useHomeNodes, useRootNodes } from '@/hooks/useCatalog';
import type { TabProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import { colors, radius, shadow, spacing } from '@/theme';
import { cityLabel, localize } from '@/utils/format';

export default function HomeScreen({ navigation }: TabProps<'Home'>) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const cardWidth = (width - spacing.lg * 2 - spacing.md) / 2;
  const city = useStore((state) => state.city);
  const home = useHomeNodes();
  const categories = useRootNodes();
  // Until moderators choose home cards, the categories stand in (as on the website).
  const cards = home.data?.length ? home.data : categories.data ?? [];
  const { data: products, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['products', { city }],
    queryFn: () => fetchProducts({ city }),
  });
  const { data: suppliers } = useQuery({ queryKey: ['suppliers', { city }], queryFn: () => fetchSuppliers(city) });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <Image source={require('../../assets/brand.png')} style={styles.logo} />
        <View style={styles.brand}>
          <Text style={styles.appName}>{t('appName')}</Text>
          <Text style={styles.tagline}>{t('tagline')}</Text>
        </View>
        <CityPicker />
      </View>

      <View style={styles.hero}>
        <Text style={styles.greeting}>{t('home.greeting')}</Text>
        <Text style={styles.subtitle}>{t('home.subtitle')}</Text>
        <Image source={require('../../assets/materials.jpg')} style={styles.banner} resizeMode="cover" />
      </View>

      <View style={styles.flows}>
        <Pressable
          accessibilityRole="button"
          style={[styles.flowCard, styles.retailFlow]}
          onPress={() => navigation.navigate('Catalog')}
        >
          <Ionicons name="cart-outline" size={22} color={colors.ink} />
          <Text style={styles.flowTitle}>{t('home.retailTitle')}</Text>
          <Text style={styles.flowText}>{t('home.retailText')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={[styles.flowCard, styles.wholesaleFlow]}
          onPress={() => navigation.navigate('CreateRFQ')}
        >
          <Ionicons name="clipboard-outline" size={22} color={colors.ink} />
          <Text style={styles.flowTitle}>{t('home.wholesaleTitle')}</Text>
          <Text style={styles.flowText}>{t('home.wholesaleText')}</Text>
        </Pressable>
      </View>

      {cards.length > 0 ? (
        <>
          <SectionHeader
            title={t('home.shopByCategory')}
            actionLabel={t('home.viewAll')}
            onAction={() => navigation.navigate('Catalog')}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categories}>
            {cards.map((node) => (
              <CategoryCard
                key={node.id} id={node.id}
                label={localize(node.name)}
                icon={node.icon}
                count={node.count}
                onPress={() => navigation.navigate('Catalog', { nodeId: node.linkToId ?? node.id })}
              />
            ))}
          </ScrollView>
        </>
      ) : null}

      <SectionHeader
        title={t('home.featuredProducts')}
        actionLabel={t('home.viewAll')}
        onAction={() => navigation.navigate('Catalog')}
      />
      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : products?.length === 0 ? (
        <EmptyState icon="location-outline" title={t('city.noSuppliers', { city: cityLabel(city) })} />
      ) : (
        <View style={styles.productGrid}>
          {products?.slice(0, 4).map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              width={cardWidth}
              onPress={() => navigation.navigate('ProductDetail', { productId: product.id })}
            />
          ))}
        </View>
      )}

      <SectionHeader
        title={t('home.trustedSuppliers')}
        actionLabel={t('home.browseSuppliers')}
        onAction={() => navigation.navigate('Suppliers')}
      />
      {suppliers?.slice(0, 3).map((supplier) => (
        <SupplierCard
          key={supplier.id}
          supplier={supplier}
          onPress={() => navigation.navigate('SupplierDetail', { supplierId: supplier.id })}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: spacing.lg },
  logo: { width: 38, height: 38 },
  hero: { backgroundColor: colors.ink, borderRadius: radius.lg, overflow: 'hidden', paddingTop: spacing.lg },
  banner: { width: '100%', height: 122, marginTop: 14 },
  brand: { flex: 1 },
  appName: { fontSize: 19, fontWeight: '800', color: colors.ink },
  tagline: { fontSize: 11, color: colors.muted },
  greeting: { paddingHorizontal: spacing.lg, fontSize: 23, letterSpacing: -0.6, fontWeight: '800', color: colors.primary },
  subtitle: { paddingHorizontal: spacing.lg, fontSize: 13, color: colors.white, marginTop: 6, lineHeight: 20 },
  flows: { flexDirection: 'row', gap: spacing.md, marginVertical: spacing.md },
  flowCard: { flex: 1, borderRadius: radius.lg, padding: spacing.md, minHeight: 128, ...shadow.card },
  retailFlow: { backgroundColor: colors.primary },
  wholesaleFlow: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  flowTitle: { color: colors.ink, fontWeight: '800', fontSize: 15, marginTop: 10 },
  flowText: { color: colors.ink, fontSize: 12, marginTop: 4, lineHeight: 16 },
  categories: { marginHorizontal: -spacing.lg, paddingHorizontal: spacing.lg },
  productGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
