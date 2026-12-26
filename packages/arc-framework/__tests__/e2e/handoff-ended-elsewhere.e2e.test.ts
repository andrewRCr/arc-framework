/** a handoff in one clone meets a design unit that ended, or was handed off, in another */
import { readFile, writeFile } from "node:fs/promises";
import { expect, it } from "vitest";

import { git, runArcWithStdin } from "./helpers.js";
import { expectLifecycleResult, lifecycleRepository, LIFECYCLE_IDENTITY, LIFECYCLE_TIMEOUT_MS, readLifecycleMeta } from "../helpers/store-lifecycle-fixture.js";

const END = {
  archive: ["archive", "design", "--pr-url", "https://github.com/owner/repo/pull/1", "--yes"],
  abandon: ["abandon", "design", "--yes"],
} as const;

/** one active design unit, held in the first clone and already pulled into the second */
async function twoClones() {
  const h = await lifecycleRepository({ remote: true });
  const held = h.checkoutPath("design"), clone = h.checkoutPath("clone");
  expectLifecycleResult(await h.run(["start", "design", "--new"]), 0, /design/u);
  expectLifecycleResult(await h.run(["activate", "design", "--type", "feat", "--action", "Do the work"], held), 0, /design/u);
  await git(held, ["push", "-u", "origin", "HEAD"]);
  await sync(h, held);
  await git(h.repo, ["clone", h.origin, clone]);
  for (const [key, value] of [["arc.identity", LIFECYCLE_IDENTITY], ["user.name", "Test"], ["user.email", "test@example.test"]] as const) {
    await git(clone, ["config", key, value]);
  }
  expectLifecycleResult(await h.run(["store", "remote", "origin", "push"], clone), 0, /origin/u);
  await sync(h, clone);
  return { h, held, clone };
}

async function sync(h: Awaited<ReturnType<typeof lifecycleRepository>>, cwd: string): Promise<void> {
  expectLifecycleResult(await h.run(["sync", "--json"], cwd), 0, /"state"/u);
}

async function handoff(cwd: string, sessionContext: string) {
  const result = await runArcWithStdin(["handoff", "write", "-"], cwd,
    JSON.stringify({ schemaVersion: 1, sessionContext, nextAction: "Carry on." }));
  return { exitCode: result.exitCode, value: JSON.parse(result.stdout) as Record<string, unknown> };
}

/** split a command quoted in a message into arguments for the test CLI */
function quoted(output: string, pattern: RegExp): string[] {
  const command = pattern.exec(output)?.[1];
  if (command === undefined) throw new Error(`No command matching ${String(pattern)} in: ${output}`);
  return command.split(" ");
}

it.each(["archive", "abandon"] as const)("stops a handoff after another clone's %s, leaving every clone able to start work", async (ending) => {
  const { h, held, clone } = await twoClones();
  expectLifecycleResult(await h.run([...END[ending]], clone), 0, /design/u);
  await sync(h, clone);

  const stopped = await handoff(held, "Late notes.");
  expect(stopped, JSON.stringify(stopped.value)).toMatchObject({ exitCode: 1, value: { status: "refused", refusal: {
    code: "no-current-work-unit", condition: expect.stringContaining(ending === "archive" ? "is archived" : "was abandoned") } } });

  await sync(h, held);
  expectLifecycleResult(await h.run(["start", "other", "--new"]), 0, /other/u);
  h.checkoutPath("other");
  const { remedy } = stopped.value.refusal as { remedy: { text: string } };
  expectLifecycleResult(await h.run([...quoted(remedy.text, /arc (teardown \S+)\.$/u)]), 0, /design|torn|removed/iu);
}, LIFECYCLE_TIMEOUT_MS);

/** hand off in the first clone while its remote is out of reach, then publish the handoff */
async function offlineHandoff({ h, held }: Awaited<ReturnType<typeof twoClones>>, sessionContext: string) {
  await git(held, ["remote", "set-url", "origin", `${h.origin}.gone`]);
  const result = await handoff(held, sessionContext);
  await git(held, ["remote", "set-url", "origin", h.origin]);
  await sync(h, held);
  return result;
}

it.each(["keep", "change"] as const)("hands off offline, and the clash it leaves names the commands that %s the archive from any clone", async (choice) => {
  const clones = await twoClones();
  const { h, held, clone } = clones;
  expectLifecycleResult(await h.run([...END.archive], clone), 0, /design/u);
  await sync(h, clone);
  expect(await offlineHandoff(clones, "Late notes.")).toMatchObject({ exitCode: 0, value: { status: "written",
    diagnostics: [expect.stringContaining("without checking the remote")] } });
  await sync(h, clone);

  const blocked = await h.run(["start", "third", "--new"], clone);
  expect(blocked.exitCode, blocked.output).toBe(1);
  expectLifecycleResult(await h.run(quoted(blocked.output, /arc (status --conflicts [\w/-]+)/u), clone), 0, /Late notes\./u);
  if (choice === "keep") {
    expectLifecycleResult(await h.run(quoted(blocked.output, /arc (store conflict \S+ \S+ [\w-]+ --discard)/u), clone), 0, /discarded/u);
  } else {
    const shown = await h.run(["view", "meta", "--for", "design", "--path"], clone);
    const file = shown.output.split("\n").find((line) => line.trim().endsWith("meta-design.md"))?.trim();
    if (file === undefined) throw new Error(`No archived meta file in: ${shown.output}`);
    expectLifecycleResult(await h.run(["edit", file], clone), 0, /meta-design/u);
    await writeFile(file, `${await readFile(file, "utf8")}\nLate notes, kept in the archive.\n`);
    expectLifecycleResult(await h.run(quoted(blocked.output, /arc (save --resolve [\w/-]+)/u), clone), 0, /[0-9a-f]{40}/u);
  }
  await sync(h, clone);
  expectLifecycleResult(await h.run(["start", "third", "--new"], clone), 0, /third/u);
  await sync(h, held);
  const settled = await readLifecycleMeta(h.repo, "design");
  expect(settled).toMatchObject({ placement: { kind: "completed" }, conflicts: [] });
  expect((settled as { content: string }).content.includes("Late notes")).toBe(choice === "change");
}, LIFECYCLE_TIMEOUT_MS);

it.each(["in its own checkout", "with that checkout gone"])("names the commands that settle a clash between two handoffs of a live unit %s", async (where) => {
  const clones = await twoClones();
  const { h, held, clone } = clones;
  expectLifecycleResult(await h.run(["materialize", "design"], clone), 0, /design/u);
  const elsewhere = (await git(clone, ["worktree", "list", "--porcelain"])).split(/\r?\n\r?\n/u)
    .find((entry) => entry.includes("branch refs/heads/feat/design"))?.match(/^worktree (.+)$/mu)?.[1];
  if (elsewhere === undefined) throw new Error("The second clone holds no design checkout");
  expect(await handoff(elsewhere, "Notes from the second clone.")).toMatchObject({ exitCode: 0 });
  await sync(h, elsewhere);
  expect(await offlineHandoff(clones, "Notes from the first clone.")).toMatchObject({ exitCode: 0 });

  if (where === "in its own checkout") {
    const blocked = await h.run(["start", "other", "--new"]);
    expect(blocked.exitCode, blocked.output).toBe(1);
    expectLifecycleResult(await h.run(quoted(blocked.output, /arc (status --conflicts [\w/-]+)/u), held), 0, /Notes from the first clone\./u);
    expectLifecycleResult(await h.run(quoted(blocked.output, /arc (save --resolve [\w/-]+)/u), held), 0, /resolved/u);
    await sync(h, held);
    expectLifecycleResult(await h.run(["start", "other", "--new"]), 0, /other/u);
    h.checkoutPath("other");
    return;
  }
  await git(clone, ["worktree", "unlock", elsewhere]);
  await git(clone, ["worktree", "remove", "--force", elsewhere]);
  await sync(h, clone);
  const blocked = await h.run(["materialize", "design"], clone);
  expect(blocked.exitCode, blocked.output).toBe(1);
  expectLifecycleResult(await h.run(quoted(blocked.output, /arc (status --conflicts [\w/-]+)/u), clone), 0, /Notes from the first clone\./u);
  expectLifecycleResult(await h.run(quoted(blocked.output, /arc (store conflict \S+ \S+ [\w-]+ --discard)/u), clone), 0, /discarded/u);
  await sync(h, clone);
  expectLifecycleResult(await h.run(quoted(blocked.output, /arc (materialize [\w-]+)/u), clone), 0, /design/u);
  expect(await readLifecycleMeta(clone, "design")).toMatchObject({ placement: { kind: "active" }, conflicts: [] });
}, LIFECYCLE_TIMEOUT_MS);
