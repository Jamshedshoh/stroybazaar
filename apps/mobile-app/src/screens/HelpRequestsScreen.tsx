import React, { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { failedWithoutData } from '@stroybazaar/shared';
import { fetchMyRequests } from '@/api/client';
import { orderLabel, RequestStatusBadge } from '@/components/HelpRequestBits';
import { RequireSession } from '@/components/SignIn';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useLiveInterval } from '@/hooks/useLiveInterval';
import { useRefresh } from '@/hooks/useRefresh';
import { useScreenTitle } from '@/hooks/useScreenTitle';
import type { RootProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import { colors, spacing } from '@/theme';
import { formatDateTime } from '@/utils/format';

/** The buyer's requests to StroyBazaar, Telegram ones included once the chat is linked. */
export default function HelpRequestsScreen(props: RootProps<'HelpRequests'>) {
  useScreenTitle(props.navigation, 'requests.title');
  const { t } = useTranslation();
  return (
    <RequireSession reason={t('requests.signInReason')}>
      <Requests {...props} />
    </RequireSession>
  );
}

function Requests({ navigation }: RootProps<'HelpRequests'>) {
  const { t } = useTranslation();
  const phone = useStore((state) => state.session?.phone);
  // Every 30 seconds while the screen is in front and the app is open, so new replies show by themselves.
  const refetchInterval = useLiveInterval();
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['help-requests', phone], queryFn: fetchMyRequests, refetchInterval });
  // The spinner shows for a pull only, not for the 30-second fetch.
  const refresh = useRefresh(refetch);
  // Back from a request: its reply is read now.
  useFocusEffect(useCallback(() => void refetch(), [refetch]));

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} />}
    >
      <Button label={t('requests.new')} icon="create-outline" onPress={() => navigation.navigate('NewHelpRequest')} style={styles.new} />
      {failedWithoutData({ isError, data }) ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isLoading || !data ? (
        <LoadingState />
      ) : data.length === 0 ? (
        <EmptyState icon="chatbubbles-outline" title={t('requests.empty')} />
      ) : (
        <Card style={styles.list}>
          {data.map((r, index) => (
            <Pressable
              key={r.id}
              onPress={() => navigation.navigate('HelpRequest', { requestId: r.id })}
              style={[styles.row, index > 0 && styles.rowBorder]}
              accessibilityRole="button"
            >
              <View style={styles.rowText}>
                <Text style={styles.title}>
                  {t('requests.number', { number: r.number })} · {t(`requests.topics.${r.topic}`)}
                </Text>
                <Text style={styles.meta}>
                  {[
                    r.order && t('requests.order', { id: orderLabel(r.order.id) }),
                    r.source === 'telegram' && t('requests.viaTelegram'),
                    t('requests.updated', { date: formatDateTime(r.lastMessageAt) }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <View style={styles.badges}>
                  {r.unread ? <Badge label={t('requests.unread')} tone="primary" /> : null}
                  <RequestStatusBadge status={r.status} />
                </View>
              </View>
            </Pressable>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  new: { marginBottom: spacing.lg },
  list: { paddingVertical: 0 },
  row: { paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  rowText: { gap: 4 },
  title: { fontSize: 15, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted },
  badges: { flexDirection: 'row', gap: spacing.sm, marginTop: 2 },
});
