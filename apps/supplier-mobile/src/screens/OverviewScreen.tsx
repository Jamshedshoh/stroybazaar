import type { SupplierApi } from '@stroybazaar/api-client';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { supplier } from '@/api/client';
import { OrderCard } from '@/components/OrderCard';
import { Notice, Section, StatCard } from '@/components/Stats';
import { Button, ErrorState, LoadingState } from '@/components/ui';
import { useMe } from '@/hooks/useMe';
import { useOrders } from '@/hooks/useOrders';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { colors, spacing } from '@/theme';

const PREVIEW = 5;

/** The website's overview: banner, numbers, orders to handle, new quote requests. */
export default function OverviewScreen() {
  const { t, text, money, number, date } = useT();
  const navigation = useNavigation<Nav>();
  const me = useMe();
  const stats = useQuery({ queryKey: ['dashboard'], queryFn: () => supplier.get<SupplierApi['Dashboard']>('/dashboard') });
  const rfqs = useQuery({ queryKey: ['rfqs', 'open'], queryFn: () => supplier.get<SupplierApi['RFQ'][]>('/rfqs?filter=open') });
  const orders = useOrders();
  const refresh = useRefresh(me.refetch, stats.refetch, rfqs.refetch, orders.refetch);

  if (stats.isPending || me.isPending) return <LoadingState />;
  if (stats.isError || me.isError) return <ErrorState error={stats.error ?? me.error} onRetry={refresh.onRefresh} />;
  const current = me.data.supplier;
  const s = stats.data;
  const toHandle = (orders.data ?? []).filter((order) => order.nextStatus !== null);
  const tab = (screen: 'Orders' | 'Rfqs' | 'Products', params?: object) => navigation.navigate('Tabs', { screen, params } as never);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} refreshControl={<RefreshControl {...refresh} />}>
      <View style={styles.head}>
        <Text style={styles.kicker}>StroyBazaar</Text>
        <Text style={styles.name}>{current?.name}</Text>
        <Button label={t('products.new')} icon="add" small onPress={() => navigation.navigate('ProductForm', {})} />
      </View>
      {current?.status === 'pending' ? <Notice text={t('dashboard.pendingBanner')} /> : null}
      {current?.status === 'suspended' ? <Notice tone="danger" text={t('dashboard.suspendedBanner')} /> : null}

      <View style={styles.grid}>
        <StatCard
          featured
          label={`${t('dashboard.sales')} · ${t('dashboard.revenue30')}`}
          value={money(s.revenue.last30Days)}
          hint={t('dashboard.revenueAll', { total: money(s.revenue.allTime) })}
        />
        <StatCard
          label={t('dashboard.ordersToHandle')}
          value={number(s.orders.toHandle)}
          hint={t('dashboard.awaitingReceipt', { count: number(s.orders.awaitingReceipt) })}
          onPress={() => tab('Orders')}
        />
        <StatCard
          label={t('dashboard.toQuote')}
          value={number(s.rfqs.awaitingQuote)}
          hint={t('dashboard.quoted', { count: number(s.rfqs.quoted) })}
          onPress={() => tab('Rfqs', { filter: 'open' })}
        />
        <StatCard
          label={t('dashboard.products')}
          value={number(s.products.active)}
          hint={t('dashboard.productsHint', { hidden: number(s.products.hidden), outOfStock: number(s.products.outOfStock) })}
          onPress={() => tab('Products')}
        />
        <StatCard label={t('dashboard.completed')} value={number(s.orders.completed)} />
        <StatCard label={t('dashboard.won')} value={number(s.rfqs.won)} onPress={() => tab('Rfqs', { filter: 'won' })} />
        <StatCard
          label={t('dashboard.rating')}
          value={current && current.reviewCount > 0 ? `${current.rating.toFixed(1)} ★` : '—'}
          hint={current && current.reviewCount > 0 ? t('dashboard.reviews', { count: current.reviewCount }) : t('dashboard.noReviews')}
        />
      </View>

      <Section title={t('dashboard.newOrders')} more={t('common.viewAll')} onMore={() => tab('Orders')}>
        {toHandle.length === 0 ? (
          <Text style={styles.empty}>{t('common.empty')}</Text>
        ) : (
          toHandle.slice(0, PREVIEW).map((order) => (
            <OrderCard key={order.id} order={order} compact onPress={() => navigation.navigate('OrderDetail', { orderId: order.id })} />
          ))
        )}
      </Section>

      <Section title={t('dashboard.newRfqs')} more={t('common.viewAll')} onMore={() => tab('Rfqs', { filter: 'open' })}>
        {(rfqs.data ?? []).length === 0 ? (
          <Text style={styles.empty}>{t('common.empty')}</Text>
        ) : (
          (rfqs.data ?? []).slice(0, PREVIEW).map((rfq) => (
            <Pressable key={rfq.id} style={styles.rfq} onPress={() => navigation.navigate('RfqDetail', { rfqId: rfq.id })} accessibilityRole="button">
              <Text style={styles.rfqItems} numberOfLines={1}>
                {rfq.items.map((item) => text(item.productName)).join(', ')}
              </Text>
              <Text style={styles.rfqDate}>
                {t('field.neededBy')}: {date(rfq.neededBy)}
              </Text>
            </Pressable>
          ))
        )}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg },
  head: { backgroundColor: colors.ink, borderRadius: 18, padding: 20, alignItems: 'flex-start', gap: spacing.sm },
  kicker: { fontSize: 13, fontWeight: '700', color: colors.primary },
  name: { fontSize: 24, fontWeight: '800', lineHeight: 29, color: colors.white, marginBottom: 8, letterSpacing: -0.6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  empty: { padding: spacing.md, fontSize: 13, color: colors.muted },
  rfq: { paddingHorizontal: spacing.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 2 },
  rfqItems: { fontSize: 14, fontWeight: '700', color: colors.ink },
  rfqDate: { fontSize: 12, color: colors.muted },
});
