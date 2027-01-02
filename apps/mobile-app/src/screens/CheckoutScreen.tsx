import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { deliveryErrorText, priceRange } from '@stroybazaar/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, createOrders, fetchDeliveryWays } from '@/api/client';
import { RadioRow } from '@/components/RadioRow';
import { RequireSession } from '@/components/SignIn';
import { Button, Card, ErrorState, LoadingState, SectionHeader } from '@/components/ui';
import { useCartLines } from '@/hooks/useCart';
import { useCartPricing } from '@/hooks/useCartPricing';
import { useDeliveryWords } from '@/hooks/useDeliveryWords';
import { useScreenTitle } from '@/hooks/useScreenTitle';
import type { RootProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import type { DeliveryWay, PaymentMethod, SupplierWays } from '@/types';
import { cityLabel, formatMoney, localize } from '@/utils/format';

export default function CheckoutScreen(props: RootProps<'Checkout'>) {
  useScreenTitle(props.navigation, 'checkout.title');
  const { t } = useTranslation();
  return (
    <RequireSession reason={t('auth.checkoutReason')}>
      <Checkout {...props} />
    </RequireSession>
  );
}

function Checkout({ navigation }: RootProps<'Checkout'>) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const removeItem = useStore((state) => state.removeItem);
  const [address, setAddress] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>('cod');
  const { city, lines: cartLines, blocked, isLoading, error, refetch } = useCartLines();
  const { pricing, current, error: pricingError, refetch: reprice } = useCartPricing();

  // The server's prices and groups, exactly as the orders will be charged.
  const names = new Map(cartLines.map(({ product }) => [product.id, product.name]));
  const groups = pricing?.suppliers ?? [];
  const lines = groups.flatMap((group) => group.lines);
  const words = useDeliveryWords();
  const supplierIds = groups.map((group) => group.supplierId).sort();
  const ways = useQuery({ queryKey: ['delivery-ways', city, ...supplierIds], queryFn: () => fetchDeliveryWays(supplierIds, city), enabled: supplierIds.length > 0 });
  const [picked, setPicked] = useState<Record<string, DeliveryWay>>({});
  /** The way chosen for a supplier's order: the first they offer until the buyer picks. */
  const offerOf = (supplierId: string) => {
    const offered = ways.data?.find((row) => row.supplierId === supplierId);
    const wish = picked[supplierId];
    return { offered, way: wish && offered?.ways.includes(wish) ? wish : offered?.ways[0] };
  };
  /** Where to pick it up, or what delivery costs. */
  const about = (way: DeliveryWay, { pickup, prices }: SupplierWays) => {
    if (way === 'pickup') return [pickup?.address, pickup?.note].filter(Boolean).join(' · ');
    if (way === 'supplier') return words.t('checkout.way.supplierHint');
    const range = priceRange(prices.map(({ price }) => price));
    const cost = range ? words.t('checkout.way.range', { min: words.money(range.min), max: words.money(range.max) }) : words.t('checkout.way.noRange');
    return `${cost} ${words.t('checkout.way.supplier_pricedHint')}`;
  };
  const chosen = groups.map((group) => offerOf(group.supplierId).way);
  const plusDelivery = chosen.includes('supplier_priced');
  const needsAddress = chosen.some((way) => way && way !== 'pickup');
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  const saved = groups.reduce((sum, group) => sum + group.saved, 0);
  const [placedSome, setPlacedSome] = useState(false);

  const placeOrder = useMutation({
    mutationFn: () =>
      createOrders({
        groups: groups.map((group) => ({
          supplierId: group.supplierId,
          lines: group.lines.map(({ productId, quantity }) => ({ productId, quantity })),
          expectedTotal: group.total,
          way: offerOf(group.supplierId).way!,
        })),
        city,
        paymentMethod: payment,
        deliveryAddress: address.trim(),
        // A placed order leaves the cart at once, so a retry after a later failure can't repeat it.
        onPlaced: (supplierId) => {
          setPlacedSome(true);
          groups.find((group) => group.supplierId === supplierId)?.lines.forEach((line) => removeItem(line.productId));
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      Alert.alert(t('checkout.success'), t('checkout.successText'), [
        { text: t('common.ok'), onPress: () => navigation.navigate('Tabs', { screen: 'Orders' }) },
      ]);
    },
    onError: async (failure) => {
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      if (failure instanceof ApiError && failure.code === 'PRICES_CHANGED') await reprice();
      if (failure instanceof ApiError && failure.code === 'WAY_NOT_OFFERED') await ways.refetch();
    },
  });

  if (error ?? pricingError) return <ErrorState error={error ?? pricingError} onRetry={() => (error ? refetch() : void reprice())} />;
  // Once every order is placed the cart is empty and there is nothing left to price.
  if (isLoading || (cartLines.length > 0 && !pricing)) return <LoadingState />;
  const failure = placeOrder.error;
  const failureText =
    failure instanceof ApiError && failure.code === 'PRICES_CHANGED' ? t('checkout.pricesChanged') : (failure instanceof ApiError && deliveryErrorText(failure.code, words.language)) || failure?.message;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <SectionHeader title={words.t('way.title')} />
      {groups.map(({ supplierId }) => {
        const { offered, way } = offerOf(supplierId);
        return (
          <View key={supplierId} style={styles.ways}>
            {groups.length > 1 ? <Text style={styles.paymentTitle}>{cartLines.find((line) => line.product.supplierId === supplierId)?.supplier?.name}</Text> : null}
            {offered?.ways.map((value) => (
              <RadioRow key={value} selected={value === way} title={words.t(`checkout.way.${value}`)} subtitle={about(value, offered)} onPress={() => setPicked((before) => ({ ...before, [supplierId]: value }))} />
            ))}
            {!way && !ways.isPending ? <Text style={styles.error}>{words.t('checkout.way.unknown')}</Text> : null}
          </View>
        );
      })}

      {needsAddress ? <SectionHeader title={t('checkout.deliveryAddress')} /> : null}
      <Text style={styles.city}>
        {t('city.label')}: {cityLabel(city)}
      </Text>
      {needsAddress ? (
        <TextInput
          value={address}
          onChangeText={setAddress}
          placeholder={t('checkout.addressPlaceholder')}
          placeholderTextColor={colors.muted}
          multiline
          style={styles.addressInput}
        />
      ) : null}

      <SectionHeader title={t('checkout.paymentMethod')} />
      <PressableCard
        selected={payment === 'cod'}
        title={t('checkout.cod')}
        subtitle={(['supplier_priced', 'pickup'] as const).filter((way) => chosen.includes(way)).map((way) => words.t(`checkout.cashNote.${way}`)).join(' ') || t('checkout.codHint')}
        icon="cash-outline"
        onPress={() => setPayment('cod')}
      />
      <PressableCard
        selected={payment === 'bank_transfer'}
        title={t('checkout.bankTransfer')}
        subtitle={t('checkout.bankHint')}
        icon="card-outline"
        onPress={() => setPayment('bank_transfer')}
      />

      <SectionHeader title={t('checkout.orderSummary')} />
      <Card>
        {lines.map((line, index) => (
          <View style={styles.summaryRow} key={`${line.productId}-${index}`}>
            <Text style={styles.summaryName} numberOfLines={1}>
              {localize(names.get(line.productId))} × {line.quantity}
            </Text>
            <Text style={[styles.summaryPrice, line.unitPrice < line.regularUnitPrice && styles.dealPrice]}>
              {formatMoney(Math.round(line.unitPrice * line.quantity * 100) / 100)}
            </Text>
          </View>
        ))}
        {saved > 0 ? (
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryName, styles.dealPrice]}>{t('cart.youSave', { amount: formatMoney(saved) })}</Text>
          </View>
        ) : null}
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>{plusDelivery ? words.t('checkout.productsTotal') : t('common.total')}</Text>
          <View>
            <Text style={styles.totalValue}>{formatMoney(total)}</Text>
            {plusDelivery ? <Text style={styles.plusDelivery}>{words.t('checkout.plusDelivery')}</Text> : null}
          </View>
        </View>
      </Card>

      <Button
        label={t('checkout.placeOrder')}
        icon="checkmark-circle-outline"
        disabled={placeOrder.isPending || !current || lines.length === 0 || blocked || chosen.includes(undefined)}
        onPress={() => {
          if (needsAddress && !address.trim()) {
            Alert.alert(t('checkout.addressRequired'));
            return;
          }
          placeOrder.mutate();
        }}
        style={styles.placeButton}
      />
      {failureText ? <Text style={styles.error}>{failureText}</Text> : null}
      {failure && placedSome ? <Text style={styles.error}>{t('checkout.partlyPlaced')}</Text> : null}
    </ScrollView>
  );
}

function PressableCard({
  selected,
  title,
  subtitle,
  icon,
  onPress,
}: {
  selected: boolean;
  title: string;
  subtitle: string;
  icon: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.paymentCard,
        selected && { borderColor: colors.primary, backgroundColor: colors.primaryLight },
      ]}
    >
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={22}
        color={selected ? colors.primary : colors.line}
      />
      <Ionicons name={icon as never} size={22} color={colors.ink} />
      <View style={styles.paymentInfo}>
        <Text style={styles.paymentTitle}>{title}</Text>
        <Text style={styles.paymentSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  addressInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: 84,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  paymentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  paymentInfo: { flex: 1 },
  paymentTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  paymentSubtitle: { fontSize: 11, color: colors.muted, marginTop: 3 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, gap: 12 },
  summaryName: { fontSize: 13, color: colors.ink, flexShrink: 1 },
  summaryPrice: { fontSize: 13, fontWeight: '700', color: colors.ink },
  dealPrice: { color: colors.danger },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  totalLabel: { fontSize: 15, fontWeight: '700', color: colors.ink },
  totalValue: { fontSize: 20, fontWeight: '800', color: colors.primaryDark },
  plusDelivery: { fontSize: 13, color: colors.muted, textAlign: 'right' },
  ways: { marginBottom: spacing.sm },
  placeButton: { marginTop: spacing.xl },
  city: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm, textAlign: 'center' },
});
