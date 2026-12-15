/**
 * template rendering — token substitution and conditional content processing.
 *
 * pure-function core used by init (to render templates) and update (to
 * reconstruct pristine baselines from stored install config).
 */

import { evaluatePredicate, parsePredicate, type Predicate } from "./predicate.js";

/**
 * replace `{{TOKEN}}` placeholders in content with values from the provided map.
 * unknown tokens are left as-is.
 *
 * @param content - template string containing `{{TOKEN}}` placeholders
 * @param tokens - map of token names to replacement values
 * @returns rendered string with known tokens replaced
 */
export function renderTokens(
  content: string,
  tokens: Record<string, string>,
): string {
  return content.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
    return key in tokens ? (tokens[key] ?? match) : match;
  });
}

/** recognize a complete `arc:if` line with a valid predicate */
export function parseArcIfLine(line: string): Predicate | undefined {
  const predicateText = line.match(/^\s*<!--\s*arc:if\s+(\S.*)-->\s*$/s)?.[1];
  if (predicateText === undefined) return undefined;
  const parsed = parsePredicate(predicateText);
  return parsed.ok ? parsed.predicate : undefined;
}

/**
 * process `<!-- arc:if KEY == VALUE -->` and `<!-- arc:if KEY != VALUE -->`
 * blocks. keeps their contents only when the predicate matches and removes
 * directive lines. an unset config key matches `!=`. lines with invalid
 * predicates are treated as ordinary template text.
 *
 * @param content - template string with conditional directives
 * @param config - map of dotted config keys to their values (e.g., `pm.mode` → `arc-in-git`)
 * @param sourcePath - template path used in validation errors
 * @returns content with conditional blocks resolved and directive lines removed
 */
export function renderConditionals(
  content: string,
  config: Record<string, string>,
  sourcePath = "<template>",
): string {
  const lines = content.split("\n");
  const result: string[] = [];
  const includeStack: boolean[] = [];
  const openingLines: number[] = [];
  let including = true;

  for (const [index, line] of lines.entries()) {
    const predicate = parseArcIfLine(line);
    const endifMatch = line.match(/^\s*<!--\s*arc:endif\s*-->\s*$/);

    if (predicate !== undefined) {
      includeStack.push(including);
      openingLines.push(index + 1);
      if (including) {
        including = evaluatePredicate(predicate, config);
      }
      // if already excluding, nested blocks stay excluded
    } else if (endifMatch) {
      const parentIncluding = includeStack.pop();
      if (parentIncluding === undefined) {
        throw new Error(`Stray arc:endif directive at ${sourcePath}:${index + 1}`);
      }
      including = parentIncluding;
      openingLines.pop();
    } else if (including) {
      result.push(line);
    }
  }

  const unclosedLine = openingLines.at(-1);
  if (unclosedLine !== undefined) {
    throw new Error(`Unclosed arc:if directive at ${sourcePath}:${unclosedLine}`);
  }

  // collapse multiple consecutive blank lines left behind by stripped blocks,
  // and normalize trailing newlines to exactly one. template authors shouldn't
  // need to contort formatting around conditionals, and rendered output must
  // end with a single newline (MD012/MD047).
  return result.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n+$/, "\n");
}

/**
 * override specific key-value lines in an arc-config.yml template.
 *
 * matches lines of the form `key.name: value` and replaces the value
 * for keys present in the overrides map. non-matching lines pass through
 * unchanged (comments, blank lines, etc.).
 *
 * @param content - raw arc-config.yml template content
 * @param overrides - map of dotted config keys to override values
 * @returns content with matching keys overridden
 */
export function renderConfigOverrides(
  content: string,
  overrides: Record<string, string>,
): string {
  return content
    .split("\n")
    .map((line) => {
      // each line keeps its own ending, so a CRLF template's keys match too, blank values included
      const [, configKey, , ending = ""] = line.match(/^([\w.]+):[ \t]*(.*?)(\r?)$/) ?? [];
      return configKey && configKey in overrides
        ? `${configKey}: ${overrides[configKey]}${ending}`
        : line;
    })
    .join("\n");
}
