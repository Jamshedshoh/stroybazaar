import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { HELP_TEXT_MAX, HELP_TOPICS } from '@stroybazaar/shared';
import { ApiError, fetchOrders, openHelpRequest } from '@/api/client';
import { orderLabel } from '@/components/HelpRequestBits';
import { RequireSession } from '@/components/SignIn';
import { Button, Card, Chip } from '@/components/ui';
import { useScreenTitle } from '@/hooks/useScreenTitle';
import type { RootProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import type { HelpTopic } from '@/types';
import { colors, radius, spacing } from '@/theme';
import { formatDate } from '@/utils/format';

/** Topic, one of the buyer's recent orders if it's about one, and the message. */
export default function NewHelpRequestScreen(props: RootProps<'NewHelpRequest'>) {
  useScreenTitle(props.navigation, 'requests.new');
  const { t } = useTranslation();
  return (
    <RequireSession reason={t('requests.signInReason')}>
      <NewRequest {...props} />
    </RequireSession>
  );
}

function NewRequest({ navigation }: RootProps<'NewHelpRequest'>) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const phone = useStore((state) => state.session?.phone);
  const [topic, setTopic] = useState<HelpTopic>('order');
  const [orderId, setOrderId] = useState<string | undefined>();
  const [text, setText] = useState('');
  const { data: orders } = useQuery({ queryKey: ['orders', phone], queryFn: fetchOrders });
  const recent = [...(orders ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10);

  const mutation = useMutation({
    mutationFn: () => openHelpRequest({ topic, text: text.trim(), ...(orderId && { orderId }) }),
    onSuccess: async (request) => {
      await queryClient.invalidateQueries({ queryKey: ['help-requests'] });
      navigation.replace('HelpRequest', { requestId: request.id });
    },
  });
  const error = mutation.error
    ? mutation.error instanceof ApiError && mutation.error.code === 'TOO_MANY_REQUESTS'
      ? t('requests.limit')
      : mutation.error.message
    : null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={styles.intro}>{t('requests.newIntro')}</Text>
        <Text style={styles.label}>{t('requests.topicLabel')}</Text>
        <View style={styles.chips}>
          {HELP_TOPICS.map((value) => (
            <Chip key={value} label={t(`requests.topics.${value}`)} selected={topic === value} onPress={() => setTopic(value)} />
          ))}
        </View>
        {recent.length > 0 ? (
          <>
            <Text style={styles.label}>{t('requests.orderField')}</Text>
            <View style={styles.chips}>
              <Chip label={t('requests.noOrder')} selected={!orderId} onPress={() => setOrderId(undefined)} />
              {recent.map((order) => (
                <Chip
                  key={order.id}
                  label={`#${orderLabel(order.id)} · ${formatDate(order.createdAt)}`}
                  selected={orderId === order.id}
                  onPress={() => setOrderId(order.id)}
                />
              ))}
            </View>
          </>
        ) : null}
        <Text style={styles.label}>{t('requests.text')}</Text>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t('requests.placeholder')}
          placeholderTextColor={colors.muted}
          maxLength={HELP_TEXT_MAX}
          multiline
          style={styles.input}
        />
        <Text style={styles.hint}>{t('requests.textHint')}</Text>
        <Button
          label={t('requests.send')}
          icon="send-outline"
          disabled={mutation.isPending || !text.trim()}
          onPress={() => mutation.mutate()}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  intro: { fontSize: 13, color: colors.muted, marginBottom: spacing.lg, lineHeight: 19 },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    padding: spacing.md,
    minHeight: 130,
    textAlignVertical: 'top',
    color: colors.ink,
  },
  hint: { fontSize: 12, color: colors.muted, marginTop: 6, marginBottom: spacing.lg },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm },
});
