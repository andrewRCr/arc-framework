/** Parse and evaluate key-value predicates against configuration. */

/** Comparison operators for configuration values. */
export type PredicateOperator = "==" | "!=";

/** A comparison between a configuration key and a literal value. */
export interface Predicate {
  key: string;
  operator: PredicateOperator;
  value: string;
}

/** Outcome of parsing a predicate, with a diagnostic for invalid input. */
export type PredicateParseResult =
  | { ok: true; predicate: Predicate }
  | { ok: false; error: string };

const PREDICATE_PATTERN = /^([\w.]+)\s*(==|!=)\s*(\S+)$/;

/** Parse a key, comparison operator, and single non-whitespace value. */
export function parsePredicate(text: string): PredicateParseResult {
  const [, key, operator, value] = PREDICATE_PATTERN.exec(text.trim()) ?? [];
  if (key === undefined || value === undefined || (operator !== "==" && operator !== "!=")) {
    return { ok: false, error: `Invalid predicate "${text}". Expected KEY == VALUE or KEY != VALUE.` };
  }
  return { ok: true, predicate: { key, operator, value } };
}

/** Compare exact strings, treating an unset key as unequal to every value. */
export function evaluatePredicate(
  predicate: Predicate,
  config: Record<string, string>,
): boolean {
  const matches = config[predicate.key] === predicate.value;
  return predicate.operator === "==" ? matches : !matches;
}
