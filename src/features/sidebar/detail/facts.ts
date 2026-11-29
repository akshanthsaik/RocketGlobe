export interface Fact {
  k: string;
  v: string;
}

/** Drops absent facts, so a nullable feed field renders as nothing, not a blank. */
export const presentFacts = (facts: (Fact | null)[]): Fact[] =>
  facts.filter((fact): fact is Fact => fact !== null);
