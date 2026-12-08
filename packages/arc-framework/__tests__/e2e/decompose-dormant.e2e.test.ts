/** The installed CLI validates decomposition options and describes stored cuts. */
import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanupTempDir, createTempRepo, runArc, runArcNoTty } from "./helpers.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

let root: string;
useInRepoStoreForEach();
beforeEach(async () => {
  root = await createTempRepo();
  expect((await runArc(["init", "--yes", "--name", "test-project"], root)).exitCode).toBe(0);
});
afterEach(async () => { await cleanupTempDir(root); });
const authority = `sha256:${"a".repeat(64)}`;
it.each([
  { args: ["--advance-base", "cut.json"], diagnostic: "unknown option '--advance-base'" },
  { args: ["--finish", "cut.json"], diagnostic: "too many arguments for 'decompose'" },
  { args: ["--finish", "cut.json", "--apply", authority], diagnostic: "too many arguments for 'decompose'" },
])("rejects $args before dispatch", async ({ args, diagnostic }) => {
  const result = await runArcNoTty(["decompose", "origin", ...args], root);
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain(diagnostic);
  expect(result.stdout).toBe("");
});
it("explains the stored cut modes in help", async () => {
  const result = await runArcNoTty(["decompose", "--help"], root);
  expect(result.exitCode).toBe(0);
  const help = result.stdout.replace(/\s+/gu, " ");
  expect(help).toContain("--preflight");
  expect(help).toContain("--execute <cut-map> Create members and store a cut");
  expect(help).toContain("--extract <cut-map> Create members and store an extraction");
  const finishOption = result.stdout.match(/^ {2}--finish\b.*(?:\n {4,}\S.*)*/mu)?.[0].replace(/\s+/gu, " ");
  expect.soft(finishOption).toMatch(/\bpreview\b.*--finish(?=\.|\s+(?:without|on)\b)/iu);
  expect.soft(finishOption).toMatch(/--finish --apply <authority>/u);
  expect(help).toContain("--revise [cut-map] Emit a fresh map without an operand");
  expect(help).toContain("--discard Preview discarding a stored cut");
});
