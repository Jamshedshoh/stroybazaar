import Ionicons from '@expo/vector-icons/Ionicons';
import { cityName } from '@stroybazaar/shared';
import { useNavigation } from '@react-navigation/native';
import React, { useLayoutEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stale, StatusBadge } from '@/components/Bits';
import { ProveCard } from '@/components/ProveCard';
import { SharingBar } from '@/components/SharingBar';
import { Badge, Card, ErrorState, LoadingState } from '@/components/ui';
import { useMe, useOrders, useTracking } from '@/hooks/useOrders';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation';
import { colors, spacing } from '@/theme';

/** The orders suppliers gave this driver: what to do first, then what is done. */
export default function OrdersScreen() {
  const { t, locale } = useT();
  const navigation = useNavigation<Nav>();
  const me = useMe();
  const orders = useOrders(me.data?.proved === true);
  const tracking = useTracking();
  const [pulled, setPulled] = useState(false);
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable onPress={() => navigation.navigate('Profile')} accessibilityRole="button" accessibilityLabel={t('profile.title')} hitSlop={12}>
          <Ionicons name="person-circle-outline" size={28} color={colors.ink} />
        </Pressable>
      ),
    });
  }, [navigation, t]);
  const refresh = () => {
    setPulled(true);
    void Promise.all([me.refetch(), orders.refetch(), tracking.refetch()]).finally(() => setPulled(false));
  };

  if (!me.data) return me.isError ? <ErrorState error={me.error} onRetry={refresh} /> : <LoadingState />;
  const list = orders.data ?? [];
  // Worth saying only when there is a choice.
  const several = list.filter((order) => order.status === 'out_for_delivery').length > 1;
  return (
    <View style={styles.root}>
      <SharingBar />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} />} keyboardShouldPersistTaps="handled">
        {!me.data.proved ? (
          <ProveCard phone={me.data.phone} />
        ) : (
          <>
            <Stale error={orders.error ?? me.error} at={orders.dataUpdatedAt} />
            {me.data.suppliers.length === 0 ? (
              <Card style={styles.gap}>
                <Text style={styles.strong}>{t('orders.noSupplier')}</Text>
                <Text style={styles.text}>{t('orders.askSupplier', { phone: me.data.phone })}</Text>
              </Card>
            ) : (
              <Text style={[styles.muted, styles.gap]}>{t('orders.suppliers', { names: me.data.suppliers.map((supplier) => supplier.name).join(', ') })}</Text>
            )}
            {orders.isPending && !orders.isError ? <LoadingState /> : null}
            {me.data.suppliers.length > 0 && orders.data?.length === 0 ? <Text style={styles.text}>{t('orders.none')}</Text> : null}
            {(['todo', 'done'] as const).map((group) => {
              const items = list.filter((order) => (order.next !== null) === (group === 'todo'));
              if (items.length === 0) return null;
              return (
                <View key={group}>
                  <Text style={styles.group}>{t(`orders.${group}`)}</Text>
                  {items.map((order) => (
                    <Pressable key={order.id} onPress={() => navigation.navigate('Order', { id: order.id })} accessibilityRole="button">
                      <Card style={styles.card}>
                        <View style={styles.badges}>
                          <StatusBadge status={order.status} />
                          {several && tracking.data?.some((row) => row.orderId === order.id && row.isNext) ? <Badge label={t('track.isNext')} tone="success" /> : null}
                        </View>
                        <Text style={styles.strong}>{order.deliveryAddress === null ? t('load.hidden') : `${order.deliveryAddress}, ${cityName(order.city, locale)}`}</Text>
                        <Text style={styles.muted}>{t('orders.from', { supplier: order.supplier.name })}</Text>
                      </Card>
                    </Pressable>
                  ))}
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  gap: { marginBottom: spacing.lg },
  group: { fontSize: 14, fontWeight: '700', color: colors.muted, marginBottom: spacing.sm, marginTop: spacing.sm },
  card: { marginBottom: spacing.md, gap: 6 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  strong: { fontSize: 17, fontWeight: '700', color: colors.ink },
  text: { fontSize: 15, lineHeight: 22, color: colors.ink },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
