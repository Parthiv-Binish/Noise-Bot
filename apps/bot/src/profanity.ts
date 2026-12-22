/**
 * Noise Bot multilingual profanity matcher.
 * Covers common English, Malayalam-script and Manglish forms. No static
 * dictionary can include every regional spelling, so moderators can extend
 * this list as community slang evolves.
 */
export const ENGLISH = [
  "fuck", "fucking", "fucked", "fucker", "fuckers", "motherfucker", "motherfuckers",
  "shit", "shitty", "bullshit", "horseshit", "dipshit", "shithead",
  "bitch", "bitches", "bitching", "bastard", "bastards", "asshole", "arsehole",
  "dick", "dickhead", "cock", "cocksucker", "pussy", " cunt", "cunts",
  "whore", "slut", "twat", "prick", "piss", "pissed", "wanker", "tosser",
  "motherless", "dumbass", "jackass", "douche", "douchebag", "bollocks",
  "nigger", "nigga", "faggot", "retard"
].map((word) => word.trim());

export const MALAYALAM = [
  "മൈര്", "മായിര്", "മൈരൻ", "മൈരന്മാർ", "പൂറ്", "പൂറി", "പൂറിമോൻ", "പൂറിമോൾ",
  "കുണ്ണ", "കുണ്ണി", "കുണ്ണമോൻ", "കൂതി", "കൂതറ", "പുണ്ട", "പുണ്ടച്ചി",
  "തായോളി", "തായൊളി", "ഊമ്പ്", "ഊമ്പി", "ഊമ്പൻ", "ഊമ്പത്തി",
  "മൂഞ്ചി", "മൂഞ്ചൻ", "കഴുവേറി", "നായിന്റെമോൻ", "പന്നി", "തെറി"
];

export const MANGLISH = [
  "myre", "myru", "maire", "mayire", "mairu", "myran", "myrane",
  "poori", "poori mon", "poorimon", "poorimol",
  "kunna", "kunnay", "kunnam", "kunna mon", "kunnamon",
  "kuthi", "koothi", "koothara", "punda", "pundachi",
  "thayoli", "thayolee", "thayoliye", "oomb", "oombi", "oomban",
  "oompathi", "moochi", "moonji", "kazhuveri", "nayinte mon",
  "nayintemon", "theettam"
];

const LEET: Record<string, string> = {
  "0": "o", "1": "i", "!": "i", "3": "e", "4": "a", "@": "a",
  "5": "s", "$": "s", "7": "t", "8": "b"
};

function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[0134578!@$]/g, (char) => LEET[char] ?? char)
    .replace(/(.)\1{2,}/gu, "$1$1")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const TERMS = [...ENGLISH, ...MALAYALAM, ...MANGLISH]
  .map(normalize)
  .filter(Boolean);

const SINGLE_WORDS = new Set(TERMS.filter((term) => !term.includes(" ")));
const PHRASES = TERMS.filter((term) => term.includes(" "))
  .sort((a, b) => b.length - a.length);

export function getBuiltinWords(): string[] { return [...ENGLISH, ...MALAYALAM, ...MANGLISH]; }

export function findProfanity(input: string, extraWords: string[] = []): string | null {
  const normalized = normalize(input);
  if (!normalized) return null;

  const extraTerms = extraWords.map(normalize).filter(Boolean);\n  for (const phrase of [...PHRASES, ...extraTerms.filter((term) => term.includes(" "))]) {
    if (normalized.includes(phrase)) return phrase;
  }

  const tokens = normalized.split(" ");
  for (const token of tokens) {
    if (SINGLE_WORDS.has(token)) return token;
  }

  // Catch attempts to evade the filter with spaces or punctuation between letters.
  const compact = normalized.replace(/\s+/g, "");
  for (const term of allSingleWords) {
    if (term.length >= 4 && compact.includes(term)) return term;
  }
  return null;
}
