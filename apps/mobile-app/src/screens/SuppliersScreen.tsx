import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { fetchSuppliers } from '@/api/client';
import SupplierCard from '@/components/SupplierCard';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useScreenTitle } from '@/hooks/useScreenTitle';
import type { RootProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import { colors, spacing } from '@/theme';
import { cityLabel } from '@/utils/format';

export default function SuppliersScreen({ navigation }: RootProps<'Suppliers'>) {
  useScreenTitle(navigation, 'suppliers.title');
  const { t } = useTranslation();
  const city = useStore((state) => state.city);
  const { data: suppliers, isLoading, error, refetch } = useQuery({
    queryKey: ['suppliers', { city }],
    queryFn: () => fetchSuppliers(city),
  });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.subtitle}>{t('suppliers.subtitle')}</Text>
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isLoading ? (
        <LoadingState />
      ) : suppliers?.length === 0 ? (
        <EmptyState icon="location-outline" title={t('city.noSuppliers', { city: cityLabel(city) })} />
      ) : (
        suppliers?.map((supplier) => (
          <SupplierCard
            key={supplier.id}
            supplier={supplier}
            onPress={() => navigation.navigate('SupplierDetail', { supplierId: supplier.id })}
          />
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  subtitle: { fontSize: 13, color: colors.muted, marginBottom: spacing.lg },
});
