import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/useStore';
import { formatDate, localize } from '@/utils/format';
import { fetchOrders, fetchSupplier, submitReview } from '@/api/client';
import { RequireSession } from '@/components/SignIn';
import { Button, Card, ErrorState, LoadingState } from '@/components/ui';
import { useScreenTitle } from '@/hooks/useScreenTitle';
import type { RootProps } from '@/navigation/types';
import { colors, radius, spacing } from '@/theme';

export default function ReviewsScreen(props: RootProps<'Reviews'>) {
  useScreenTitle(props.navigation, 'reviews.title');
  const { t } = useTranslation();
  return (
    <RequireSession reason={t('auth.reviewReason')}>
      <Reviews {...props} />
    </RequireSession>
  );
}

function Reviews({ navigation, route }: RootProps<'Reviews'>) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { supplierId, orderId } = route.params;
  const phone = useStore((state) => state.session?.phone);
  const orders = useQuery({ queryKey: ['orders', phone], queryFn: fetchOrders });
  const supplier = useQuery({ queryKey: ['supplier', supplierId], queryFn: () => fetchSupplier(supplierId) });
  const [choice, setChoice] = useState(orderId);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');

  const mutation = useMutation({
    mutationFn: (id: string) => submitReview({ supplierId, rating, comment: comment.trim(), orderId: id }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['reviews', supplierId] }),
        queryClient.invalidateQueries({ queryKey: ['supplier', supplierId] }),
        queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
        queryClient.invalidateQueries({ queryKey: ['orders'] }),
      ]);
    },
  });

  if (mutation.isSuccess) {
    return (
      <View style={styles.content}>
        <Text style={styles.label}>{t('reviews.success')}</Text>
        <Button label={t('common.ok')} onPress={() => navigation.goBack()} />
      </View>
    );
  }
  if (orders.error) return <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />;
  if (!orders.data) return <LoadingState />;
  const received = orders.data.filter((order) =>
    order.supplierId === supplierId && order.status === 'confirmed_receipt' && (!orderId || order.id === orderId)
  );
  const eligible = received.filter((order) => order.canReview);
  const selected = eligible.find((order) => order.id === choice) ?? (!choice && eligible.length === 1 ? eligible[0] : undefined);
  const reviewedAll = received.length > 0 && received.every((order) => order.hasReview);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Card>
        {supplier.data && <Text style={styles.heading}>{supplier.data.name}</Text>}
        {eligible.length === 0 ? (
          <>
            <Text style={styles.subtitle}>{t(reviewedAll ? 'reviews.allDone' : 'reviews.empty')}</Text>
            <Button label={t('orders.title')} onPress={() => navigation.navigate('Tabs', { screen: 'Orders' })} />
          </>
        ) : (
          <Text style={styles.label}>{t('reviews.choose')}</Text>
        )}
        {eligible.map((order) => (
          <Pressable
            key={order.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: order.id === selected?.id }}
            disabled={mutation.isPending}
            style={[styles.order, order.id === selected?.id && styles.selected]}
            onPress={() => {
              if (order.id === selected?.id) return;
              setChoice(order.id);
              setRating(0);
              setComment('');
              mutation.reset();
            }}
          >
            <Ionicons name={order.id === selected?.id ? 'radio-button-on' : 'radio-button-off'} size={20} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={styles.products}>{order.lines.map((line) => localize(line.productName)).join(' · ')}</Text>
              <Text style={styles.reference}>
                {t('orders.orderNumber', { id: order.id.slice(-6).toUpperCase() })} · {formatDate(order.createdAt)}
              </Text>
            </View>
          </Pressable>
        ))}
        {selected && (
          <>
            <Text style={styles.label}>{t('reviews.yourRating')}</Text>
            <View style={styles.stars}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Ionicons
                  key={star}
                  accessibilityRole="button"
                  accessibilityLabel={`${star}/5`}
                  accessibilityState={{ selected: star === rating }}
                  name={star <= rating ? 'star' : 'star-outline'}
                  size={38}
                  color={star <= rating ? '#F59E0B' : colors.line}
                  onPress={() => setRating(star)}
                  style={styles.star}
                />
              ))}
            </View>
            <Text style={styles.label}>{t('reviews.comment')}</Text>
            <TextInput
              value={comment}
              onChangeText={setComment}
              placeholder={t('reviews.commentPlaceholder')}
              placeholderTextColor={colors.muted}
              multiline
              style={styles.input}
            />
            <Text style={styles.subtitle}>{t('reviews.privacy')}</Text>
            <Button
              label={t('reviews.submit')}
              icon="send-outline"
              disabled={mutation.isPending || !rating || !comment.trim()}
              onPress={() => mutation.mutate(selected.id)}
            />
            {mutation.error ? <Text style={styles.error}>{mutation.error.message}</Text> : null}
          </>
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg },
  subtitle: { fontSize: 13, color: colors.muted, marginBottom: spacing.lg },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: spacing.sm },
  stars: { flexDirection: 'row', gap: 8, marginBottom: spacing.lg },
  star: { padding: 2 },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    padding: spacing.md,
    minHeight: 110,
    textAlignVertical: 'top',
    color: colors.ink,
    marginBottom: spacing.lg,
  },
  heading: { fontWeight: '700', fontSize: 18, color: colors.ink, marginBottom: spacing.lg },
  order: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radius.sm, borderColor: colors.line, borderWidth: 1, marginBottom: spacing.md },
  selected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  products: { fontSize: 14, color: colors.ink, fontWeight: '600' },
  reference: { fontSize: 12, color: colors.muted, marginTop: 4 },
});
