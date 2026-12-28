import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui';
import type { HelpMessage, MyHelpRequest } from '@/types';
import { colors, radius, spacing } from '@/theme';
import { formatDateTime } from '@/utils/format';

const TONES = { new: 'neutral', open: 'info', waiting: 'success', closed: 'neutral' } as const;

export function RequestStatusBadge({ status }: { status: MyHelpRequest['status'] }) {
  const { t } = useTranslation();
  return <Badge label={t(`requests.statuses.${status}`)} tone={TONES[status]} />;
}

/** "Order #ABC123", as the websites write it. */
export const orderLabel = (id: string) => id.slice(-6).toUpperCase();

/** One message: the buyer's on the right, StroyBazaar's replies on the left. */
export function MessageBubble({ message }: { message: HelpMessage }) {
  const { t } = useTranslation();
  const mine = message.author === 'person';
  return (
    <View style={[styles.row, mine ? styles.mineRow : styles.theirsRow]}>
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
        <Text style={styles.meta}>
          <Text style={styles.author}>{mine ? t('requests.you') : t('requests.stroybazaar')}</Text> · {formatDateTime(message.createdAt)}
        </Text>
        <Text style={styles.text}>{message.text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginBottom: spacing.sm },
  mineRow: { justifyContent: 'flex-end' },
  theirsRow: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '85%', borderRadius: radius.md, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  mine: { backgroundColor: colors.primaryLight, borderColor: colors.primaryLight },
  theirs: { backgroundColor: colors.surface, borderColor: colors.line },
  meta: { fontSize: 12, color: colors.muted, marginBottom: 4 },
  author: { fontWeight: '700', color: colors.ink },
  text: { fontSize: 15, color: colors.ink, lineHeight: 21 },
});
