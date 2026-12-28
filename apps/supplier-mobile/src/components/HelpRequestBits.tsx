import type { HelpApi } from '@stroybazaar/api-client';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Badge } from '@/components/ui';
import { useT } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

const TONES = { new: 'neutral', open: 'info', waiting: 'success', closed: 'neutral' } as const;

export function RequestStatusBadge({ status }: { status: HelpApi['HelpRequestStatus'] }) {
  const { t } = useT();
  return <Badge label={t(`requests.status.${status}`)} tone={TONES[status]} />;
}

/** One message: the supplier's side (any of its staff) on the right, StroyBazaar's replies on the left. */
export function MessageBubble({ message }: { message: HelpApi['PersonHelpMessage'] }) {
  const { t, dateTime } = useT();
  const ours = message.author === 'person';
  return (
    <View style={[styles.row, ours ? styles.oursRow : styles.theirsRow]}>
      <View style={[styles.bubble, ours ? styles.ours : styles.theirs]}>
        <Text style={styles.meta}>
          <Text style={styles.author}>{ours ? t('requests.you') : t('requests.stroybazaar')}</Text> · {dateTime(message.createdAt)}
        </Text>
        <Text style={styles.text}>{message.text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginBottom: spacing.sm },
  oursRow: { justifyContent: 'flex-end' },
  theirsRow: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '85%', borderRadius: radius.md, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  ours: { backgroundColor: colors.primaryLight, borderColor: colors.primaryLight },
  theirs: { backgroundColor: colors.surface, borderColor: colors.line },
  meta: { fontSize: 12, color: colors.muted, marginBottom: 4 },
  author: { fontWeight: '700', color: colors.ink },
  text: { fontSize: 15, color: colors.ink, lineHeight: 21 },
});
