import { failedWithoutData, HELP_TEXT_MAX } from '@stroybazaar/shared';
import { useFocusEffect, useRoute, type RouteProp } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { helpRequests } from '@/api/client';
import { Field, FormError } from '@/components/Field';
import { MessageBubble, RequestStatusBadge } from '@/components/HelpRequestBits';
import { Button, Card, ErrorState, LoadingState } from '@/components/ui';
import { useLiveInterval } from '@/hooks/useLiveInterval';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import type { RootStackParamList } from '@/navigation/types';
import { colors, spacing } from '@/theme';
import { shortId } from '@/utils/format';

/** One of the supplier's requests and its messages, with a box to write more. Opening it marks replies read. */
export default function HelpRequestScreen() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const { requestId } = useRoute<RouteProp<RootStackParamList, 'HelpRequest'>>().params;
  const [text, setText] = useState('');
  // Every 30 seconds while the screen is in front and the app is open, so a reply shows by itself.
  const refetchInterval = useLiveInterval();
  const request = useQuery({ queryKey: ['help-request', requestId], queryFn: () => helpRequests.get(requestId), refetchInterval });
  const refresh = useRefresh(request.refetch);
  // A reply may have come in while the screen was in the background (the push opens the app).
  const { refetch } = request;
  useFocusEffect(useCallback(() => void refetch(), [refetch]));

  const mutation = useMutation({
    mutationFn: () => helpRequests.addMessage(requestId, text.trim()),
    onSuccess: async () => {
      setText('');
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['help-requests'] });
    },
  });

  // A failed 30-second fetch keeps the conversation on screen; the next one tries again.
  if (failedWithoutData(request)) return <ErrorState error={request.error} onRetry={refresh.onRefresh} />;
  if (!request.data) return <LoadingState />;
  const r = request.data;

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl {...refresh} />}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{t('requests.number', { number: r.number })}</Text>
            <Text style={styles.meta}>
              {[t(`requests.topic.${r.topic}`), r.order && t('requests.order', { id: shortId(r.order.id) })].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <RequestStatusBadge status={r.status} />
        </View>
        {r.messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        <Card style={styles.reply}>
          {r.status === 'closed' ? <Text style={styles.note}>{t('requests.closedNote')}</Text> : null}
          <Field label={t('requests.reply')} value={text} onChangeText={setText} maxLength={HELP_TEXT_MAX} multiline style={styles.input} />
          <Button label={t('requests.send')} icon="send-outline" disabled={mutation.isPending || !text.trim()} onPress={() => mutation.mutate()} />
          <FormError message={mutation.error?.message} />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginBottom: spacing.lg },
  headerText: { flex: 1 },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  reply: { marginTop: spacing.md },
  note: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm },
  input: { minHeight: 90, textAlignVertical: 'top', paddingTop: 10 },
});
