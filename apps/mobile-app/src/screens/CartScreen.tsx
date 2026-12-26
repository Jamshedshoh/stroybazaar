import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import ProductImage from '@/components/ProductImage';
import { Button, Card, EmptyState, ErrorState, LoadingState, Stepper } from '@/components/ui';
import { useCartLines } from '@/hooks/useCart';
import { useCartPricing } from '@/hooks/useCartPricing';
import { useScreenTitle } from '@/hooks/useScreenTitle';
import type { RootProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import { cityLabel, formatMoney, getUnitPrice, localize } from '@/utils/format';

export default function CartScreen({ navigation }: RootProps<'Cart'>) {
  useScreenTitle(navigation, 'cart.title');
  const { t } = useTranslation();
  const setQuantity = useStore((state) => state.setQuantity);
  const removeItem = useStore((state) => state.removeItem);
  const { city, lines, blocked, isLoading, error, refetch } = useCartLines();
  const { pricing, current, line: pricedLine } = useCartPricing();

  // The server's prices, as checkout will charge them; the client's estimate only until they arrive.
  const unitPriceOf = (product: (typeof lines)[number]['product'], quantity: number) =>
    pricedLine(product.id)?.unitPrice ?? getUnitPrice(product, quantity);
  const availableSuppliers = new Set(lines.filter((line) => line.available).map((line) => line.product.supplierId));
  const groups = pricing?.suppliers.filter((group) => availableSuppliers.has(group.supplierId));
  const subtotal = groups
    ? groups.reduce((sum, group) => sum + group.total, 0)
    : lines.filter((line) => line.available).reduce((sum, line) => sum + unitPriceOf(line.product, line.quantity) * line.quantity, 0);
  const saved = groups?.reduce((sum, group) => sum + group.saved, 0) ?? 0;

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading) return <LoadingState />;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {lines.length === 0 ? (
          <EmptyState
            icon="cart-outline"
            title={t('cart.empty')}
            subtitle={t('cart.emptySubtitle')}
            actionLabel={t('cart.continueShopping')}
            onAction={() => navigation.goBack()}
          />
        ) : (
          <>
            {lines.map(({ product, quantity, supplier, available }) => {
              const priced = pricedLine(product.id);
              const unitPrice = unitPriceOf(product, quantity);
              const dealt = Boolean(priced && priced.unitPrice < priced.regularUnitPrice);
              return (
                <Card key={product.id} style={[styles.itemCard, !available && styles.unavailable]}>
                  <View style={styles.itemHeader}>
                    <ProductImage product={product} iconSize={22} style={styles.itemIcon} />
                    <View style={styles.itemInfo}>
                      <Text style={styles.itemName} numberOfLines={2}>
                        {localize(product.name)}
                      </Text>
                      <Text style={styles.itemUnit}>
                        {supplier ? `${supplier.name} · ` : ''}/ {localize(product.unit)}
                      </Text>
                      {!available ? (
                        <Text style={styles.blocked}>{t('city.cartBlocked', { city: cityLabel(city) })}</Text>
                      ) : null}
                    </View>
                    <Ionicons name="trash-outline" size={20} color={colors.danger} onPress={() => removeItem(product.id)} />
                  </View>
                  <View style={styles.itemFooter}>
                    <Stepper value={quantity} onChange={(q) => setQuantity(product.id, q)} />
                    <View style={styles.itemPrice}>
                      {unitPrice < product.price ? (
                        <Text style={styles.oldPrice}>{formatMoney(Math.round(product.price * quantity * 100) / 100)}</Text>
                      ) : null}
                      <Text style={[styles.price, dealt && styles.dealPrice]}>{formatMoney(Math.round(unitPrice * quantity * 100) / 100)}</Text>
                      {dealt ? (
                        <Text style={styles.deal}>{t('cart.dealApplied')}</Text>
                      ) : unitPrice < product.price ? (
                        <Text style={styles.wholesale}>{t('cart.wholesaleApplied')}</Text>
                      ) : null}
                    </View>
                  </View>
                </Card>
              );
            })}
          </>
        )}
      </ScrollView>

      {lines.length > 0 ? (
        <View style={styles.bottomBar}>
          <View>
            <Text style={styles.subtotalLabel}>{t('cart.subtotal')}</Text>
            <Text style={styles.subtotalValue}>{formatMoney(subtotal)}</Text>
            {saved > 0 ? <Text style={styles.saved}>{t('cart.youSave', { amount: formatMoney(saved) })}</Text> : null}
            {!current ? <Text style={styles.pricing}>{t('cart.pricing')}</Text> : null}
          </View>
          <Button
            label={t('cart.checkout')}
            disabled={blocked}
            onPress={() => navigation.navigate('Checkout')}
            icon="arrow-forward-outline"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  itemCard: { marginBottom: spacing.md },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  itemIcon: { width: 52, height: 52, borderRadius: radius.sm },
  unavailable: { borderWidth: 1, borderColor: colors.danger },
  blocked: { fontSize: 12, color: colors.danger, marginTop: 4 },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  itemUnit: { fontSize: 12, color: colors.muted, marginTop: 2 },
  itemFooter: {
    flexWrap: 'wrap', gap: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: spacing.md,
  },
  itemPrice: { alignItems: 'flex-end' },
  oldPrice: { fontSize: 11, color: colors.muted, textDecorationLine: 'line-through' },
  price: { fontSize: 16, fontWeight: '800', color: colors.primaryDark },
  wholesale: { fontSize: 10, color: colors.success, fontWeight: '700' },
  dealPrice: { color: colors.danger },
  deal: { fontSize: 10, color: colors.danger, fontWeight: '700' },
  saved: { fontSize: 12, color: colors.danger, fontWeight: '700', marginTop: 2 },
  pricing: { fontSize: 11, color: colors.muted, marginTop: 2 },
  bottomBar: {
    flexWrap: 'wrap', gap: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  subtotalLabel: { fontSize: 12, color: colors.muted },
  subtotalValue: { fontSize: 22, fontWeight: '800', color: colors.ink },
});
