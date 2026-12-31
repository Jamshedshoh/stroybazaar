import { attemptFor, newlyDone, nextPoll, type AssistantPage, type SendAttempt } from '@stroybazaar/shared';
import { useIsFocused } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { agent, ApiError, type Availability, type CardRow, type Conversation } from '@/api/client';
import { useT } from '@/i18n';

/** "photosGone": the server no longer has the photos, so they are uploaded again with the next try. */
export type SendResult = 'sent' | 'notSent' | 'photosGone';

/** The app is open and this screen is in front. */
function useInFront() {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  return focused && active;
}

/** The chat with the assistant, as on the website: the latest one, kept up to date while the screen is in front. */
export function useAssistant(page: AssistantPage) {
  const { t, locale } = useT();
  const queries = useQueryClient();
  const inFront = useInFront();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  // The chat on the screen. An answer about another one, asked for before "New chat", is dropped.
  const current = useRef<Conversation | null>(null);
  const chosenNew = useRef(false);

  const show = useCallback(
    (next: Conversation | null) => {
      const before = current.current;
      current.current = next;
      setConversation(next);
      if (next && newlyDone(before, next).length) {
        for (const key of ['products', 'product', 'orders', 'order', 'dashboard']) void queries.invalidateQueries({ queryKey: [key] });
      }
    },
    [queries],
  );

  const explain = useCallback(
    (error: unknown) => {
      const code = error instanceof ApiError ? error.code : 'NETWORK';
      if (code === 'ASSISTANT_BUSY') return t('assistant.busy');
      if (code === 'UNAUTHORIZED') return t('assistant.signIn');
      return t(code === 'NETWORK' ? 'assistant.off.unreachable' : 'assistant.notSent');
    },
    [t],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setProblem(null);
    const shown = current.current;
    try {
      const [state, latest] = await Promise.all([agent.availability(), shown ? agent.conversation(shown.id) : chosenNew.current ? null : agent.latest()]);
      setAvailability(state);
      if (current.current?.id === shown?.id && latest && !(chosenNew.current && !shown)) show(latest);
    } catch (error) {
      setProblem(explain(error));
    } finally {
      setLoading(false);
    }
  }, [show, explain]);

  // On opening, and on coming back from another screen or app.
  useEffect(() => {
    if (inFront) void load();
  }, [inFront, load]);

  // While it answers, or a card is being saved, ask how it is getting on.
  const waiting = conversation && (conversation.working || conversation.cards.some((card) => card.status === 'saving'));
  const waitingFor = inFront && waiting ? conversation.id : null;
  useEffect(() => {
    if (!waitingFor) return;
    const startedAt = Date.now();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const again = () => {
      timer = setTimeout(async () => {
        try {
          const next = await agent.conversation(waitingFor);
          // It may have used up the day's limit: say so before the next message is written.
          const state = next.working ? null : await agent.availability().catch(() => null);
          if (!stopped && state) setAvailability(state);
          if (!stopped && current.current?.id === waitingFor) show(next);
        } catch (error) {
          // A cut connection comes back.
          if (!stopped && error instanceof ApiError && [401, 403, 404].includes(error.status)) return setProblem(explain(error));
        }
        if (!stopped) again();
      }, nextPoll(startedAt, Date.now()));
    };
    again();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waitingFor, show, explain]);

  const attempt = useRef<SendAttempt | null>(null);
  /** When it wasn't sent, what was written stays in the box. */
  const send = async (text: string, fileIds: string[]): Promise<SendResult> => {
    setProblem(null);
    const { id } = (attempt.current = attemptFor(attempt.current, text, fileIds));
    try {
      const chat = current.current ?? (await agent.start());
      current.current = chat;
      const sent = await agent.send(chat.id, { id, text, fileIds, page, locale });
      if (current.current?.id === sent.id) show(sent);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'ASSISTANT_UNAVAILABLE') {
        setAvailability({ available: false, reason: (error.details?.reason as Availability['reason']) ?? 'off', premium: error.details?.premium as Availability['premium'] });
        return 'notSent';
      }
      // Only the answer may have been lost, or the chat was written to from another device: look.
      await load();
      if (!current.current?.messages.some((message) => message.id === id)) {
        setProblem(explain(error));
        return error instanceof ApiError && error.code === 'UNKNOWN_FILE' ? 'photosGone' : 'notSent';
      }
      setProblem(null);
    }
    attempt.current = null;
    return 'sent';
  };

  const startNew = useCallback(() => {
    chosenNew.current = true;
    setProblem(null);
    show(null);
  }, [show]);

  const showCard = (card: CardRow) => {
    const chat = current.current;
    if (chat) show({ ...chat, cards: chat.cards.map((c) => (c.id === card.id ? card : c)) });
  };

  return { conversation, availability, loading, problem, load, send, startNew, showCard };
}
