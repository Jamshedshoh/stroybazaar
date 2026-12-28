import type { HelpApi } from '@stroybazaar/api-client';
import { HELP_TEXT_MAX, HELP_TOPICS } from '@stroybazaar/shared';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiError, helpRequests } from '@/api/client';
import { Field, FormError } from '@/components/Field';
import { Button, Card, Chip } from '@/components/ui';
import { useOrders } from '@/hooks/useOrders';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { colors, spacing } from '@/theme';
import { shortId } from '@/utils/format';

/** Topic, one of the supplier's recent orders if it's about one, and the message. */
export default function NewHelpRequestScreen() {
  const { t, date } = useT();
  const navigation = useNavigation<Nav>();
  const queryClient = useQueryClient();
  const [topic, setTopic] = useState<HelpApi['HelpTopic']>('order');
  const [orderId, setOrderId] = useState<string | undefined>();
  const [text, setText] = useState('');
  const orders = useOrders();
  const recent = [...(orders.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10);

  const mutation = useMutation({
    mutationFn: () => helpRequests.open({ topic, text: text.trim(), ...(orderId && { orderId }) }),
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
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={styles.intro}>{t('requests.newIntro')}</Text>
        <Text style={styles.label}>{t('requests.topic')}</Text>
        <View style={styles.chips}>
          {HELP_TOPICS.map((value) => (
            <Chip key={value} label={t(`requests.topic.${value}`)} selected={topic === value} onPress={() => setTopic(value)} />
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
                  label={`#${shortId(order.id)} · ${date(order.createdAt)}`}
                  selected={orderId === order.id}
                  onPress={() => setOrderId(order.id)}
                />
              ))}
            </View>
          </>
        ) : null}
        <Field
          label={t('requests.text')}
          value={text}
          onChangeText={setText}
          placeholder={t('requests.placeholder')}
          maxLength={HELP_TEXT_MAX}
          multiline
          style={styles.input}
        />
        <Text style={styles.hint}>{t('requests.textHint')}</Text>
        <Button label={t('requests.send')} icon="send-outline" disabled={mutation.isPending || !text.trim()} onPress={() => mutation.mutate()} />
        <FormError message={error} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  intro: { fontSize: 13, color: colors.muted, marginBottom: spacing.lg, lineHeight: 19 },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  input: { minHeight: 130, textAlignVertical: 'top', paddingTop: 10 },
  hint: { fontSize: 12, color: colors.muted, marginTop: -6, marginBottom: spacing.lg },
});
