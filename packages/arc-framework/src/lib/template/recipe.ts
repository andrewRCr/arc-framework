/** Load and validate the package install claims and inspect init template tokens. */

import type { InstallResolution } from "./claims-resolution.js";
import { InstallClaimsTableSchema, type InstallClaimsTable } from "./claims-schema.js";
import { UserFacingError } from "../errors.js";

/**
 * Load and parse the init recipe JSON file.
 *
 * Wraps file read and JSON parse in error handling that produces
 * user-friendly error messages instead of raw ENOENT or SyntaxError.
 *
 * @param recipePath - Absolute path to the recipe JSON file
 * @throws UserFacingError with code 'RECIPE_INVALID' if file is missing or malformed
 */
export async function loadRecipeFile(
  recipePath: string,
  readFile: (path: string) => Promise<string>,
): Promise<InstallClaimsTable> {
  let content: string;
  try {
    content = await readFile(recipePath);
  } catch {
    throw new UserFacingError({
      code: "RECIPE_INVALID",
      whatHappened: "Could not read the init recipe file",
      why: `The file at ${recipePath} is missing or unreadable.`,
      whatToDo: "Reinstall @arc-framework/cli: npm install @arc-framework/cli",
    });
  }

  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    throw new UserFacingError({
      code: "RECIPE_INVALID",
      whatHappened: "Init recipe file is not valid JSON",
      why: `The file at ${recipePath} could not be parsed.`,
      whatToDo: "Reinstall @arc-framework/cli: npm install @arc-framework/cli",
    });
  }
  const parsed = InstallClaimsTableSchema.safeParse(data);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(({ path, message }) => `${path.join(".") || "<root>"}: ${message}`);
    throw new UserFacingError({
      code: "RECIPE_INVALID",
      whatHappened: "Init recipe file contains invalid install claims",
      why: `The file at ${recipePath} has invalid entries: ${issues.join("; ")}`,
      whatToDo: "Reinstall @arc-framework/cli: npm install @arc-framework/cli",
    });
  }

  return parsed.data;
}

/** Refuse an install whose package contains files with no uniquely deciding claim. */
export function refuseAmbiguousInstallClaims(ambiguous: InstallResolution["ambiguous"]): void {
  if (ambiguous.length === 0) return;
  throw new UserFacingError({
    code: "install.claim-ambiguous",
    whatHappened: "Ambiguous install claims are a package defect",
    why: ambiguous.map(({ path, claimIndexes }) => `"${path}" matches claims at indexes ${claimIndexes.join(", ")}`)
      .join("\n"),
    whatToDo: "Give each listed file a single literal claim in the package's claims table, then retry.",
  });
}

/**
 * Extract the set of init-time token names declared by recipe prompts
 * and computed tokens. Used as an allowlist to distinguish init tokens
 * from guide-text placeholders.
 *
 * @param prompts - Recipe prompt definitions
 * @param computedTokens - Token names computed at init time (not from prompts)
 * @returns Set of token names that should be substituted at init time
 */
export function getInitTokenNames(
  prompts: { token?: string }[],
  computedTokens?: Record<string, string>,
): Set<string> {
  const tokens = new Set<string>();
  for (const prompt of prompts) {
    if (prompt.token) {
      tokens.add(prompt.token);
    }
  }
  if (computedTokens) {
    for (const name of Object.keys(computedTokens)) {
      tokens.add(name);
    }
  }
  return tokens;
}

/**
 * Check rendered content for residual init tokens that should have been substituted.
 * Guide-text placeholders (not in the allowlist) are expected and ignored.
 *
 * @param content - Rendered content to check
 * @param initTokens - Set of token names that should have been substituted
 * @returns Array of unsubstituted init token names found in the content
 */
export function findResidualInitTokens(
  content: string,
  initTokens: Set<string>,
): string[] {
  const residual: string[] = [];
  const pattern = /\{\{(\w+)\}\}/g;
  let match;
  while ((match = pattern.exec(content)) !== null) {
    const tokenName = match[1] ?? "";
    if (initTokens.has(tokenName)) {
      residual.push(tokenName);
    }
  }
  return [...new Set(residual)];
}
