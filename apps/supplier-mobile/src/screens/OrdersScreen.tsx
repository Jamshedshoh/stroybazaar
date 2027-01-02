import type { SupplierApi } from '@stroybazaar/api-client';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { OrderCard } from '@/components/OrderCard';
import { FilterChips } from '@/components/Status';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useOrders } from '@/hooks/useOrders';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import type { Nav, TabParamList } from '@/navigation/types';
import { colors, spacing } from '@/theme';

const STATUSES: SupplierApi['OrderStatus'][] = ['placed', 'confirmed', 'out_for_delivery', 'delivered', 'confirmed_receipt', 'cancelled'];

/** Orders placed with you, filtered by status like the website. */
export default function OrdersScreen() {
  const { t } = useT();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<TabParamList, 'Orders'>>();
  const [status, setStatus] = useState(route.params?.status);
  useEffect(() => setStatus(route.params?.status), [route.params?.status]);
  const orders = useOrders(status);
  const refresh = useRefresh(orders.refetch);

  return (
    <View style={styles.root}>
      <FilterChips value={status} onChange={setStatus} options={STATUSES.map((value) => ({ value, label: t(`orderStatus.${value}`) }))} />
      {orders.isPending ? (
        <LoadingState />
      ) : orders.isError ? (
        <ErrorState error={orders.error} onRetry={refresh.onRefresh} />
      ) : (
        <FlatList
          data={orders.data}
          keyExtractor={(order) => order.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl {...refresh} />}
          ListEmptyComponent={<EmptyState icon="receipt-outline" title={t('common.empty')} />}
          renderItem={({ item }) => <OrderCard order={item} onPress={() => navigation.navigate('OrderDetail', { orderId: item.id })} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg, paddingTop: spacing.sm },
});
