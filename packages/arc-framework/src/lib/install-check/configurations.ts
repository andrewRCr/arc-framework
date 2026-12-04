/** Derive the install answers needed to exercise package conditions. */

import type { InitPromptResult } from "../../prompts/init-prompts.js";
import { needsRendering } from "../classification.js";
import type { InstallClaimsTable } from "../template/claims-schema.js";
import type { Predicate } from "../template/predicate.js";
import { parseArcIfLine } from "../template/render.js";
import type { InstallCheckDiagnostic } from "./diagnostics.js";

type PromptAnswer = InstallClaimsTable["prompts"][number]["default"];
type InstallPrompt = InstallClaimsTable["prompts"][number];
type LocatedPredicate = { path: string; predicate: Predicate };

const KEY_REMEDY =
  "Condition on a key set by a select or confirm prompt, or add such a prompt and the matching CLI answer.";

/** Names used to render the base install and detect project-dependent heading anchors. */
export const PROJECT_NAME_SAMPLES = ["closure(sample)", "closure-alternate"] as const;

/** Init prompt answers, including any additional answers declared in the table. */
export type InstallConfigurationAnswers = InitPromptResult & Record<string, PromptAnswer>;

/** A matrix of init answers or the predicate defects that prevent deriving it. */
export interface InstallConfigurationResult {
  configurations: InstallConfigurationAnswers[];
  diagnostics: InstallCheckDiagnostic[];
}

/**
 * Derive install answers from claim conditions and rendered template directives.
 * @param listing - Tracked file paths relative to the package's template root.
 * @param readContent - Return the contents of a listed source.
 */
export function deriveInstallConfigurations(
  listing: readonly string[],
  table: InstallClaimsTable,
  readContent: (path: string) => string,
): InstallConfigurationResult {
  const promptsByKey = new Map(table.prompts.map((prompt) => [prompt.config_key, prompt]));
  const toolsPrompt = table.prompts.find(({ id, type }) => id === "tools" && type === "multiselect");
  if (toolsPrompt !== undefined) promptsByKey.set("tools", toolsPrompt);

  const diagnostics: InstallCheckDiagnostic[] = [];
  const referencedPrompts = new Map<string, readonly (string | boolean)[]>();
  for (const { path, predicate } of locatedPredicates(listing, table, readContent)) {
    const prompt = promptsByKey.get(predicate.key);
    const values = promptValues(prompt);
    if (prompt === undefined || values === undefined) {
      diagnostics.push(unsupportedKey(path, predicate.key, prompt));
      continue;
    }
    if (!values.some((value) => String(value) === predicate.value)) {
      diagnostics.push(unsupportedValue(path, predicate));
    }
    referencedPrompts.set(prompt.id, values);
  }
  if (diagnostics.length > 0) return { configurations: [], diagnostics };

  const defaults = Object.fromEntries(table.prompts.map(({ id, default: answer }) => [id, answer]));
  let answers: Record<string, PromptAnswer>[] = [defaults];
  for (const [id, values] of referencedPrompts) {
    const choices = [...new Set(values)];
    answers = answers.flatMap((fixed) => choices.map((value) => ({ ...fixed, [id]: value })));
  }
  return { configurations: answers.map(initAnswers), diagnostics: [] };
}

function unsupportedValue(path: string, { key, operator, value }: Predicate): InstallCheckDiagnostic {
  return {
    code: "unsupported-condition-value",
    path,
    message: `Condition "${key} ${operator} ${value}" uses a value its key never takes.`,
    remedy: "Use one of the key's values, or drop the condition.",
  };
}

function unsupportedKey(path: string, key: string, prompt: InstallPrompt | undefined): InstallCheckDiagnostic {
  return {
    code: "unsupported-condition-key",
    path,
    message: prompt?.type === "multiselect"
      ? `Condition key "${key}" is set by a multiselect prompt.`
      : `No select or confirm prompt sets condition key "${key}".`,
    remedy: KEY_REMEDY,
  };
}

function* locatedPredicates(
  listing: readonly string[],
  table: InstallClaimsTable,
  readContent: (path: string) => string,
): Generator<LocatedPredicate> {
  for (const { target, condition } of table.claims) {
    if (condition !== undefined) yield { path: target, predicate: condition };
  }
  for (const path of listing.filter(needsRendering)) {
    for (const line of readContent(path).split("\n")) {
      const predicate = parseArcIfLine(line);
      if (predicate !== undefined) yield { path, predicate };
    }
  }
}

function promptValues(prompt: InstallPrompt | undefined): readonly (string | boolean)[] | undefined {
  if (prompt?.type === "confirm") return [true, false];
  if (prompt?.type === "select") return prompt.options;
  return undefined;
}

function initAnswers(answers: Record<string, PromptAnswer>): InstallConfigurationAnswers {
  return {
    ...answers,
    project_name: PROJECT_NAME_SAMPLES[0],
    tools: ["claude"],
    pm_mode: String(answers.pm_mode ?? "none"),
    team_mode: String(answers.team_mode ?? false) === "true",
  };
}
