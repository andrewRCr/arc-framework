/** Fixtures for package install prompts and ownership claims. */

import { onTestFinished } from "vitest";
import { createTemplateDir, rm } from "./integration.js";
import { CANONICAL_SKILLS } from "../../src/lib/skills/index.js";
import type { z } from "zod";
import {
  InstallClaimsTableSchema,
  type InstallClaimClass,
  type InstallClaimsTable,
} from "../../src/lib/template/claims-schema.js";

type TableInput = z.input<typeof InstallClaimsTableSchema>;

/** Build a parsed table from the same input shape as the package JSON. */
export function makeClaimsTable(
  claims: TableInput["claims"],
  prompts: TableInput["prompts"] = [],
): InstallClaimsTable {
  return InstallClaimsTableSchema.parse({ claims, prompts });
}

/** Build a parsed table claiming the given paths with a shared class. */
export function literalClaims(
  paths: string[],
  classification: InstallClaimClass = "Framework",
): InstallClaimsTable {
  return makeClaimsTable(paths.map((target) => ({ target, class: classification })));
}

/** Create a real package template tree for the current test and remove it when the test ends. */
export async function createTestPackage(files: Record<string, string> = {}): Promise<string> {
  const root = await createTemplateDir(files);
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  return root;
}

/** Package sources for fixtures that also generate editor skills. */
export function canonicalSkillFixtures(): Record<string, string> {
  return Object.fromEntries(CANONICAL_SKILLS.map((name) => [
    `system/.internal/skills/${name}/SKILL.md`,
    `---\nname: ${name}\ndescription: Test skill.\n---\n\n# ${name}\n`,
  ]));
}
