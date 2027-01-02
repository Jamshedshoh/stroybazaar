import type { SupplierApi } from '@stroybazaar/api-client';
import { CITIES, type City } from '@stroybazaar/shared';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { logOut, supplier } from '@/api/client';
import { FormError } from '@/components/Field';
import { PasswordCard } from '@/components/PasswordCard';
import { LanguagePicker } from '@/components/LanguagePicker';
import { TelegramCard } from '@/components/TelegramCard';
import { Button, Card, LoadingState } from '@/components/ui';
import { useMe } from '@/hooks/useMe';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { useSession } from '@/store/session';
import { colors, spacing } from '@/theme';
import { cityLabel } from '@/utils/format';

/** The website's settings (cities you serve), plus language, switch supplier and sign out. */
export default function SettingsScreen() {
  const { t, locale } = useT();
  const navigation = useNavigation<Nav>();
  const me = useMe();
  const { phone } = useSession();
  const client = useQueryClient();
  const current = me.data?.supplier;
  const [cities, setCities] = useState<City[]>([]);
  const [invalid, setInvalid] = useState(false);
  const [saved, setSaved] = useState(false);

  // Start from the supplier's cities, again after switching supplier.
  useEffect(() => {
    if (current) setCities(current.cities as City[]);
  }, [current?.id, current]);

  const save = useMutation({
    mutationFn: (chosen: City[]) => supplier.put<SupplierApi['SupplierProfile']>('/me/cities', { cities: chosen }),
    onSuccess: () => {
      setSaved(true);
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['rfqs'] });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  if (me.isPending) return <LoadingState />;

  const toggle = (city: City, on: boolean) => {
    setSaved(false);
    setCities((list) => (on ? [...list, city] : list.filter((c) => c !== city)));
  };
  const submit = () => {
    setInvalid(cities.length === 0);
    if (cities.length > 0) save.mutate(CITIES.filter((city) => cities.includes(city)));
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Card>
        <Text style={styles.section}>{t('settings.cities')}</Text>
        <Text style={styles.hint}>{t('settings.citiesHint')}</Text>
        {CITIES.map((city) => (
          <View key={city} style={styles.row}>
            <Text style={styles.city}>{cityLabel(city, locale)}</Text>
            <Switch
              value={cities.includes(city)}
              onValueChange={(on) => toggle(city, on)}
              trackColor={{ true: colors.primary }}
              accessibilityLabel={cityLabel(city, locale)}
            />
          </View>
        ))}
        <FormError message={invalid ? t('settings.citiesRequired') : save.error?.message} />
        {saved ? <Text style={styles.saved}>{t('common.saved')}</Text> : null}
        <Button label={t('settings.save')} icon="checkmark" disabled={save.isPending} onPress={submit} />
      </Card>

      <Card>
        <Text style={styles.section}>{t('nav.delivery')}</Text>
        <Button label={t('covered.more')} icon="car-outline" variant="outline" onPress={() => navigation.navigate('Delivery')} />
      </Card>

      {current?.isMaster ? (
        <Card>
          <Text style={styles.section}>{t('staff.title')}</Text>
          <Text style={styles.hint}>{t('staff.hint')}</Text>
          <Button label={t('staff.title')} icon="people-outline" variant="outline" onPress={() => navigation.navigate('Staff')} />
        </Card>
      ) : null}

      <Card>
        <Text style={styles.section}>{t('payments.title')}</Text>
        <Button label={t('payments.history')} icon="card-outline" variant="outline" onPress={() => navigation.navigate('Payments')} />
      </Card>

      <Card>
        <PasswordCard />
      </Card>

      <TelegramCard />

      <Card>
        <Text style={styles.section}>{t('settings.language')}</Text>
        <LanguagePicker />
      </Card>

      <Card>
        <Text style={styles.section}>{t('help.title')}</Text>
        <Text style={styles.hint}>{t('help.settingsHint')}</Text>
        <Button label={t('help.title')} icon="help-buoy-outline" variant="outline" onPress={() => navigation.navigate('Help')} />
        <Button
          label={t('requests.title')}
          icon="chatbubbles-outline"
          variant="outline"
          onPress={() => navigation.navigate('HelpRequests')}
          style={styles.helpRequests}
        />
      </Card>

      <Card>
        {current ? <Text style={styles.supplierName}>{current.name}</Text> : null}
        {phone ? <Text style={styles.hint}>{t('account.signedInAs', { phone })}</Text> : null}
        {me.data && me.data.suppliers.length > 1 ? (
          <Button
            label={t('nav.switchSupplier')}
            icon="swap-horizontal"
            variant="outline"
            onPress={() => navigation.navigate('ChooseSupplier', { suppliers: me.data.suppliers } as never)}
            style={styles.gap}
          />
        ) : null}
        <Button label={t('nav.logout')} icon="log-out-outline" variant="outline" onPress={() => void logOut()} style={styles.gap} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  helpRequests: { marginTop: spacing.sm },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  city: { fontSize: 15, color: colors.ink },
  saved: { color: colors.success, fontSize: 13, marginBottom: spacing.sm },
  supplierName: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  gap: { marginTop: spacing.sm },
});
