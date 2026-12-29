// Finding products by what a buyer types: any language and word order, forgiving small typos.

/** A product's words: its name, and everything else it can be found by. */
export type SearchDoc = { id: string; name: string[]; other: string[] };

const LETTERS: Record<string, string> = { ғ: "г", ҳ: "х", қ: "к", ӯ: "у", ӣ: "и", ҷ: "ч", ё: "е" };
/** Latin letters that look like Cyrillic ones: a grade is typed either way ("M400", "М400"). */
const LOOKALIKES: Record<string, string> = { a: "а", b: "в", c: "с", e: "е", h: "н", k: "к", m: "м", o: "о", p: "р", t: "т", x: "х" };

const HAS_DIGIT = /\p{N}/u;

/** Lower case, with the Tajik letters and ё written as the Russian letters people type instead. */
export const foldText = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[ғҳқӯӣҷё]/g, (letter) => LETTERS[letter]!);

const rawWords = (text: string): string[] => foldText(text).match(/[\p{L}\p{N}]+/gu) ?? [];
const foldGrade = (word: string) => (HAS_DIGIT.test(word) ? word.replace(/[abcehkmoptx]/g, (letter) => LOOKALIKES[letter]!) : word);

type Words = {
  words: string[];
  /** Neighbours run together where one has a digit, as people type them: "12 мм" as "12мм", "ПФ-115" as "пф115". */
  joined: string[];
};

function wordsOf(texts: string[]): Words {
  const result: Words = { words: [], joined: [] };
  for (const text of texts) {
    const raw = rawWords(text);
    result.words.push(...raw.map(foldGrade));
    for (let i = 1; i < raw.length; i++) {
      const pair = raw[i - 1]! + raw[i]!;
      if (HAS_DIGIT.test(pair)) result.joined.push(foldGrade(pair));
    }
  }
  return result;
}

/** Edits (a letter added, dropped, changed, or two neighbours swapped) that turn `a` into `b`. */
function editDistance(a: string, b: string): number {
  let beforeLast: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, beforeLast[j - 2]! + 1);
      row.push(cost);
    }
    beforeLast = last;
    last = row;
  }
  return last[b.length]!;
}

/** A grade or size ("М400", "12") must be right; a longer word may have more typos. */
const typosAllowed = (word: string) => (HAS_DIGIT.test(word) || word.length < 4 ? 0 : word.length < 8 ? 1 : 2);

/** How well a typed word fits a product's word: 4 the same, 3 its start, 2 inside it, 1 a typo, 0 not at all. */
function fit(typed: string, word: string): number {
  if (word === typed) return 4;
  if (word.startsWith(typed)) return 3;
  if (word.includes(typed)) return 2;
  const allowed = typosAllowed(typed);
  if (!allowed || HAS_DIGIT.test(word) || word.length < typed.length - allowed) return 0;
  // The word's start too, so a typo is forgiven while the word is still being typed.
  return Math.min(editDistance(typed, word), editDistance(typed, word.slice(0, typed.length))) <= allowed ? 1 : 0;
}

/** The best fit of a typed word. Joined words count only whole or from their start, so "2мм" isn't "12 мм". */
const bestFit = (typed: string, { words, joined }: Words) =>
  Math.max(0, ...words.map((word) => fit(typed, word)), ...joined.map((word) => (word === typed ? 4 : word.startsWith(typed) ? 3 : 0)));

/** The ids of the products every typed word fits, best first. */
export function rankProducts(query: string, docs: SearchDoc[], limit = 8): string[] {
  const typed = [...new Set(rawWords(query).map(foldGrade))].slice(0, 10);
  if (!typed.length) return [];

  const hits: { id: string; score: number; length: number }[] = [];
  for (const doc of docs) {
    const name = wordsOf(doc.name);
    const other = wordsOf(doc.other);
    let score = 0;
    for (const word of typed) {
      const inName = bestFit(word, name);
      const elsewhere = inName > 1 ? 0 : bestFit(word, other);
      // Right in the name (6 to 8), then right elsewhere (3 to 5), then a typo in the name (2) or elsewhere (1).
      const points = inName > 1 ? inName + 4 : elsewhere > 1 ? elsewhere + 1 : inName ? 2 : elsewhere;
      if (!points) {
        score = 0;
        break;
      }
      score += points;
    }
    if (score) hits.push({ id: doc.id, score, length: Math.min(...doc.name.filter(Boolean).map((n) => n.length)) });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.length - b.length || (a.id < b.id ? -1 : 1))
    .slice(0, limit)
    .map((hit) => hit.id);
}
