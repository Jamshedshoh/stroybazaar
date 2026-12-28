import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { failedWithoutData, HELP_TEXT_MAX } from '@stroybazaar/shared';
import { addHelpMessage, fetchRequest } from '@/api/client';
import { MessageBubble, orderLabel, RequestStatusBadge } from '@/components/HelpRequestBits';
import { RequireSession } from '@/components/SignIn';
import { Button, Card, ErrorState, LoadingState } from '@/components/ui';
import { useLiveInterval } from '@/hooks/useLiveInterval';
import { useRefresh } from '@/hooks/useRefresh';
import { useScreenTitle } from '@/hooks/useScreenTitle';
import type { RootProps } from '@/navigation/types';
import { colors, radius, spacing } from '@/theme';

/** One request and its messages, with a box to write more. Opening it marks StroyBazaar's replies read. */
export default function HelpRequestScreen(props: RootProps<'HelpRequest'>) {
  useScreenTitle(props.navigation, 'requests.title');
  const { t } = useTranslation();
  return (
    <RequireSession reason={t('requests.signInReason')}>
      <Thread {...props} />
    </RequireSession>
  );
}

function Thread({ route }: RootProps<'HelpRequest'>) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { requestId } = route.params;
  const [text, setText] = useState('');
  // Every 30 seconds while the screen is in front and the app is open, so a reply shows by itself.
  const refetchInterval = useLiveInterval();
  const { data: request, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['help-request', requestId],
    queryFn: () => fetchRequest(requestId),
    refetchInterval,
  });
  // The spinner shows for a pull only, not for the 30-second fetch.
  const refresh = useRefresh(refetch);
  // A reply may have come in while the screen was in the background (the push opens the app).
  useFocusEffect(useCallback(() => void refetch(), [refetch]));

  const mutation = useMutation({
    mutationFn: () => addHelpMessage(requestId, text.trim()),
    onSuccess: async () => {
      setText('');
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['help-requests'] });
    },
  });

  // A failed 30-second fetch keeps the conversation on screen; the next one tries again.
  if (failedWithoutData({ isError, data: request })) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (isLoading || !request) return <LoadingState />;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} />}
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{t('requests.number', { number: request.number })}</Text>
            <Text style={styles.meta}>
              {[t(`requests.topics.${request.topic}`), request.order && t('requests.order', { id: orderLabel(request.order.id) })]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <RequestStatusBadge status={request.status} />
        </View>
        {request.messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        <Card style={styles.reply}>
          {request.status === 'closed' ? <Text style={styles.note}>{t('requests.closedNote')}</Text> : null}
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t('requests.reply')}
            placeholderTextColor={colors.muted}
            maxLength={HELP_TEXT_MAX}
            multiline
            style={styles.input}
          />
          <Button
            label={t('requests.send')}
            icon="send-outline"
            disabled={mutation.isPending || !text.trim()}
            onPress={() => mutation.mutate()}
          />
          {mutation.error ? <Text style={styles.error}>{mutation.error.message}</Text> : null}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginBottom: spacing.lg },
  headerText: { flex: 1 },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  reply: { marginTop: spacing.md, gap: spacing.sm },
  note: { fontSize: 13, color: colors.muted },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    padding: spacing.md,
    minHeight: 90,
    textAlignVertical: 'top',
    color: colors.ink,
  },
  error: { color: colors.danger, fontSize: 13 },
});
