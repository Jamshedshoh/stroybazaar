import type { PaymentApi } from '@stroybazaar/api-client';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Badge, Card, ErrorState, LoadingState } from '@/components/ui';
import { useAssistantHidden, usePayments, usePremium } from '@/hooks/usePayments';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import { colors, spacing } from '@/theme';

const TONES = { waiting: 'primary', paid: 'success', failed: 'neutral', refund_due: 'info', refunding: 'info', refunded: 'neutral' } as const;

/** What the supplier has of the assistant, and what they paid. Nothing is sold here, and no price or website is named: see docs/business-model.md. */
export default function PaymentsScreen() {
  const { t, money, date } = useT();
  const payments = usePayments();
  const premium = usePremium();
  const hidden = useAssistantHidden();
  const refresh = useRefresh(payments.refetch, premium.refetch);
  if (payments.isPending || premium.isPending) return <LoadingState />;
  if (payments.isError || premium.isError) return <ErrorState error={payments.error ?? premium.error} onRetry={refresh.onRefresh} />;

  const offer = premium.data.find((o) => o.feature === 'assistant');
  const has = (o: PaymentApi['PremiumOffer']) => {
    if (o.state === 'trial_ready') return t('pass.trialReady', { days: o.trialDays });
    if (o.state === 'none' || !o.endsAt) return t('pass.none');
    return t(o.hasPass ? 'pass.pass' : 'pass.trial', { date: date(o.endsAt) });
  };
  const back = (p: PaymentApi['Payment']) => {
    if (p.refundAmount === null) return null;
    const why = p.refundReason ? ` ${t(`pay.reason.${p.refundReason}`)}` : '';
    return t(p.status === 'refunded' ? 'pay.backDone' : 'pay.back', { amount: money(p.refundAmount) }) + why;
  };
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} refreshControl={<RefreshControl {...refresh} />}>
      {offer && offer.state !== 'open' && !hidden ? (
        <Card>
          <Text style={styles.section}>{t('pass.title')}</Text>
          <Text style={styles.text}>{has(offer)}</Text>
          {offer.limitReached ? <Text style={styles.hint}>{t('pass.limitReached')}</Text> : null}
        </Card>
      ) : null}
      <Card>
        <Text style={styles.section}>{t('payments.history')}</Text>
        {payments.data.length === 0 ? <Text style={styles.hint}>{t('pay.none')}</Text> : null}
        {payments.data.map((p) => (
          <View key={p.id} style={styles.payment}>
            <View style={styles.row}>
              <Text style={[styles.text, styles.grow]}>{t(`pay.kind.${p.kind}`)}</Text>
              <Text style={styles.amount}>{money(p.amount)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={[styles.hint, styles.grow]}>
                {date(p.createdAt)} · {t(`pay.method.${p.method}`)}
              </Text>
              <Badge label={t(`pay.status.${p.status}`)} tone={TONES[p.status]} />
            </View>
            {back(p) ? <Text style={styles.hint}>{back(p)}</Text> : null}
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  text: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  hint: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  payment: { paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  amount: { fontSize: 15, fontWeight: '700', color: colors.ink },
});
