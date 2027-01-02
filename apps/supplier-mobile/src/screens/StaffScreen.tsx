import type { SupplierApi } from '@stroybazaar/api-client';
import { HOME_COUNTRY, phoneCountries, phoneFromField, phoneLooksComplete, type CountryId } from '@stroybazaar/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { auth, staff, staffErrorMessage } from '@/api/client';
import { Field, FormError, PhoneField } from '@/components/Field';
import { Badge, Button, Card, ErrorState, LoadingState } from '@/components/ui';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import { useSession } from '@/store/session';
import { colors, spacing } from '@/theme';

type Member = SupplierApi['StaffMember'];

/** Any change of the staff. `me` too: whoever steps down loses this screen, and whoever leaves loses the supplier. */
function useStaffStep() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (step: () => Promise<unknown>) => step(),
    onSettled: () => Promise.all([client.invalidateQueries({ queryKey: ['staff'] }), client.invalidateQueries({ queryKey: ['me'] })]),
  });
}

/** The website's Staff page: a master adds and removes the supplier's people. */
export default function StaffScreen() {
  const { t } = useT();
  const supplierId = useSession((state) => state.supplierId);
  const members = useQuery({ queryKey: ['staff', supplierId], queryFn: staff.list });
  const refresh = useRefresh(members.refetch);
  if (members.isPending) return <LoadingState />;
  if (members.isError) return <ErrorState error={members.error} onRetry={refresh.onRefresh} />;
  const masters = members.data.filter((member) => member.isMaster).length;
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl {...refresh} />}>
      <Card>
        <Text style={styles.hint}>{t('staff.hint')}</Text>
        {members.data.map((member) => (
          <MemberRow key={member.userId} member={member} onlyMaster={member.isMaster && masters === 1} />
        ))}
      </Card>
      <Card>
        <AddMember key={members.data.length} />
      </Card>
    </ScrollView>
  );
}

function MemberRow({ member, onlyMaster }: { member: Member; onlyMaster: boolean }) {
  const { t, locale } = useT();
  const step = useStaffStep();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.row}>
      <View style={styles.line}>
        <View style={styles.who}>
          <Text style={styles.name}>
            {member.name ?? member.phone}
            {member.isYou ? ` (${t('staff.you')})` : ''}
          </Text>
          {member.name ? <Text style={styles.muted}>{member.phone}</Text> : null}
        </View>
        {member.isMaster ? <Badge label={t('staff.master')} tone="info" /> : null}
        {!onlyMaster && !open ? <Button label={t('staff.change')} variant="outline" small onPress={() => setOpen(true)} /> : null}
      </View>
      {member.unconfirmed && !member.isYou ? <Text style={styles.warning}>{t('staff.unconfirmed')}</Text> : null}
      {onlyMaster ? <Text style={styles.hint}>{t('staff.onlyMaster')}</Text> : null}
      {open && !onlyMaster ? (
        <View style={styles.changes}>
          {!member.isMaster ? <Text style={styles.hint}>{t('staff.makeMasterHint')}</Text> : null}
          <Button
            label={t(member.isMaster ? 'staff.unmakeMaster' : 'staff.makeMaster')}
            variant="outline"
            small
            disabled={step.isPending}
            onPress={() => step.mutate(() => staff.setMaster(member.userId, !member.isMaster), { onSuccess: () => setOpen(false) })}
          />
          <Text style={styles.hint}>{t('staff.removeHint')}</Text>
          <Button label={t('staff.remove')} variant="outline" small disabled={step.isPending} onPress={() => step.mutate(() => staff.remove(member.userId))} />
        </View>
      ) : null}
      <FormError message={staffErrorMessage(step.error, locale)} />
    </View>
  );
}

function AddMember() {
  const { t, locale } = useT();
  const step = useStaffStep();
  const allowed = useQuery({ queryKey: ['countries'], queryFn: auth.countries, staleTime: 5 * 60_000 }).data ?? [HOME_COUNTRY];
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState<CountryId>(HOME_COUNTRY);
  return (
    <View>
      <Text style={styles.section}>{t('staff.add')}</Text>
      <Text style={styles.hint}>{t('staff.addHint')}</Text>
      <Field label={t('staff.name')} value={name} onChangeText={setName} maxLength={100} />
      <PhoneField
        label={t('staff.phone')}
        value={phone}
        onChangeText={setPhone}
        country={country}
        countries={phoneCountries(allowed, locale)}
        onCountryChange={setCountry}
        countryLabel={t('login.country')}
      />
      <FormError message={staffErrorMessage(step.error, locale)} />
      <Button
        label={t('staff.add')}
        icon="person-add-outline"
        disabled={step.isPending || !name.trim() || !phoneLooksComplete(phone, country)}
        onPress={() => step.mutate(() => staff.add({ name: name.trim(), phone: phoneFromField(phone, country) }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm, lineHeight: 19 },
  row: { paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  who: { flex: 1 },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink },
  muted: { fontSize: 13, color: colors.muted },
  warning: { fontSize: 13, color: colors.primaryDark, fontWeight: '600', lineHeight: 19 },
  changes: { gap: 6 },
});
