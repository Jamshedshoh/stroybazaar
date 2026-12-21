import type { SupplierApi } from '@stroybazaar/api-client';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FilterChips, RfqStatusBadge } from '@/components/Status';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useRefresh } from '@/hooks/useRefresh';
import { useRfqs } from '@/hooks/useRfqs';
import { useT } from '@/i18n';
import type { Nav, TabParamList } from '@/navigation/types';
import { colors, radius, shadow, spacing } from '@/theme';
import { cityLabel } from '@/utils/format';

const FILTERS: SupplierApi['RfqFilter'][] = ['open', 'quoted', 'won', 'lost'];

/** Buyers' wholesale requests in your cities, filtered like the website. */
export default function RfqsScreen() {
  const { t, text, date, number, locale } = useT();
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<TabParamList, 'Rfqs'>>();
  const [filter, setFilter] = useState(route.params?.filter);
  useEffect(() => setFilter(route.params?.filter), [route.params?.filter]);
  const rfqs = useRfqs(filter);
  const refresh = useRefresh(rfqs.refetch);

  return (
    <View style={styles.root}>
      <Text style={styles.subtitle}>{t('rfqs.subtitle')}</Text>
      <FilterChips value={filter} onChange={setFilter} options={FILTERS.map((value) => ({ value, label: t(`rfqs.filter.${value}`) }))} />
      {rfqs.isPending ? (
        <LoadingState />
      ) : rfqs.isError ? (
        <ErrorState error={rfqs.error} onRetry={refresh.onRefresh} />
      ) : (
        <FlatList
          data={rfqs.data}
          keyExtractor={(rfq) => rfq.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl {...refresh} />}
          ListEmptyComponent={<EmptyState icon="clipboard-outline" title={t('common.empty')} />}
          renderItem={({ item }) => (
            <Pressable style={styles.card} onPress={() => navigation.navigate('RfqDetail', { rfqId: item.id })} accessibilityRole="button">
              <View style={styles.top}>
                <Text style={styles.place} numberOfLines={1}>
                  {item.deliveryLocation}
                </Text>
                <RfqStatusBadge rfq={item} />
              </View>
              <Text style={styles.items} numberOfLines={2}>
                {item.items.map((i) => `${text(i.productName)} · ${number(i.quantity)} ${text(i.unit)}`).join('\n')}
              </Text>
              <View style={styles.bottom}>
                <Text style={styles.meta}>
                  {cityLabel(item.city, locale)} · {t('field.neededBy')}: {date(item.neededBy)} · {t('rfqs.quoteCount', { count: item.quoteCount })}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.muted} />
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  subtitle: { fontSize: 13, color: colors.muted, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  list: { padding: spacing.lg, paddingTop: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm, gap: 6, ...shadow.card },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  place: { flex: 1, fontSize: 15, fontWeight: '800', color: colors.ink },
  items: { fontSize: 13, color: colors.ink, lineHeight: 19 },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  meta: { flex: 1, fontSize: 12, color: colors.muted },
});
