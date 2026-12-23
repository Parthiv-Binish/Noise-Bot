const blockedTerms = [
  // English
  "fuck","fucking","fucker","motherfucker","shit","bullshit","bitch","bastard","asshole","arsehole","dick","dickhead","pussy","cunt","whore","slut","sonofabitch","jackass","dumbass","dipshit","prick","twat","wanker","bollocks","damn","crap","retard",
  // Hindi / Hinglish
  "भोसड़ी","भोसड़ीके","भोसड़ीवाले","चूत","चूतिया","चूतिये","चूतियाप","मादरचोद","मादरचोद","बहनचोद","भेनचोद","गांड","गांडू","लंड","लौड़ा","लवड़ा","झांट","हरामी","कमीना","कुत्ता","रंडी","साला","साली","बकचोद",
  "bhosdi","bhosdike","bhosdiwale","bhosada","chutiya","chutiye","chutiyapa","madarchod","madarch0d","behenchod","bhenchod","gaand","gandu","gaandfat","lund","lauda","lawda","jhant","harami","kamina","kaminey","randi","bakchod","bakchodi","saala","saali","bsdk","bkl","mc","bc","mkc","bkc",
  // Malayalam script
  "പൂറ്","പൂറി","പൂറൻ","പൂറിമോൻ","മൈര്","മൈരൻ","മൈരത്തി","തായോളി","തായോളി","കുണ്ണ","കുണ്ണപ്പി","കുണ്ണമോൻ","കൂതി","കൂതറ","പുണ്ട","പുണ്ടച്ചി","പുണ്ടൻ","തെറി",
  // Malayalam transliteration / Manglish
  "myre","myru","myiran","myran","myr","p0ori","poori","poorimon","puran","puranmone","kunna","kunnamon","kunnappi","koothi","koothara","punda","pundachi","pundan","thayoli","thayole","thayolii","thendi","thevidichi","thevidiya","olakka","mandan","mandi","pottan","pottathi","naari","naariyoli","ayye","patti","pattiye",
  // Tamil
  "தேவிடியா","தேவடியா","புண்டை","ஓத்தா","ஒத்தா","சுன்னி","புண்ட","thevidiya","thevdiya","otha","otha dei","sunni","sunniya","pundai","otha pundamavane","mayiru","mayiru",
  // Telugu
  "దెంగేయ్","దెంగుడు","లంజ","పూకు","కొజ్జా","ముండా","దొంగ","dengey","dengeyra","lanja","puku","kojja","modda","modda gallu",
  // Common abusive / discriminatory insults (filter can be extended by admins)
  "idiot","moron","imbecile","loser","trash","scum","stfu","gtfo"
];

function normalize(value: string): string {
  return value.normalize("NFKC").toLowerCase()
    .replace(/[0@]/g, (c) => c === "0" ? "o" : "a")
    .replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/\$/g, "s")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim().replace(/\s+/g, " ");
}

const normalizedTerms = [...new Set(blockedTerms.map(normalize).filter(Boolean))];

export function findBlockedTerm(message: string, customTerms: string[] = []): string | null {
  const normalized = normalize(message);
  if (!normalized) return null;
  const tokens = normalized.split(" ");
  const candidates = new Set<string>([normalized]);
  for (let i = 0; i < tokens.length; i++) {
    for (let size = 1; size <= 4 && i + size <= tokens.length; size++) {
      candidates.add(tokens.slice(i, i + size).join(" "));
    }
  }
  const allTerms = [...normalizedTerms, ...customTerms.map(normalize).filter(Boolean)];
  for (const term of allTerms) {
    if (candidates.has(term)) return term;
    // Also catch punctuation/spacing inserted inside a word (e.g. f.u.c.k).
    const compact = term.replace(/\s/g, "");
    if (compact.length >= 4 && normalized.replace(/\s/g, "").includes(compact)) return term;
  }
  return null;
}

export const BUILTIN_BADWORD_COUNT = normalizedTerms.length;
export function getBuiltinBlockedWords(): string[] { return [...blockedTerms]; }
