import { failedWithoutData } from '@stroybazaar/shared';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import React, { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { helpRequests } from '@/api/client';
import { RequestStatusBadge } from '@/components/HelpRequestBits';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useLiveInterval } from '@/hooks/useLiveInterval';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { colors, spacing } from '@/theme';
import { shortId } from '@/utils/format';

/** The supplier's requests to StroyBazaar, shared by its staff. */
export default function HelpRequestsScreen() {
  const { t, dateTime } = useT();
  const navigation = useNavigation<Nav>();
  // Every 30 seconds while the screen is in front and the app is open, so new replies show by themselves.
  const requests = useQuery({ queryKey: ['help-requests'], queryFn: helpRequests.list, refetchInterval: useLiveInterval() });
  const refresh = useRefresh(requests.refetch);
  // Back from a request: its reply is read now.
  const { refetch } = requests;
  useFocusEffect(useCallback(() => void refetch(), [refetch]));

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} refreshControl={<RefreshControl {...refresh} />}>
      <Button label={t('requests.new')} icon="create-outline" onPress={() => navigation.navigate('NewHelpRequest')} style={styles.new} />
      {failedWithoutData(requests) ? (
        <ErrorState error={requests.error} onRetry={refresh.onRefresh} />
      ) : !requests.data ? (
        <LoadingState />
      ) : requests.data.length === 0 ? (
        <EmptyState icon="chatbubbles-outline" title={t('requests.empty')} />
      ) : (
        <Card style={styles.list}>
          {requests.data.map((r, index) => (
            <Pressable
              key={r.id}
              onPress={() => navigation.navigate('HelpRequest', { requestId: r.id })}
              style={[styles.row, index > 0 && styles.rowBorder]}
              accessibilityRole="button"
            >
              <Text style={styles.title}>
                {t('requests.number', { number: r.number })} · {t(`requests.topic.${r.topic}`)}
              </Text>
              <Text style={styles.meta}>
                {[r.order && t('requests.order', { id: shortId(r.order.id) }), t('requests.updated', { date: dateTime(r.lastMessageAt) })]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <View style={styles.badges}>
                {r.unread ? <Badge label={t('requests.unread')} tone="primary" /> : null}
                <RequestStatusBadge status={r.status} />
              </View>
            </Pressable>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  new: { marginBottom: spacing.lg },
  list: { paddingVertical: 0 },
  row: { paddingVertical: 12, gap: 4 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  title: { fontSize: 15, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted },
  badges: { flexDirection: 'row', gap: spacing.sm, marginTop: 2 },
});
