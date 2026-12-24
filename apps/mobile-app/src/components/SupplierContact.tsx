import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { fetchSupplier } from '@/api/client';
import { colors, spacing } from '@/theme';

export function SupplierPhones({ phones }: { phones: string[] }) {
    const { t } = useTranslation();
    const numbers = phones.filter((phone) => phone.trim().length > 0);
    if (!numbers.length) return <Text style={styles.muted}>{t('product.noPhone')}</Text>;
    return <View>{numbers.map((phone, index) => <Pressable key={`${phone}-${index}`} accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => { })} style={styles.phone}><Text style={styles.number}>{phone}</Text></Pressable>)}</View>;
}

export default function SupplierContact({ supplierId }: { supplierId: string }) {
    const { t } = useTranslation();
    const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['supplier', supplierId], queryFn: () => fetchSupplier(supplierId) });
    if (isLoading) return <Text style={styles.muted}>{t('common.loading')}</Text>;
    if (isError || !data) return <Text style={styles.number} onPress={() => void refetch()}>{t('common.retry')}</Text>;
    return <View style={styles.supplier}><Text style={styles.name}>{data.name}</Text><SupplierPhones phones={data.phones} /></View>;
}

const styles = StyleSheet.create({ supplier: { marginTop: spacing.sm }, name: { fontWeight: '700', color: colors.ink }, phone: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xs }, number: { color: colors.primaryDark, fontWeight: '600' }, muted: { color: colors.muted } });