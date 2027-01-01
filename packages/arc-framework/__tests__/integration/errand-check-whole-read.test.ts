/** what `arc errand check` prints now that it reads through the whole overlap reader */
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import type { Store } from "../../src/lib/store/contract.js";
import { createOverlapFixture, writeIn, type OverlapFixture } from "../helpers/in-flight-overlap-fixture.js";
import { addBareRemote } from "../helpers/integration.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";

const binding = vi.hoisted(() => ({ store: null as Store | null }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => binding.store ?? original.createStore(...args) };
});

const SHARED = "src/shared.ts";

/** run the command from the asking Errand's checkout, and return what it printed and its exit code */
async function check(f: OverlapFixture, ...flags: string[]): Promise<{ output: string; exitCode: typeof process.exitCode }> {
  const previousCwd = process.cwd(), previousExit = process.exitCode;
  let output = "";
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output += String(chunk); return true; });
  try {
    binding.store = f.store; process.chdir(f.asking.path); process.exitCode = undefined;
    await dispatchRegisteredCli(["--no-input", "errand", "check", "--target", SHARED, ...flags]);
    return { output, exitCode: process.exitCode };
  } finally { binding.store = null; out.mockRestore(); process.chdir(previousCwd); process.exitCode = previousExit; }
}

it("prints an overlap that only the remote copy of a branch shows, in the form it prints any other", async () => {
  const f = await createOverlapFixture();
  await addBareRemote(f.root);
  const other = await f.errand("other", { owner: "bob" }), ahead = await f.commitTo(other.branch, { [SHARED]: "changed\n" });
  await f.exec("git", ["update-ref", `refs/remotes/origin/${other.branch}`, ahead]);
  await f.exec("git", ["branch", "-f", other.branch, "main"]);
  const json = await check(f, "--json"), text = await check(f);
  expect(JSON.parse(json.output)).toEqual({ warnings: [], reachable: true,
    overlaps: [{ branch: "chore/other", workItem: "other", owner: "bob", remoteOnly: false, matchedPaths: [SHARED] }] });
  expect(text.output).toContain("chore/other (owner bob)  touches  src/shared.ts  (no worktree)");
  expect([json.exitCode, text.exitCode]).toEqual([undefined, undefined]);
});

it("prints an overlap that an index mark hides from git status", async () => {
  const f = await createOverlapFixture(), other = await f.errand("other", { held: "a checkout" });
  await f.exec("git", ["update-index", "--skip-worktree", SHARED], { cwd: other.path });
  await writeIn(other.path, SHARED, "changed\n");
  expect(JSON.parse((await check(f, "--json")).output)).toEqual({ warnings: [], reachable: true,
    overlaps: [{ branch: "chore/other", workItem: "other", owner: "test-user", worktreePath: other.path, matchedPaths: [SHARED] }] });
});

it("prints what it did before where only the whole read has a doubt", async () => {
  const f = await createOverlapFixture(), other = await f.errand("other"), missing = "1".repeat(40);
  await f.exec("git", ["pack-refs", "--all"]);
  await writeIn(f.root, `.git/refs/remotes/origin/${other.branch}`, `${missing}\n`);
  expect(await f.read([SHARED])).toMatchObject({ state: "incomplete", missing: [{ reason: "tip-unreadable", item: { workItem: "other" } }] });
  const { output, exitCode } = await check(f, "--json");
  expect(JSON.parse(output)).toEqual({ overlaps: [], warnings: [], reachable: true });
  expect(exitCode).toBeUndefined();
  await unlink(join(f.root, ".git/refs/remotes/origin", other.branch));
  expect(await f.read([SHARED])).toMatchObject({ state: "clean", items: 1 });
});
