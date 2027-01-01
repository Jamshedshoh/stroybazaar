import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { endsSoon, startersFor } from '@stroybazaar/shared';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CardRow } from '@/api/client';
import { ChatPhoto } from '@/components/assistant/ChatPhoto';
import { Composer } from '@/components/assistant/Composer';
import { Notice } from '@/components/assistant/Notice';
import { OrderCard } from '@/components/assistant/OrderCard';
import { ProductCard } from '@/components/assistant/ProductCard';
import { Button } from '@/components/ui';
import { useAssistant } from '@/hooks/useAssistant';
import { useT } from '@/i18n';
import type { Nav, RootStackParamList } from '@/navigation/types';
import { colors, radius, spacing } from '@/theme';

const PRIVACY_KEY = 'stroybazaar-supplier-assistant-privacy';

/** The assistant: the website's panel as a screen that slides in from the right. */
export default function AssistantScreen() {
  const { t, date } = useT();
  const navigation = useNavigation<Nav>();
  const { page } = useRoute<RouteProp<RootStackParamList, 'Assistant'>>().params;
  const { conversation, availability, loading, problem, load, send, startNew, showCard } = useAssistant(page);
  const insets = useSafeAreaInsets();
  const [privacy, setPrivacy] = useState(true);
  const list = useRef<ScrollView>(null);

  useEffect(() => {
    AsyncStorage.getItem(PRIVACY_KEY).then((seen) => setPrivacy(seen === '1'), () => setPrivacy(false));
  }, []);

  const hasChat = !!conversation;
  useLayoutEffect(
    () =>
      navigation.setOptions({
        headerRight: () => (
          <Pressable onPress={startNew} disabled={!hasChat} accessibilityRole="button" accessibilityLabel={t('assistant.new')} hitSlop={10} style={styles.new}>
            <Ionicons name="create-outline" size={24} color={hasChat ? colors.primaryDark : colors.line} />
          </Pressable>
        ),
      }),
    [navigation, startNew, hasChat, t],
  );

  // Down to what is new, once it is laid out; opening a card's fields doesn't move the page.
  const messages = conversation?.messages ?? [];
  const cards = conversation?.cards ?? [];
  const latest = `${conversation?.id} ${messages.length} ${cards.length} ${cards.at(-1)?.status} ${conversation?.working}`;
  const scrolledFor = useRef('');
  const onSize = () => {
    if (scrolledFor.current === latest) return;
    scrolledFor.current = latest;
    list.current?.scrollToEnd({ animated: false });
  };

  const cardOf = (row: CardRow) => {
    const shared = { row, onCard: showCard, onStale: () => void load() };
    return row.card.kind === 'product' ? <ProductCard key={row.id} {...shared} card={row.card} /> : <OrderCard key={row.id} {...shared} card={row.card} />;
  };

  const premium = availability?.premium;
  const needsPass = availability?.reason === 'off' && premium?.state === 'none';
  const off = availability && !availability.available ? availability.reason : null;
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44}>
      <ScrollView ref={list} style={styles.list} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" onContentSizeChange={onSize}>
        {messages.length === 0 ? (
          <>
            {loading && !availability ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.hello}>{t('assistant.hello')}</Text>}
            {availability?.available ? (
              <View style={styles.starters}>
                {startersFor(page).map((starter) => (
                  <Button key={starter} label={t(`assistant.starter.${starter}`)} variant="outline" small onPress={() => void send(t(`assistant.starter.${starter}`), [])} />
                ))}
              </View>
            ) : null}
          </>
        ) : null}
        {messages.map((message) => (
          <View key={message.id} style={styles.turn}>
            {message.fileIds.length ? (
              <View style={styles.photos}>
                {message.fileIds.map((id) => (
                  <ChatPhoto key={id} fileId={id} style={styles.photo} label={t('assistant.photo')} />
                ))}
              </View>
            ) : null}
            {message.text ? (
              <View
                style={[styles.bubble, message.from === 'you' ? styles.mine : styles.theirs]}
                accessibilityLiveRegion={message.from === 'assistant' && message.id === messages.at(-1)?.id ? 'polite' : 'none'}
              >
                <Text style={styles.text} selectable>
                  {message.text}
                </Text>
              </View>
            ) : null}
            {cards.filter((card) => card.afterMessageId === message.id).map(cardOf)}
          </View>
        ))}
        {conversation?.working ? <Text style={styles.muted}>{t('assistant.working')}</Text> : null}
        {conversation?.failure ? <Notice tone="warning">{t(conversation.failure === 'error' ? 'assistant.failed' : `assistant.off.${conversation.failure}`)}</Notice> : null}
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        {problem ? <Notice>{problem}</Notice> : null}
        {problem && !availability && !loading ? <Button label={t('assistant.retry')} variant="outline" small onPress={() => void load()} /> : null}
        {!privacy ? (
          <View style={styles.privacy}>
            <Text style={styles.privacyText}>{t('assistant.privacy')}</Text>
            <Button
              label={t('assistant.privacyOk')}
              variant="outline"
              small
              onPress={() => {
                setPrivacy(true);
                AsyncStorage.setItem(PRIVACY_KEY, '1').catch(() => undefined);
              }}
            />
          </View>
        ) : null}
        {premium?.endsAt && (premium.state === 'trial' || premium.state === 'pass') ? (
          <Text style={endsSoon(premium.endsAt) ? styles.soon : styles.muted}>{t(premium.hasPass ? 'pass.pass' : 'pass.trial', { date: date(premium.endsAt) })}</Text>
        ) : null}
        {off ? (
          <>
            <Notice tone="warning">{t(needsPass ? 'pass.none' : premium?.limitReached ? 'pass.limitReached' : `assistant.off.${off}`)}</Notice>
            <Button label={t('assistant.byForm')} variant="outline" small onPress={() => navigation.push('ProductForm', {})} />
          </>
        ) : (
          <Composer working={!!conversation?.working} disabled={!availability} onSend={send} />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  list: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  new: { paddingHorizontal: spacing.md },
  hello: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  turn: { gap: spacing.sm },
  photos: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 },
  photo: { width: 128, height: 128, borderRadius: radius.sm, backgroundColor: colors.line },
  bubble: { maxWidth: '85%', borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primaryLight },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  text: { fontSize: 15, lineHeight: 21, color: colors.ink },
  muted: { fontSize: 13, color: colors.muted },
  soon: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
  foot: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  privacy: { backgroundColor: colors.background, borderRadius: radius.sm, padding: 10, gap: spacing.sm, alignItems: 'flex-start' },
  privacyText: { fontSize: 12, lineHeight: 17, color: colors.ink },
});
