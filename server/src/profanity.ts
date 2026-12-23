/**
 * Username profanity, slur, NSFW, and staff-impersonation filter.
 * Runs server-side on registration and username changes.
 */

// Safe words that contain short substrings of blocked words (e.g. "assassin", "killua", "cocktail").
const ALLOWLIST = new Set([
  'killua', 'assassin', 'assassins', 'classic', 'classics', 'class', 'grass', 'glass',
  'pass', 'bass', 'mass', 'brass', 'sass', 'compass', 'bypass', 'harass', 'embarrass',
  'cocktail', 'peacock', 'hancock', 'hitchcock', 'dickens', 'scunthorpe', 'titans', 'titan',
  'title', 'analysis', 'analyst', 'canal', 'banal', 'shisui', 'shikamaru', 'hashirama',
  'tsukuyomi', 'asuma', 'sasuke', 'sasori', 'sakura', 'sakumo', 'kushina', 'kurama',
  'naruto', 'kakashi', 'itachi', 'madara', 'obito', 'minato', 'jiraiya', 'tsunade',
  'orochimaru', 'gaara', 'neji', 'hinata', 'deidara', 'hidan', 'hiruzen', 'tobirama',
  'pain', 'akatsuki', 'shinobi', 'sharingan', 'rinnegan', 'amaterasu', 'susanoo',
  'chidori', 'rasengan', 'kamui', 'hokage', 'jutsu', 'chakra', 'kunai', 'cursedangelz',
]);

// Substring matches checked against normalized (leetspeak-decoded, separator-stripped, repeat-collapsed) text.
const SUBSTRING_BLOCKED: readonly string[] = [
  // Hard profanity
  'fuck', 'fuk', 'fck', 'fvck', 'phuck', 'motherfucker',
  'shit', 'bullshit',
  'bitch',
  'cunt', 'kunt',
  'asshole', 'arsehole',
  'pussy', 'whore', 'slut', 'bastard',
  // Hate speech & slurs
  'nigger', 'nigga', 'niga', 'nigr', 'negro',
  'chink', 'spic', 'wetback', 'kike', 'beaner', 'gook', 'raghead', 'towelhead',
  'faggot', 'fagot', 'dyke', 'tranny',
  'retard', 'retarded',
  'nazi', 'hitler', 'whitepower', 'holocaust',
  // NSFW / severe harm
  'porn', 'hentai', 'nsfw', 'dildo', 'penis', 'vagina', 'boobs', 'jizz',
  'blowjob', 'handjob', 'orgasm', 'rapist', 'pedophile', 'pedo', 'molest', 'incest',
  'suicide', 'terrorist', 'schoolshooter',
];

// Short/ambiguous words checked on token boundaries (split by _, -, digits) so normal words aren't false-flagged.
const TOKEN_BLOCKED = new Set([
  'dick', 'cock', 'twat', 'tits', 'cum', 'anal', 'rape', 'loli', 'xxx',
  'fag', 'coon', 'kkk', 'heil', 'isis', 'kys', 'stfu', 'gtfo', 'piss', 'mf',
]);

// Reserved staff/impersonation tokens (admins may bypass).
const RESERVED_TOKENS = new Set([
  'admin', 'administrator', 'moderator', 'mod', 'staff', 'developer', 'official', 'ntcgo',
]);

function decodeLeet(s: string): string {
  return s
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/9/g, 'g');
}

function collapseRepeats(s: string): string {
  // Collapse 3+ identical letters down to 1 ("fuuuuck" -> "fuck"), and also test 2+ -> 1 ("ffuucckk" -> "fuck").
  return s.replace(/(.)\1{2,}/g, '$1');
}

function collapseAllRepeats(s: string): string {
  return s.replace(/(.)\1+/g, '$1');
}

/** Live admin-managed rules from site_config 'profanity_config' (Admin Portal > Profanity). */
export interface ProfanityRules {
  extraBlocked: string[];
  extraAllowed: string[];
}

const normRule = (w: string) => decodeLeet(w.trim().toLowerCase()).replace(/[^a-z]/g, '');

export function isUsernameBlocked(
  username: string,
  opts?: { allowReserved?: boolean },
  customRules?: ProfanityRules,
): boolean {
  const lower = username.trim().toLowerCase();
  if (!lower) return true;
  const extraAllowed = (customRules?.extraAllowed ?? []).map((w) => w.trim().toLowerCase()).filter(Boolean);
  if (ALLOWLIST.has(lower) || extraAllowed.includes(lower)) return false;
  const allow = new Set([...ALLOWLIST, ...extraAllowed.map(normRule).filter((w) => w.length >= 3)]);
  const extraBlocked = (customRules?.extraBlocked ?? []).map(normRule).filter(Boolean);

  const decoded = decodeLeet(lower);
  const compact = decoded.replace(/[^a-z]/g, '');
  const compactOnce = collapseRepeats(compact);
  const compactMin = collapseAllRepeats(compact);

  // Strip allowlisted whole words before substring scanning so e.g. "DarkAssassin" or "Killua99" passes.
  let scrubbed = compact;
  for (const ok of allow) {
    if (ok.length >= 4 && scrubbed.includes(ok)) scrubbed = scrubbed.split(ok).join('');
  }
  const scrubbedOnce = collapseRepeats(scrubbed);
  const scrubbedMin = collapseAllRepeats(scrubbed);

  for (const bad of [...SUBSTRING_BLOCKED, ...extraBlocked.filter((w) => w.length > 3)]) {
    if (
      scrubbed.includes(bad) ||
      scrubbedOnce.includes(bad) ||
      scrubbedMin.includes(bad) ||
      (bad.length >= 5 && (compact.includes(bad) || compactOnce.includes(bad) || compactMin.includes(bad)))
    ) {
      return true;
    }
  }

  // Token-level check (split on _, -, or digit runs)
  const rawTokens = lower.split(/[_\-\d]+/).filter(Boolean);
  const leetTokens = decoded.split(/[_\-]+/).filter(Boolean);
  const allTokens = new Set<string>([
    ...rawTokens,
    ...rawTokens.map(collapseRepeats),
    ...rawTokens.map(collapseAllRepeats),
    ...leetTokens,
    ...leetTokens.map(collapseRepeats),
    ...leetTokens.map(collapseAllRepeats),
  ]);

  for (const tok of allTokens) {
    if (allow.has(tok)) continue;
    if (TOKEN_BLOCKED.has(tok)) return true;
    if (!opts?.allowReserved && RESERVED_TOKENS.has(tok)) return true;
  }

  // Also check exact full-string reserved match (e.g. "ntcgo_dev", "official_admin")
  if (!opts?.allowReserved) {
    for (const res of RESERVED_TOKENS) {
      if (compact === res) return true;
    }
  }

  // Short custom blocked words (<= 3 letters) only match whole tokens, like TOKEN_BLOCKED.
  for (const bad of extraBlocked) {
    if (bad.length <= 3 && allTokens.has(bad) && !allow.has(bad)) return true;
  }

  return false;
}

export const BUILT_IN_BLOCKED_COUNT = SUBSTRING_BLOCKED.length + TOKEN_BLOCKED.size + RESERVED_TOKENS.size;

