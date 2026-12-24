import type { SupplierApi } from '@stroybazaar/api-client';
import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formStyles } from '@/components/Field';
import { Badge, Button } from '@/components/ui';
import { logOut } from '@/api/client';
import { useT } from '@/i18n';
import { useSession } from '@/store/session';
import { colors, radius, shadow, spacing } from '@/theme';

/** For staff of several suppliers: which one to work as (website /choose). */
export function ChooseSupplier({ suppliers, onChosen }: { suppliers: SupplierApi['Me']['suppliers']; onChosen?: () => void }) {
  const { t } = useT();
  const { supplierId, chooseSupplier } = useSession();
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text style={formStyles.title}>{t('choose.title')}</Text>
      <Text style={formStyles.hint}>{t('choose.subtitle')}</Text>
      {suppliers.map((option) => {
        const current = option.id === supplierId;
        return (
          <Pressable
            key={option.id}
            style={[styles.row, current && styles.current]}
            accessibilityRole="button"
            accessibilityLabel={`${t('choose.workAs')}: ${option.name}`}
            onPress={() => {
              if (!current) chooseSupplier(option.id);
              onChosen?.();
            }}
          >
            <View style={styles.icon}>
              <Ionicons name="storefront-outline" size={22} color={colors.primaryDark} />
            </View>
            <View style={styles.body}>
              <Text style={styles.name}>{option.name}</Text>
              <Text style={styles.status}>{t(`supplierStatus.${option.status}`)}</Text>
            </View>
            {current ? <Badge label={t('choose.current')} /> : <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
          </Pressable>
        );
      })}
      <Button label={t('nav.logout')} variant="outline" icon="log-out-outline" onPress={() => void logOut()} style={styles.logout} />
    </ScrollView>
  );
}

/** The same list, opened from Settings ("Switch supplier"). */
export default function ChooseSupplierScreen({ route }: { route: { params?: { suppliers?: SupplierApi['Me']['suppliers'] } } }) {
  const navigation = useNavigation();
  return <ChooseSupplier suppliers={route.params?.suppliers ?? []} onChosen={() => navigation.goBack()} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: 64 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 2,
    borderColor: 'transparent',
    ...shadow.card,
  },
  current: { borderColor: colors.primary },
  icon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink },
  status: { fontSize: 12, color: colors.muted, marginTop: 2 },
  logout: { marginTop: spacing.lg },
});
