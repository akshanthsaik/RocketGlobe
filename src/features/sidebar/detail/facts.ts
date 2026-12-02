/** A label and its value; a missing value drops the row rather than show a blank. */
export type Fact = [label: string, value: string | false | null | undefined];

export const presentFacts = (facts: Fact[]) =>
  facts.filter((fact): fact is [string, string] => Boolean(fact[1]));
