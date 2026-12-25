export interface CardTextEntry {
  name: string;
  /** Positional translations matching card.skills[i].text.en */
  skills?: string[];
  supportName?: string;
  supportText?: string;
  /** Jump Festa '27 ruleset overrides when skill or support text differs from GenCon '26 */
  jf27?: {
    skills?: string[];
    supportText?: string;
  };
}

export interface CardLocalePack {
  cards: Record<string, CardTextEntry>;
  labels: Record<string, string>;
  timings: Record<string, string>;
  traits: Record<string, string>;
}
