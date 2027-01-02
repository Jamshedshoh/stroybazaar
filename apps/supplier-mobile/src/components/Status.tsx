import type { SupplierApi } from '@stroybazaar/api-client';
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useT } from '@/i18n';
import { spacing } from '@/theme';
import { Badge, Chip } from './ui';

const ORDER_TONES: Record<SupplierApi['OrderStatus'], 'primary' | 'info' | 'success' | 'neutral'> = {
  placed: 'primary',
  confirmed: 'info',
  out_for_delivery: 'info',
  delivered: 'success',
  confirmed_receipt: 'neutral',
  cancelled: 'neutral',
};

export function OrderStatusBadge({ status }: { status: SupplierApi['OrderStatus'] }) {
  const { t } = useT();
  return <Badge label={t(`orderStatus.${status}`)} tone={ORDER_TONES[status]} />;
}

/** Where a quote request stands for you: won / lost once decided, else open or quoted. */
export function RfqStatusBadge({ rfq }: { rfq: SupplierApi['RFQ'] }) {
  const { t } = useT();
  if (rfq.status === 'awarded') return rfq.awardedToMe ? <Badge label={t('rfqs.filter.won')} tone="success" /> : <Badge label={t('rfqs.filter.lost')} tone="neutral" />;
  return rfq.myQuote ? <Badge label={t('rfqs.filter.quoted')} tone="info" /> : <Badge label={t('rfqStatus.open')} tone="primary" />;
}

/** "All" plus one chip per option, scrolling sideways like the website's filter tabs. */
export function FilterChips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (value: T | undefined) => void;
}) {
  const { t } = useT();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.row} contentContainerStyle={styles.content}>
      <Chip label={t('common.all')} selected={value === undefined} onPress={() => onChange(undefined)} />
      {options.map((option) => (
        <Chip key={option.value} label={option.label} selected={value === option.value} onPress={() => onChange(option.value)} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // A horizontal ScrollView grows to fill free space unless told not to.
  row: { flexGrow: 0, flexShrink: 0 },
  content: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
});
