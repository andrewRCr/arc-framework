/** Composite status reports identity, configuration, and active work, and carries no user section. */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanupTempDir, createTempRepo, runArc } from "./helpers.js";

let checkout: string;

beforeEach(async () => {
  checkout = await createTempRepo("arc-status-sections-");
  await mkdir(join(checkout, ".arc"));
});

afterEach(async () => {
  await cleanupTempDir(checkout);
});

it("omits a user field from composite status JSON", async () => {
  const json = await runArc(["status", "--json"], checkout);
  expect(json.exitCode, JSON.stringify(json)).toBe(0);
  const parsed = JSON.parse(json.stdout) as Record<string, unknown>;
  expect(parsed).toMatchObject({ mode: "full" });
  expect(Object.keys(parsed)).toEqual(expect.arrayContaining(["identity", "config", "active"]));
  expect(parsed).not.toHaveProperty("user");
});

it("omits a User section from composite status text", async () => {
  const text = await runArc(["status"], checkout);
  expect(text.exitCode, JSON.stringify(text)).toBe(0);
  expect(text.stdout).toMatch(/\bIdentity:/u);
  expect(text.stdout).toMatch(/\bConfig:/u);
  expect(text.stdout).toMatch(/\bActive:/u);
  expect(text.stdout).not.toMatch(/\bUser:/u);
});
