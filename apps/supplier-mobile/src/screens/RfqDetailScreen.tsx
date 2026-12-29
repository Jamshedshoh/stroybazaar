import { useRoute, type RouteProp } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Field, FormError } from '@/components/Field';
import { RfqStatusBadge } from '@/components/Status';
import { Notice } from '@/components/Stats';
import { startingTotal } from '@stroybazaar/shared';
import { Button, Card, ErrorState, LoadingState } from '@/components/ui';
import { useMe } from '@/hooks/useMe';
import { useProducts } from '@/hooks/useProducts';
import { useRefresh } from '@/hooks/useRefresh';
import { useRfq, useSendQuote } from '@/hooks/useRfqs';
import { useT } from '@/i18n';
import { catalogEstimate, toQuoteRequest } from '@/lib/quoteForm';
import type { RootStackParamList } from '@/navigation/types';
import { colors, spacing } from '@/theme';
import { cityLabel } from '@/utils/format';

/** One quote request: the buyer's list, and your quote (or the form to send one), as on the website. */
export default function RfqDetailScreen() {
  const { t, text, money, number, date, locale } = useT();
  const { rfqId } = useRoute<RouteProp<RootStackParamList, 'RfqDetail'>>().params;
  const rfq = useRfq(rfqId);
  const me = useMe();
  const products = useProducts();
  const send = useSendQuote(rfqId);
  const refresh = useRefresh(rfq.refetch, me.refetch);

  const [total, setTotal] = useState('');
  const [deliveryDays, setDeliveryDays] = useState('1');
  const [note, setNote] = useState('');
  const [invalid, setInvalid] = useState<'total' | 'deliveryDays' | null>(null);

  const estimate = rfq.data && products.data ? catalogEstimate(rfq.data.items, products.data) : 0;
  // Start from the catalog estimate, as the website does, until the supplier types something.
  const start = rfq.data ? startingTotal(estimate, rfq.data.items) : null;
  useEffect(() => {
    if (start !== null) setTotal((current) => current || String(start));
  }, [start]);

  if (rfq.isPending) return <LoadingState />;
  if (rfq.isError) return <ErrorState error={rfq.error} onRetry={refresh.onRefresh} />;
  const r = rfq.data;
  const mine = r.myQuote;
  const verified = me.data?.supplier?.status === 'verified';

  const submit = () => {
    const result = toQuoteRequest({ total, deliveryDays, note });
    setInvalid(result.ok ? null : result.field);
    if (result.ok) send.mutate(result.body);
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl {...refresh} />} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <Text style={styles.title}>{r.deliveryLocation}</Text>
          <RfqStatusBadge rfq={r} />
        </View>
        <Text style={styles.meta}>
          {t('field.city')}: {cityLabel(r.city, locale)} · {t('field.neededBy')}: {date(r.neededBy)} · {t('rfqs.quoteCount', { count: r.quoteCount })}
        </Text>

        <Card>
          {r.items.map((item, index) => (
            <View key={index} style={styles.item}>
              <View style={styles.info}>
                <Text style={styles.product}>{text(item.productName)}</Text>
                {item.custom ? <Text style={styles.custom}>{t('rfqs.custom')}</Text> : null}
                {item.description ? <Text style={styles.meta}>{item.description}</Text> : null}
              </View>
              <Text style={styles.qty}>
                {number(item.quantity)} {text(item.unit)}
              </Text>
            </View>
          ))}
        </Card>

        {mine ? (
          <Card>
            <Text style={styles.section}>{t('rfqs.yourQuote')}</Text>
            <Text style={styles.price}>{money(mine.total)}</Text>
            <Text style={styles.meta}>
              {t('rfqs.deliveryDays')}: {mine.deliveryDays}
            </Text>
            {text(mine.note) ? <Text style={styles.note}>{text(mine.note)}</Text> : null}
            {r.status === 'awarded' ? (
              <View style={styles.gap}>
                <Notice tone={r.awardedToMe ? 'success' : 'warning'} text={r.awardedToMe ? t('rfqs.awardedToYou') : t('rfqs.awardedOther')} />
              </View>
            ) : null}
          </Card>
        ) : r.status === 'awarded' ? (
          <Notice text={t('rfqs.closed')} />
        ) : !verified ? (
          <Notice text={t('rfqs.notVerified')} />
        ) : (
          <Card>
            <Text style={styles.section}>{t('rfqs.quoteTitle')}</Text>
            {estimate > 0 ? (
              <Text style={styles.estimate}>
                {t('rfqs.catalogEstimate', { total: money(estimate) })}
                {r.items.some((item) => item.custom) ? ` ${t('rfqs.estimatePartial')}` : ''}
              </Text>
            ) : null}
            <Field
              label={t('rfqs.total')}
              value={total}
              onChangeText={setTotal}
              keyboardType="decimal-pad"
              error={invalid === 'total' ? t('form.positiveNumber') : null}
            />
            <Field
              label={t('rfqs.deliveryDays')}
              value={deliveryDays}
              onChangeText={setDeliveryDays}
              keyboardType="number-pad"
              error={invalid === 'deliveryDays' ? t('form.wholeNumber') : null}
            />
            <Field label={t('rfqs.note')} value={note} onChangeText={setNote} multiline />
            <Button label={t('rfqs.submit')} icon="paper-plane-outline" disabled={send.isPending} onPress={submit} />
            <FormError message={send.error?.message} />
          </Card>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  meta: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  item: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  info: { flex: 1, gap: 2 },
  product: { fontSize: 14, color: colors.ink },
  custom: { fontSize: 12, fontWeight: '700', color: colors.primaryDark },
  qty: { fontSize: 14, fontWeight: '700', color: colors.ink },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: spacing.sm },
  price: { fontSize: 22, fontWeight: '800', color: colors.ink },
  note: { fontSize: 13, color: colors.ink, marginTop: spacing.sm },
  estimate: { fontSize: 13, color: colors.muted, marginBottom: spacing.md },
  gap: { marginTop: spacing.md },
});
