/** Verify install-claims parsing, diagnostics, and schema projection. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { createRegistry } from "../../../src/lib/kernel/index.js";
import { InstallClaimsTableSchema, registerInstallClaimsSchemas } from "../../../src/lib/template/claims-schema.js";
import type { Predicate } from "../../../src/lib/template/predicate.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../helpers/schema-assertion.js";
import { resolveSchemaReference } from "../../helpers/schema-reference.js";

const literalClaim = { target: "README.md", class: "Framework" };
const textPrompt = { id: "name", type: "text", message: "Project name?" };

describe("install claims table", () => {
  it("preserves the recipe prompts and decodes and encodes claim conditions", () => {
    const recipeUrl = new URL("../../../init-recipe.json", import.meta.url);
    const recipe = JSON.parse(readFileSync(recipeUrl, "utf8")) as { prompts: unknown[] };
    const prompts = recipe.prompts;
    const glob = { target: "templates/*.md", class: "Configurable" };
    const condition: Predicate = { key: "pm.mode", operator: "!=", value: "none" };
    const table = { prompts, claims: [literalClaim, { ...glob, condition: " pm.mode!=none " }] };

    const parsed = assertSchemaAccepts(InstallClaimsTableSchema, table);
    expect(parsed).toEqual({ prompts, claims: [literalClaim, { ...glob, condition }] });
    expect(InstallClaimsTableSchema.encode(parsed)).toEqual({
      prompts,
      claims: [literalClaim, { ...glob, condition: "pm.mode != none" }],
    });
  });

  it.each([
    { label: "an unknown class", claim: { ...literalClaim, class: "Other" }, path: ["claims", 1, "class"] },
    { label: "an unknown field", claim: { ...literalClaim, extra: true }, path: ["claims", 1] },
    { label: "a missing target", claim: { class: "Scaffolded" }, path: ["claims", 1, "target"] },
  ])("refuses $label at the offending claim's index", ({ claim, path }) => {
    assertSchemaRefuses(InstallClaimsTableSchema, { prompts: [], claims: [literalClaim, claim] }, path);
  });

  it.each(["computed_tokens", ["include", "files"].join("_"), "conditions"])("refuses the recipe-only field %s", (field) => {
    assertSchemaRefuses(InstallClaimsTableSchema, { prompts: [], claims: [], [field]: [] }, []);
  });

  it.each([
    "templates/**/*.md",
    "templates/../README.md",
    "/README.md",
    "",
    "templates\\README.md",
  ])("refuses target %j at the offending claim's index", (target) => {
    assertSchemaRefuses(InstallClaimsTableSchema, {
      prompts: [],
      claims: [literalClaim, { ...literalClaim, target }],
    }, ["claims", 1, "target"]);
  });

  it("reports the predicate parser's diagnostic at the claim condition", () => {
    const input = {
      prompts: [],
      claims: [literalClaim, { ...literalClaim, condition: "pm.mode = none" }],
    };
    const result = InstallClaimsTableSchema.safeParse(input);
    const issues = result.success ? [] : result.error.issues;

    expect(issues, "expected the predicate parser's diagnostic at claims.1.condition").toMatchObject([
      {
        path: ["claims", 1, "condition"],
        message: 'Invalid predicate "pm.mode = none". Expected KEY == VALUE or KEY != VALUE.',
      },
    ]);
  });

  it("refuses a duplicate id at the later prompt", () => {
    assertSchemaRefuses(InstallClaimsTableSchema, {
      prompts: [textPrompt, { ...textPrompt, message: "Repository name?" }],
      claims: [],
    }, ["prompts", 1, "id"]);
  });

  it.each(["select", "multiselect"])("requires options at the offending %s prompt", (type) => {
    assertSchemaRefuses(InstallClaimsTableSchema, {
      prompts: [textPrompt, { id: "tools", type, message: "Choose tools" }],
      claims: [],
    }, ["prompts", 1, "options"]);
  });

  it("refuses a prompt type the installer cannot ask", () => {
    assertSchemaRefuses(InstallClaimsTableSchema, {
      prompts: [textPrompt, { id: "notice", type: "message", message: "Install summary" }],
      claims: [],
    }, ["prompts", 1, "type"]);
  });

  it("refuses unknown fields at the offending prompt", () => {
    assertSchemaRefuses(InstallClaimsTableSchema, {
      prompts: [textPrompt, { ...textPrompt, id: "other", extra: true }],
      claims: [],
    }, ["prompts", 1]);
  });

  it.each(["input", "output"] as const)("projects the registered %s schema", (io) => {
    const id = "install-claims";
    const registry = registerInstallClaimsSchemas(createRegistry());
    const bundle = registry.toJSONSchema({ io });
    const table = bundle.schemas[id];

    expect(table, `registered ${io} schema`).toMatchObject({
      $id: `urn:arc:schema:${id}`,
      type: "object",
      additionalProperties: false,
    });
    expect(registry.get(id)).toBe(InstallClaimsTableSchema);
    expect(registry.meta(id)).toStrictEqual({ id, version: 1, migrationPosture: "strict-current" });
    const claims = resolveSchemaReference(bundle, table?.properties?.claims, table);
    const claim = resolveSchemaReference(bundle, claims.items, table);
    const condition = resolveSchemaReference(bundle, claim.properties?.condition, table);
    expect(condition).toMatchObject(io === "input" ? { type: "string" } : {
      type: "object",
      additionalProperties: false,
      required: ["key", "operator", "value"],
      properties: {
        key: { type: "string" },
        operator: { enum: ["==", "!="] },
        value: { type: "string" },
      },
    });
  });
});
