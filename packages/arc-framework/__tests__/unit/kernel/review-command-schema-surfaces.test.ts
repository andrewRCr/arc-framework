import { expect, it } from "vitest";

import { foldKernelSchemaClosure, projectKernelSchemas } from "../../../src/lib/kernel/schema/generate.js";
import { visitJsonSchemas } from "../../../src/lib/kernel/schema/visit.js";
import { CoreRoutingReasonSchema } from "../../../src/scripts/review-gate/policy/routing-schema.js";
import { SESSION_ENVELOPE_SCHEMA_IDS } from "../../../src/lib/session-envelope/registry.js";
import { createProductionSchemaRegistry } from "../../../src/production-schema-registry.js";

const storedRoutingReasons = new Set([
  "frontline-inactive", "frontline-policy-skip", "frontline-policy-offer", "frontline-policy-attempt",
  "invocation-force", "invocation-skip", "source-invocation", "source-developer", "source-project", "source-unbound",
]);

// These results embed the stored integration boundary.
const temporarilyTolerantResults = new Set([
  "derived-locus-frame",
  "recovery-audit-report",
  "review-pre-publication-envelope",
  "review-status-result",
  "session-init-envelope",
  "active-session-init",
  "session-recover-envelope",
]);

function namesFrontline(value: string): boolean {
  return /frontline|coderabbit-cli/iu.test(value);
}

function collectNames(value: unknown, path: string, findings: Set<string>): void {
  if (typeof value === "string" && namesFrontline(value)) {
    findings.add(`${path} = ${JSON.stringify(value)}`);
  } else if (Array.isArray(value)) {
    for (const item of value) collectNames(item, path, findings);
  } else if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (key !== "frontlineActive" && namesFrontline(key)) findings.add(`${path} key ${key}`);
      collectNames(child, `${path}.${key}`, findings);
    }
  }
}

function schemaPath(value: unknown, schema: object, path: string): string | undefined {
  if (value === schema) return path;
  if (typeof value !== "object" || value === null) return undefined;
  for (const [key, child] of Object.entries(value)) {
    const match = schemaPath(child, schema, `${path}.${key}`);
    if (match !== undefined) return match;
  }
  return undefined;
}

function commandSchemaFindings(io: "input" | "output", ids: readonly string[]): string[] {
  const bundle = projectKernelSchemas(io, createProductionSchemaRegistry());
  const findings = new Set<string>();
  for (const id of ids) {
    const root = foldKernelSchemaClosure(bundle, id);
    visitJsonSchemas(root, schema => {
      const names = new Set<string>();
      for (const key of Object.keys(schema.properties ?? {})) {
        if (key !== "frontlineActive" && namesFrontline(key)) names.add(`property ${key}`);
      }
      const reasons = schema.enum;
      const isRoutingReason = Array.isArray(reasons)
        && reasons.length === CoreRoutingReasonSchema.options.length
        && reasons.every((reason, index) => reason === CoreRoutingReasonSchema.options[index]);
      const literals = isRoutingReason ? reasons.filter(reason => !storedRoutingReasons.has(String(reason))) : reasons;
      collectNames(literals, "enum", names);
      collectNames(schema.const, "const", names);
      collectNames(schema.default, "default", names);
      if (names.size === 0) return;
      const path = schemaPath(root, schema, id);
      for (const name of names) findings.add(`${path}: ${name}`);
    });
  }
  return [...findings].sort();
}

it("keeps frontline keys and literals out of registered command results", () => {
  const sessionIds = new Set<string>(Object.values(SESSION_ENVELOPE_SCHEMA_IDS));
  const ids = createProductionSchemaRegistry().ids().filter(id =>
    (/-(envelope|result)$/u.test(id) || sessionIds.has(id)) && !temporarilyTolerantResults.has(id));

  expect(ids).toContain("review-resolve-envelope");
  expect(commandSchemaFindings("output", ids)).toEqual([]);
});

it("keeps frontline keys and literals out of registered command requests", () => {
  const registry = createProductionSchemaRegistry();
  const ids = registry.ids().filter(id => registry.meta(id)?.authored === "request");

  expect(ids).toContain("review-respond-request");
  expect(ids).toContain("cut-map");
  expect(commandSchemaFindings("input", ids)).toEqual([]);
});
