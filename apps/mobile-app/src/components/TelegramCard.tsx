import { TELEGRAM_CHECK_MS, TELEGRAM_WAIT_MS } from '@stroybazaar/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { telegramDisconnect, telegramLink, telegramStatus } from '@/api/client';
import { useStore } from '@/store/useStore';
import { colors, spacing } from '@/theme';
import { formatDate } from '@/utils/format';
import { Button, Card } from './ui';

/**
 * Sign-in codes in Telegram, as on the websites: "Connect Telegram" opens the bot through a one-time link, then the
 * status is asked every 3 seconds until Start is pressed, for as long as the link works (10 minutes). Disconnecting
 * asks first. Left out while auth-api can't say. Shown only when signed in.
 */
export function TelegramCard() {
  const { t } = useTranslation();
  const language = useStore((state) => state.language);
  // Per account: the app keeps its query cache across sign-outs.
  const phone = useStore((state) => state.session?.phone);
  const key = ['telegram', phone];
  const client = useQueryClient();
  // The bot link while waiting for Start; null when not waiting.
  const [waiting, setWaiting] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const status = useQuery({
    queryKey: key,
    queryFn: telegramStatus,
    refetchInterval: waiting ? TELEGRAM_CHECK_MS : false,
  });
  const connected = status.data?.connected === true;

  useEffect(() => {
    if (waiting && connected) setWaiting(null);
  }, [waiting, connected]);
  // The link works for 10 minutes; after that only a new one helps.
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      setWaiting(null);
      setExpired(true);
    }, TELEGRAM_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  const open = (url: string) => void Linking.openURL(url).catch(() => undefined);
  const connect = useMutation({
    mutationFn: () => telegramLink(language),
    onSuccess: ({ url }) => {
      setExpired(false);
      setWaiting(url);
      open(url);
    },
  });
  const disconnect = useMutation({
    mutationFn: telegramDisconnect,
    onSuccess: (now) => {
      client.setQueryData(key, now);
      setConfirming(false);
    },
  });

  const data = status.data;
  if (!data) return null;

  let body: React.ReactNode;
  if (data.connected) {
    body = (
      <>
        <Text style={styles.hint}>
          {t('telegram.connected', { name: data.name ?? '', date: data.connectedAt ? formatDate(data.connectedAt) : '' })}
        </Text>
        {confirming ? (
          <>
            <Text style={styles.confirm}>{t('telegram.disconnectConfirm')}</Text>
            <View style={styles.row}>
              <Button label={t('telegram.disconnect')} icon="unlink-outline" small disabled={disconnect.isPending} onPress={() => disconnect.mutate()} />
              <Button label={t('telegram.cancel')} variant="outline" small disabled={disconnect.isPending} onPress={() => setConfirming(false)} />
            </View>
          </>
        ) : (
          <Button label={t('telegram.disconnect')} icon="unlink-outline" variant="outline" onPress={() => setConfirming(true)} />
        )}
      </>
    );
  } else if (waiting) {
    body = (
      <>
        <Text style={styles.hint}>{t('telegram.waiting')}</Text>
        <Button label={t('telegram.openTelegram')} icon="paper-plane-outline" variant="outline" onPress={() => open(waiting)} />
      </>
    );
  } else {
    body = (
      <>
        <Text style={styles.hint}>{t('telegram.intro')}</Text>
        {data.available ? (
          <Button label={t('telegram.connect')} icon="paper-plane-outline" disabled={connect.isPending} onPress={() => connect.mutate()} />
        ) : (
          <Text style={styles.hint}>{t('telegram.unavailable')}</Text>
        )}
        {expired ? <Text style={styles.error}>{t('telegram.expired')}</Text> : null}
      </>
    );
  }

  const error = connect.error ?? disconnect.error;
  return (
    <Card>
      <Text style={styles.title}>{t('telegram.title')}</Text>
      {body}
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm, lineHeight: 19 },
  confirm: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm, lineHeight: 19 },
});
