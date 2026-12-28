import { TELEGRAM_CHECK_MS, TELEGRAM_WAIT_MS } from '@stroybazaar/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { auth } from '@/api/client';
import { useT } from '@/i18n';
import { colors, spacing } from '@/theme';
import { FormError } from './Field';
import { Button, Card } from './ui';

const TELEGRAM = ['telegram'];

/**
 * Sign-in codes in Telegram, as on the websites: "Connect Telegram" opens the bot through a one-time link, then the
 * status is asked every 3 seconds until Start is pressed, for as long as the link works (10 minutes). Disconnecting
 * asks first. Left out while auth-api can't say.
 */
export function TelegramCard() {
  const { t, locale, date } = useT();
  const client = useQueryClient();
  // The bot link while waiting for Start; null when not waiting.
  const [waiting, setWaiting] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const status = useQuery({
    queryKey: TELEGRAM,
    queryFn: auth.telegramStatus,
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
    mutationFn: () => auth.telegramLink(locale),
    onSuccess: ({ url }) => {
      setExpired(false);
      setWaiting(url);
      open(url);
    },
  });
  const disconnect = useMutation({
    mutationFn: auth.telegramDisconnect,
    onSuccess: (now) => {
      client.setQueryData(TELEGRAM, now);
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
          {t('telegram.connected', { name: data.name ?? '', date: data.connectedAt ? date(data.connectedAt) : '' })}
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
        {expired ? <Text style={styles.warning}>{t('telegram.expired')}</Text> : null}
      </>
    );
  }

  return (
    <Card>
      <Text style={styles.title}>{t('telegram.title')}</Text>
      {body}
      <FormError message={connect.error?.message ?? disconnect.error?.message} />
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm, lineHeight: 19 },
  confirm: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: spacing.sm },
  warning: { fontSize: 13, color: colors.danger, marginTop: spacing.sm, lineHeight: 19 },
  row: { flexDirection: 'row', gap: spacing.sm },
});
