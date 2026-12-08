/** Loading package claims and identifying init template tokens. */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { UserFacingError } from "../../../src/lib/errors.js";
import { findResidualInitTokens, getInitTokenNames, loadRecipeFile } from "../../../src/lib/template/recipe.js";
import { literalClaims } from "../../helpers/claims-table.js";

const recipePath = resolve(import.meta.dirname, "../../../init-recipe.json");
const readRecipe = async (path: string) => readFileSync(path, "utf-8");

describe("getInitTokenNames", () => {
  it("extracts token names from prompts that have them", () => {
    const prompts = [
      { token: "PROJECT_NAME" },
      { config_key: "pm.mode" },
    ];
    const tokens = getInitTokenNames(prompts);
    expect(tokens).toEqual(new Set(["PROJECT_NAME"]));
  });

  it("returns empty set when no prompts have tokens", () => {
    const prompts: { token?: string }[] = [{ config_key: "pm.mode" } as { token?: string }, {}];
    expect(getInitTokenNames(prompts)).toEqual(new Set());
  });

  it("includes computed token names when provided", () => {
    const prompts = [{ token: "PROJECT_NAME" }];
    const computed = { COMPUTED_TOKEN: "description" };
    const tokens = getInitTokenNames(prompts, computed);
    expect(tokens).toEqual(new Set(["PROJECT_NAME", "COMPUTED_TOKEN"]));
  });

  it("works with computed tokens and no prompt tokens", () => {
    const prompts: { token?: string }[] = [{ config_key: "pm.mode" } as { token?: string }];
    const computed = { COMPUTED_TOKEN: "description" };
    const tokens = getInitTokenNames(prompts, computed);
    expect(tokens).toEqual(new Set(["COMPUTED_TOKEN"]));
  });
});

describe("findResidualInitTokens", () => {
  it("finds init tokens that were not substituted", () => {
    const content = "Hello {{PROJECT_NAME}}, your {{COMPONENT}} is ready";
    const initTokens = new Set(["PROJECT_NAME", "PROJECT_DESCRIPTION"]);
    const residual = findResidualInitTokens(content, initTokens);
    expect(residual).toEqual(["PROJECT_NAME"]);
  });

  it("ignores guide-text placeholders not in the allowlist", () => {
    const content = "Fill in {{COMPONENT}} and {{TEST_COMMAND}}";
    const initTokens = new Set(["PROJECT_NAME"]);
    const residual = findResidualInitTokens(content, initTokens);
    expect(residual).toEqual([]);
  });

  it("returns empty array when all init tokens are substituted", () => {
    const content = "Hello My App, everything is set up";
    const initTokens = new Set(["PROJECT_NAME"]);
    const residual = findResidualInitTokens(content, initTokens);
    expect(residual).toEqual([]);
  });

  it("deduplicates repeated residual tokens", () => {
    const content = "{{PROJECT_NAME}} is {{PROJECT_NAME}}";
    const initTokens = new Set(["PROJECT_NAME"]);
    const residual = findResidualInitTokens(content, initTokens);
    expect(residual).toEqual(["PROJECT_NAME"]);
  });
});

describe("init-recipe.json", () => {
  it("has no duplicate prompt ids", async () => {
    const { prompts } = await loadRecipeFile(recipePath, readRecipe);
    const ids = prompts.map((prompt) => prompt.id);
    expect(ids.length).toBe(new Set(ids).size);
  });

  it("declares init tokens only for prompts that produce template substitutions", async () => {
    const data = await loadRecipeFile(recipePath, readRecipe);
    const tokenPrompts = data.prompts.filter((p) => p.token);
    // Every token prompt should be a text prompt (tokens come from user input, not selection)
    for (const p of tokenPrompts) {
      expect(p.type).toBe("text");
    }
  });
});

describe("loadRecipeFile", () => {
  it("loads the shipped table and decodes its install conditions", async () => {
    const recipe = await loadRecipeFile(recipePath, readRecipe);
    expect(recipe.prompts.length).toBeGreaterThan(0);
    expect(recipe.claims.find(({ condition }) => condition !== undefined)?.condition).toEqual({
      key: "pm.mode", operator: "==", value: "external",
    });
  });

  it("names the file and the offending schema path in its refusal", async () => {
    const invalidPath = "/package/init-recipe.json";
    const { claims, prompts } = literalClaims(["guide.md"]);
    const invalid = { prompts, claims: claims.map((claim) => ({ ...claim, class: "Unknown" })) };
    await expect(loadRecipeFile(invalidPath, async () => JSON.stringify(invalid))).rejects.toMatchObject({
      code: "RECIPE_INVALID",
      why: expect.stringMatching(/\/package\/init-recipe\.json.*claims\.0\.class/u),
    });
  });

  it("throws UserFacingError with RECIPE_INVALID when file is missing", async () => {
    const readFileFn = async () => { throw new Error("ENOENT"); };
    const promise = loadRecipeFile("/nonexistent/recipe.json", readFileFn);
    await expect(promise).rejects.toBeInstanceOf(UserFacingError);
    await expect(promise).rejects.toHaveProperty("code", "RECIPE_INVALID");
  });

  it("throws UserFacingError with RECIPE_INVALID when JSON is malformed", async () => {
    const readFileFn = async () => "not valid json {{{";
    const promise = loadRecipeFile("/some/recipe.json", readFileFn);
    await expect(promise).rejects.toBeInstanceOf(UserFacingError);
    await expect(promise).rejects.toHaveProperty("code", "RECIPE_INVALID");
  });
});
