// Telegram may deliver a chat's updates at the same time (several webhook connections). Handling them one at a
// time per chat keeps two quick messages from opening two requests. One help-api runs, so memory is enough.
const tails = new Map<string, Promise<unknown>>();

export function onePerChat<T>(chatId: string, task: () => Promise<T>): Promise<T> {
  const run = (tails.get(chatId) ?? Promise.resolve()).then(task, task);
  const tail = run.catch(() => undefined);
  tails.set(chatId, tail);
  void tail.then(() => {
    if (tails.get(chatId) === tail) tails.delete(chatId);
  });
  return run;
}
