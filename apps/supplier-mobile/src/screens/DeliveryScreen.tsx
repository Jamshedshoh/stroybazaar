import type { DeliveryApi } from '@stroybazaar/api-client';
import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { delivery, deliveryErrorMessage } from '@/api/client';
import { CoveredChoice } from '@/components/CoveredChoice';
import { Field, FormError } from '@/components/Field';
import { Button, Card, ErrorState, LoadingState } from '@/components/ui';
import { useDeliverySettings, useOwnDrivers, useOwnDriverStep } from '@/hooks/useDelivery';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import { colors, spacing } from '@/theme';

type OwnDriver = DeliveryApi['SavedOwnDriver'];

/** The website's Delivery page: covered or not, what else buyers can choose, pickup addresses, own drivers. */
export default function DeliveryScreen() {
  const { t } = useT();
  const settings = useDeliverySettings();
  const drivers = useOwnDrivers();
  const refresh = useRefresh(settings.refetch, drivers.refetch);
  if (settings.isPending || drivers.isPending) return <LoadingState />;
  if (settings.isError || drivers.isError) return <ErrorState error={settings.error ?? drivers.error} onRetry={refresh.onRefresh} />;
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl {...refresh} />}>
      <Card>
        <Text style={styles.section}>{t('covered.title')}</Text>
        <CoveredChoice settings={settings.data} allWays />
      </Card>
      <Card>
        <Text style={styles.section}>{t('ownDrivers.title')}</Text>
        <Text style={styles.hint}>{t('ownDrivers.hint')}</Text>
        {drivers.data.length === 0 ? <Text style={styles.hint}>{t('ownDrivers.none')}</Text> : null}
        {drivers.data.map((driver) => (
          <DriverRow key={driver.id} driver={driver} />
        ))}
        <DriverRow key={`new-${drivers.data.length}`} />
      </Card>
    </ScrollView>
  );
}

const NOBODY = { name: '', phone: '', vehicle: '', plate: '' };

/** One of the supplier's drivers, opened to change; without `driver`, a new one. */
function DriverRow({ driver }: { driver?: OwnDriver }) {
  const { t, locale } = useT();
  const step = useOwnDriverStep();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(NOBODY);
  const done = { onSuccess: () => setOpen(false) };
  if (!open) {
    const start = () => (setForm(driver ? { name: driver.name, phone: driver.phone, vehicle: driver.vehicle, plate: driver.plate } : NOBODY), setOpen(true));
    if (!driver) return <Button label={t('ownDrivers.add')} icon="add" variant="outline" onPress={start} />;
    return (
      <View style={styles.row}>
        <View style={styles.rowText}>
          <Text style={styles.name}>{driver.name}</Text>
          <Text style={styles.muted}>
            {driver.phone} · {driver.vehicle} · {driver.plate}
          </Text>
        </View>
        <Button label={t('ownDrivers.edit')} variant="outline" small onPress={start} />
      </View>
    );
  }
  const input = { name: form.name.trim(), phone: form.phone.trim(), vehicle: form.vehicle.trim(), plate: form.plate.trim() };
  const field = (key: keyof typeof form, label: string, maxLength: number) => (
    <Field label={label} value={form[key]} onChangeText={(value) => setForm((before) => ({ ...before, [key]: value }))} maxLength={maxLength} keyboardType={key === 'phone' ? 'phone-pad' : 'default'} />
  );
  return (
    <View style={styles.place}>
      {field('name', t('ownDrivers.name'), 100)}
      {field('phone', t('ownDrivers.phone'), 25)}
      {field('vehicle', t('ownDrivers.vehicle'), 100)}
      {field('plate', t('delivery.plate'), 20)}
      <FormError message={deliveryErrorMessage(step.error, locale)} />
      <View style={styles.buttons}>
        <Button
          label={t('ownDrivers.save')}
          small
          disabled={step.isPending || Object.values(input).some((value) => !value)}
          onPress={() => step.mutate(() => (driver ? delivery.changeOwnDriver(driver.id, input) : delivery.addOwnDriver(input)), done)}
        />
        {driver ? <Button label={t('ownDrivers.remove')} small variant="outline" disabled={step.isPending} onPress={() => step.mutate(() => delivery.removeOwnDriver(driver.id), done)} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: spacing.sm },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 8 },
  rowText: { flex: 1, fontSize: 14, color: colors.ink },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 4 },
  muted: { fontSize: 13, color: colors.muted },
  place: { paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line },
  buttons: { flexDirection: 'row', gap: 8 },
});
