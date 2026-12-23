/** the registered command answers over real refs, by ID and since a date */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { createKindRegistry } from "../../src/lib/store/registry.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { removalRecord, removeEntries, seedList } from "../helpers/store/removal-writes.js";
import { seed, success } from "../helpers/store/suite-tools.js";

async function arc(root: string, args: readonly string[]) {
  const directory = process.cwd(), exit = process.exitCode;
  let stdout = "", stderr = "";
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { stdout += String(chunk); return true; });
  const err = vi.spyOn(process.stderr, "write").mockImplementation(chunk => { stderr += String(chunk); return true; });
  try {
    process.chdir(root); process.exitCode = undefined;
    await dispatchRegisteredCli(["--no-input", ...args]);
    return { exitCode: process.exitCode ?? 0, stdout, stderr };
  } finally { out.mockRestore(); err.mockRestore(); process.chdir(directory); process.exitCode = exit; }
}

it.each(["default", "separate"] as const)("finds a removal from each list in one command (%s)", async layout => {
  vi.stubEnv("ARC_IN_REPO_STORE", "");
  onTestFinished(() => { vi.unstubAllEnvs(); });
  const f = await createRefFixture(createKindRegistry(PRODUCTION_REGISTRATIONS), layout), git = makeGitExec(f.root);
  await git("git", ["config", "arc.identity", "test-user"]);
  await mkdir(join(f.root, ".arc/system"), { recursive: true });
  await writeFile(join(f.root, ".arc/system/arc-config.yml"), "branch.base: main\nsession.remote_sync: disabled\n");
  const identity = f.reference("project-registry/identity");
  success(await f.store.write({ action: "put", reference: identity, expected: null, content: f.content(identity), provenance: { verb: "seed", lifecycleAction: "create" } }));
  const unit = await seed(f, f.reference("work-item/meta"), makeMetaFixture("work-item-one", { owner: "test-user", state: "Active" }));
  const lists = [await seedList(f, "personal/inbox", ["aaaaaaaa"]), await seedList(f, "project-inbox/inbox", ["bbbbbbbb"]), await seedList(f, "work-item/inbound", ["cccccccc"], unit)];
  for (const [index, list] of lists.entries()) await removeEntries(f, list, [removalRecord(list.reference, ["aaaaaaaa", "bbbbbbbb", "cccccccc"][index]!)]);

  const listed = await arc(f.root, ["entry", "removals", "aaaaaaaa", "bbbbbbbb", "cccccccc", "dddddddd"]);
  expect(listed.exitCode).toBe(0);
  expect(listed.stderr).not.toContain("Warning [");
  for (const [id, list] of [["aaaaaaaa", "personal"], ["bbbbbbbb", "project"], ["cccccccc", "work-item-one"]]) {
    expect(listed.stdout).toMatch(new RegExp(`^${id} Concern ${id}\n  declined on \\d{4}-\\d{2}-\\d{2} by test-user, from ${list}\n  Reason: No need for ${id}$`, "mu"));
  }
  expect(listed.stdout).toContain("dddddddd: no recorded removal was found.");

  const since = await arc(f.root, ["entry", "removals", "--since", "2026-01-01", "--json"]);
  expect(since.exitCode).toBe(0);
  const result = JSON.parse(since.stdout) as { removals: { id: string }[] };
  expect(result).toMatchObject({ mode: "entry-removals", state: "searched", notFound: [], unread: [] });
  expect(result.removals.map(({ id }) => id).sort()).toEqual(["aaaaaaaa", "bbbbbbbb", "cccccccc"]);
});
