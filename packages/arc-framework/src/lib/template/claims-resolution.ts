/** Resolve package template claims and their install outputs. */

import { resolveTemplateOutputBindings } from "../layout/index.js";
import type { InstallClaim, InstallClaimClass, InstallClaimsTable } from "./claims-schema.js";
import { evaluatePredicate } from "./predicate.js";
import { refuseAmbiguousInstallClaims } from "./recipe.js";

type DecidedClaim = { kind: "decided"; claimIndex: number; claim: InstallClaim };

/** The deciding claim or the reason a path has no deciding claim. */
export type ClaimDecision =
  | DecidedClaim
  | { kind: "ambiguous"; claimIndexes: number[] }
  | { kind: "unclaimed" };

/** Template installs, their source classifications, and paths without a deciding claim. */
export interface InstallResolution {
  installed: { templatePath: string; outputPath: string; classification: InstallClaimClass }[];
  classifications: ReadonlyMap<string, InstallClaimClass>;
  unclaimed: string[];
  ambiguous: { path: string; claimIndexes: number[] }[];
}

/** Match a literal target or a segment-local wildcard pattern against a template path. */
export function matchesClaimTarget(target: string, path: string): boolean {
  if (!target.includes("*")) return target === path;
  const targetSegments = target.split("/");
  const pathSegments = path.split("/");
  if (targetSegments.length !== pathSegments.length) return false;

  return targetSegments.every((pattern, index) => {
    const segment = pathSegments[index];
    return segment !== undefined && matchesClaimSegment(pattern, segment);
  });
}

function matchesClaimSegment(pattern: string, segment: string): boolean {
  if (!pattern.includes("*")) return pattern === segment;
  if (pattern.startsWith("*") && segment.startsWith(".")) return false;

  const [prefix = "", ...literals] = pattern.split("*");
  const suffix = literals.pop() ?? "";
  if (!segment.startsWith(prefix) || !segment.endsWith(suffix)) return false;

  const suffixStart = segment.length - suffix.length;
  let offset = prefix.length;
  for (const literal of literals) {
    const match = segment.indexOf(literal, offset);
    if (match === -1) return false;
    offset = match + literal.length;
  }
  return offset <= suffixStart;
}

/** Decide which claim governs a path, giving literal targets precedence over globs. */
export function decideClaim(claims: readonly InstallClaim[], path: string): ClaimDecision {
  const literalMatches: DecidedClaim[] = [];
  const globMatches: DecidedClaim[] = [];
  for (const [claimIndex, claim] of claims.entries()) {
    if (!matchesClaimTarget(claim.target, path)) continue;
    const matches = claim.target.includes("*") ? globMatches : literalMatches;
    matches.push({ kind: "decided", claimIndex, claim });
  }
  const matches = literalMatches.length > 0 ? literalMatches : globMatches;
  if (matches.length > 1) {
    return { kind: "ambiguous", claimIndexes: matches.map(({ claimIndex }) => claimIndex) };
  }
  return matches[0] ?? { kind: "unclaimed" };
}

/**
 * Return the sorted names of claimed framework skill sources without evaluating conditions.
 *
 * @param listing - Source paths relative to the package template root.
 */
export function claimedSkillNames(table: InstallClaimsTable, listing: readonly string[]): string[] {
  const names = new Set<string>();
  for (const path of listing) {
    const name = /^system\/\.internal\/skills\/(arc-[^/]*)\/SKILL\.md$/.exec(path)?.[1];
    if (name !== undefined && decideClaim(table.claims, path).kind !== "unclaimed") {
      names.add(name);
    }
  }
  return [...names].sort();
}

/**
 * List the claimed skills for a command, refusing an ambiguous claim as install resolution does.
 *
 * @param listing - Source paths relative to the package template root.
 */
export function claimedSkillNamesForCommand(table: InstallClaimsTable, listing: readonly string[]): string[] {
  refuseAmbiguousInstallClaims(listing.flatMap((path) => {
    const decision = decideClaim(table.claims, path);
    return decision.kind === "ambiguous" ? [{ path, claimIndexes: decision.claimIndexes }] : [];
  }));
  return claimedSkillNames(table, listing);
}

/**
 * Resolve the install set and classify all template paths that have a deciding claim.
 *
 * @param listing - Source paths relative to the package template root.
 * @throws When an eligible path is unsafe or multiple eligible paths share an output.
 */
export function resolveInstallSet(
  table: InstallClaimsTable,
  listing: readonly string[],
  config: Record<string, string>,
): InstallResolution {
  const eligiblePaths: string[] = [];
  const classifications = new Map<string, InstallClaimClass>();
  const unclaimed: string[] = [];
  const ambiguous: InstallResolution["ambiguous"] = [];
  for (const templatePath of listing) {
    const decision = decideClaim(table.claims, templatePath);
    switch (decision.kind) {
      case "decided": {
        const { class: classification, condition } = decision.claim;
        classifications.set(templatePath, classification);
        if (condition === undefined || evaluatePredicate(condition, config)) {
          eligiblePaths.push(templatePath);
        }
        break;
      }
      case "unclaimed":
        unclaimed.push(templatePath);
        break;
      case "ambiguous":
        ambiguous.push({ path: templatePath, claimIndexes: decision.claimIndexes });
        break;
    }
  }
  const installed = resolveTemplateOutputBindings(eligiblePaths).map((binding) => {
    const classification = classifications.get(binding.templatePath);
    if (classification === undefined) {
      throw new Error(`Missing classification for eligible template "${binding.templatePath}"`);
    }
    return { ...binding, classification };
  });
  return { installed, classifications, unclaimed, ambiguous };
}
