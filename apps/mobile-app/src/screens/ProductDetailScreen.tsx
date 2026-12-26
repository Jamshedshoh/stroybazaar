import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { fetchProduct, fetchSupplier } from '@/api/client';
import ProductImage from '@/components/ProductImage';
import SpecList from '@/components/SpecList';
import { Badge, Button, Card, ErrorState, LoadingState, SectionHeader, StarRating, Stepper, VerifiedBadge } from '@/components/ui';
import { useNode } from '@/hooks/useCatalog';
import { useStore } from '@/store/useStore';
import type { RootProps } from '@/navigation/types';
import { colors, radius, spacing } from '@/theme';
import { cityLabel, dealPercent, formatDay, formatMoney, getDealUnitPrice, getUnitPrice, getWholesaleTier, localize } from '@/utils/format';

export default function ProductDetailScreen({ navigation, route }: RootProps<'ProductDetail'>) {
  const { t } = useTranslation();
  const { productId } = route.params;
  const [quantity, setQuantity] = useState(1);
  const addItem = useStore((state) => state.addItem);
  const city = useStore((state) => state.city);

  const { data: product, isLoading, error, refetch } = useQuery({
    queryKey: ['product', productId],
    queryFn: () => fetchProduct(productId),
  });
  const { data: supplier } = useQuery({
    queryKey: ['supplier', product?.supplierId],
    queryFn: () => fetchSupplier(product!.supplierId),
    enabled: Boolean(product),
  });
  // The subgroup's card, for its icon (its own or the nearest above it).
  const { data: subgroup } = useNode(product?.subgroupId);

  useEffect(() => {
    if (product) navigation.setOptions({ title: localize(product.name) });
  }, [product, navigation]);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (isLoading || !product) return <LoadingState />;

  // Buying is only offered when the supplier delivers to the buyer's city (the API refuses otherwise).
  const servesCity = !supplier || supplier.cities.includes(city);
  const caption = product.imageCaption ? localize(product.imageCaption) : '';

  const tier = getWholesaleTier(product, quantity);
  const regularPrice = getUnitPrice(product, quantity);
  const unitPrice = getDealUnitPrice(product, quantity);
  const percent = dealPercent(product);

  const addToCart = () => {
    addItem(product.id, quantity);
    Alert.alert(t('product.added'), localize(product.name));
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ProductImage product={product} icon={subgroup?.node.icon} iconSize={84} style={[styles.hero, caption ? styles.heroWithCaption : null]}>
        {product.wholesaleTiers.length > 0 || percent !== null ? (
          <View style={styles.heroBadge}>
            {percent !== null ? <Badge label={t('product.deal', { percent })} tone="danger" /> : null}
            {product.wholesaleTiers.length > 0 ? <Badge label={t('common.wholesale')} tone="primary" /> : null}
          </View>
        ) : null}
      </ProductImage>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}

      {product.subgroupPath.length > 0 ? (
        <View style={styles.path}>
          {product.subgroupPath.map((node, index) => (
            <React.Fragment key={node.id}>
              {index > 0 ? <Ionicons name="chevron-forward" size={12} color={colors.muted} /> : null}
              <Pressable onPress={() => navigation.navigate('Tabs', { screen: 'Catalog', params: { nodeId: node.id } })} hitSlop={4} accessibilityRole="link">
                <Text style={styles.pathText}>{localize(node.name)}</Text>
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      ) : null}
      <Text style={styles.name}>{localize(product.name)}</Text>
      <Text style={styles.attributes}>{localize(product.attributes)}</Text>

      <Card style={styles.priceCard}>
        <View style={{ flex: 1 }}>
          {unitPrice < regularPrice ? <Text style={styles.oldPrice}>{formatMoney(regularPrice)}</Text> : null}
          <Text style={[styles.price, unitPrice < regularPrice && styles.dealPrice]}>{formatMoney(unitPrice)}</Text>
          <Text style={styles.unit}>/ {localize(product.unit)}</Text>
          {product.deal && product.dealPrice !== null ? (
            <Text style={styles.dealNote}>{t('product.dealUntil', { date: formatDay(product.deal.endsOn) })}</Text>
          ) : null}
          {tier ? (
            <Text style={styles.wholesaleNote}>
              {t('cart.wholesaleApplied')} · {t('product.minQty', { count: tier.minQty, unit: localize(product.unit) })}
            </Text>
          ) : null}
        </View>
        <Badge label={product.stock > 0 ? t('product.inStock') : t('product.outOfStock')} tone={product.stock > 0 ? 'success' : 'neutral'} />
      </Card>

      {product.wholesaleTiers.length > 0 ? (
        <>
          <SectionHeader title={t('product.wholesalePricing')} />
          <Card>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: !tier }}
              style={[styles.tierRow, !tier && styles.selectedTier]} onPress={() => setQuantity(1)}>
              <Text style={styles.tierHead}>{t('product.retailPrice')}</Text>
              <Text style={styles.tierValue}>{formatMoney(getDealUnitPrice(product, 1))}</Text>
            </Pressable>
            {product.wholesaleTiers.map((item) => (
              <Pressable key={item.minQty} accessibilityRole="button"
                disabled={item.minQty > product.stock}
                accessibilityState={{ selected: tier?.minQty === item.minQty, disabled: item.minQty > product.stock }}
                style={[styles.tierRow, tier?.minQty === item.minQty && styles.selectedTier, item.minQty > product.stock && { opacity: 0.6 }]}
                onPress={() => setQuantity(item.minQty)}>
                <Text style={styles.tierHead}>
                  {t('product.minQty', { count: item.minQty, unit: localize(product.unit) })}
                </Text>
                <Text style={[styles.tierValue, styles.tierHighlight]}>{formatMoney(getDealUnitPrice(product, item.minQty))}</Text>
              </Pressable>
            ))}
            <Text style={styles.hint}>{t('product.wholesaleHint')}</Text>
          </Card>
        </>
      ) : null}

      {supplier ? (
        <>
          <SectionHeader title={t('product.supplier')} />
          <Card>
            <View style={styles.supplierRow}>
              <View style={styles.supplierAvatar}>
                <Ionicons name="storefront-outline" size={22} color={colors.primaryDark} />
              </View>
              <View style={styles.supplierInfo}>
                <Text style={styles.supplierName}>{supplier.name}</Text>
                <StarRating value={supplier.rating} count={supplier.reviewCount} />
                {supplier.verified ? <VerifiedBadge compact /> : null}
              </View>
            </View>
            <Text style={styles.deliveryNote}>
              <Ionicons name="car-sport-outline" size={13} color={colors.muted} /> {t('product.deliveryBySupplier')}
            </Text>
          </Card>
        </>
      ) : null}

      <SectionHeader title={t('product.description')} />
      <Card>
        <Text style={styles.detailText}>{localize(product.attributes)}</Text>
        <Text style={styles.stockText}>{t('product.stock', { count: product.stock })}</Text>
      </Card>

      {product.specs.length > 0 ? (
        <>
          <SectionHeader title={t('product.details')} />
          <SpecList specs={product.specs} />
        </>
      ) : null}

      {!servesCity ? (
        <Card style={styles.notice}>
          <Ionicons name="location-outline" size={18} color={colors.danger} />
          <Text style={styles.noticeText}>{t('city.notServed', { city: cityLabel(city) })}</Text>
        </Card>
      ) : (
      product.stock < 1 ? null : (
      <View style={styles.purchaseBar}>
        <View style={styles.qtyWrap}>
          <Text style={styles.qtyLabel}>{t('common.qty')}</Text>
          <Stepper value={quantity} onChange={setQuantity} min={1} max={product.stock} />
        </View>
        <View style={styles.qtyWrap}>
          <Text style={styles.qtyLabel}>{t('common.total')}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.tierValue}>{formatMoney(unitPrice * quantity)}</Text>
        </View>
        <View style={styles.purchaseButtons}>
          <Button label={t('product.addToCart')} onPress={addToCart} variant="outline" icon="cart-outline" small style={{ flex: 1 }} />
          <Button
            label={t('product.buyNow')}
            onPress={() => {
              addToCart();
              navigation.navigate('Cart');
            }}
            small
            style={{ flex: 1 }}
          />
        </View>
      </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 120 },
  hero: { height: 240, borderRadius: radius.lg, marginBottom: spacing.lg },
  heroWithCaption: { marginBottom: spacing.sm },
  path: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginBottom: 6 },
  pathText: { fontSize: 12, color: colors.primaryDark },
  caption: { fontSize: 12, color: colors.muted, textAlign: 'center', marginBottom: spacing.lg },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl },
  noticeText: { flex: 1, fontSize: 14, color: colors.ink },
  heroBadge: { position: 'absolute', top: 12, right: 12, alignItems: 'flex-end', gap: 6 },
  oldPrice: { fontSize: 14, color: colors.muted, textDecorationLine: 'line-through' },
  dealPrice: { color: colors.danger },
  dealNote: { fontSize: 11, color: colors.danger, marginTop: 6, fontWeight: '600' },
  name: { fontSize: 22, fontWeight: '800', color: colors.ink },
  attributes: { fontSize: 14, color: colors.muted, marginTop: 6 },
  priceCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg },
  price: { fontSize: 26, fontWeight: '800', color: colors.ink },
  unit: { fontSize: 12, color: colors.muted },
  wholesaleNote: { fontSize: 11, color: colors.success, marginTop: 6, fontWeight: '600' },
  selectedTier: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  tierRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between',
    padding: 10, borderWidth: 1, borderColor: colors.line, marginBottom: 6, borderRadius: radius.sm },
  tierHead: { flexShrink: 1, fontSize: 13, color: colors.muted },
  tierValue: { fontSize: 14, fontWeight: '700', color: colors.ink },
  tierHighlight: { color: colors.primaryDark },
  hint: { fontSize: 11, color: colors.muted, marginTop: 8, fontStyle: 'italic' },
  supplierRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  supplierAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  supplierInfo: { flex: 1, gap: 3 },
  supplierName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  deliveryNote: { fontSize: 12, color: colors.muted, marginTop: spacing.md },
  detailText: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  stockText: { fontSize: 12, color: colors.muted, marginTop: 8 },
  purchaseBar: {
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.xl,
    ...shadowCard(),
  },
  qtyWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' },
  qtyLabel: { fontSize: 14, color: colors.muted, fontWeight: '600' },
  purchaseButtons: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
});

function shadowCard() {
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  };
}
