import type { AgentApi } from '@stroybazaar/api-client';
import { useNavigation } from '@react-navigation/native';
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { agent, ApiError, type CardRow } from '@/api/client';
import { Button, Card } from '@/components/ui';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { colors, spacing } from '@/theme';
import { cityLabel, shortId } from '@/utils/format';
import { Notice } from './Notice';

const CODES = ['UNAVAILABLE', 'ORDER_CHANGED'] as const;

/** An order's next step, prepared by the assistant and taken by the supplier's tap. */
export function OrderCard({ row, card, onCard, onStale }: { row: CardRow; card: AgentApi['OrderMoveCard']; onCard: (card: CardRow) => void; onStale: () => void }) {
  const { t, text, money, number, locale } = useT();
  const navigation = useNavigation<Nav>();
  const [saving, setSaving] = useState(false);
  const [offline, setOffline] = useState(false);
  const busy = useRef(false);

  const move = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setOffline(false);
    try {
      onCard(await agent.approve(row.id));
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'CARD_NOT_OPEN')) setOffline(true);
      // It may have been saved before the connection was cut.
      onStale();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const known = CODES.find((code) => code === row.error);
  const inProgress = saving || row.status === 'saving';
  const usable = row.status === 'open' || row.status === 'failed' || row.status === 'saving';
  const openOrder = <Button label={t('assistant.card.openOrders')} variant="outline" small onPress={() => navigation.navigate('Tabs', { screen: 'Orders' })} />;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>{t('assistant.card.order', { id: shortId(card.orderId) })}</Text>
        <Text style={styles.title}>{money(card.total)}</Text>
      </View>
      {card.lines.map((line, i) => (
        <Text key={i} style={styles.text}>
          {text(line.name)} · {number(line.quantity)} {text(line.unit)}
        </Text>
      ))}
      <Text style={styles.muted}>
        {t(card.pickup ? 'way.pickupAddress' : 'field.address')}: {card.address}, {cityLabel(card.city, locale)}
      </Text>
      {row.status === 'done' ? <Notice tone="success">{t('assistant.card.moved', { status: t(`orderStatus.${card.to}`) })}</Notice> : null}
      {row.status === 'replaced' ? <Text style={styles.muted}>{t('assistant.card.replaced')}</Text> : null}
      {usable && !inProgress && (offline || row.status === 'failed') ? (
        <Notice>{t(offline ? 'assistant.error.UNAVAILABLE' : known ? `assistant.error.${known}` : 'assistant.error.order')}</Notice>
      ) : null}
      {row.status === 'done' || row.status === 'unknown' || row.error === 'ORDER_CHANGED' ? (
        openOrder
      ) : usable ? (
        <Button label={inProgress ? t('assistant.card.saving') : t(`orders.advance.${card.to}`)} small disabled={inProgress} onPress={() => void move()} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  title: { fontSize: 15, fontWeight: '800', color: colors.ink },
  text: { fontSize: 14, color: colors.ink },
  muted: { fontSize: 13, color: colors.muted },
});
