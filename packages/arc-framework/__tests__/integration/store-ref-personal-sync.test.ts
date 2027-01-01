/** interactive questions and the sync text and JSON publication notice */

import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { handleSync } from "../../src/handlers/sync.js";
import { runStateLeg } from "../../src/handlers/sync-state-leg.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { personalAnswerPath } from "../../src/lib/store/personal-answer.js";
import { createRefStore } from "../../src/lib/store/index.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { makeCapturingSyncOutput } from "../helpers/sync-output.js";
import { claimRef, personalFixture, personalRef, personalTimeout, selectPersonal, writeMixedBatch } from "../helpers/store/personal-publication.js";

it.each(["publish", "keep", "not-now"] as const)("asks after comparing and applies %s", async choice => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  const { output } = makeCapturingSyncOutput(), prompted: string[] = [];
  const renderer = selectPersonal(choice, async message => {
    prompted.push(message);
    expect(message).toBe(`Publish your records to ${h.origin}? This sends your inbox, working memory, notes, queue, approvals and claims, including earlier versions and deleted entries. ARC couldn't tell who can read what you publish there.`);
  });
  const result = await runStateLeg({ store: h.a.store, cwd: h.a.root, context: makeInteractionContext(), output }, { renderer });
  expect(result.failed).toBe(false);
  expect(prompted).toHaveLength(1);
  if (choice === "publish") {
    expect(await h.remoteTips()).toContain(personalRef);
    expect(result.state.push.personalHeld).toBeUndefined();
  } else {
    expect(await h.remoteTips()).not.toContain(personalRef);
    expect(result.state.push.personalHeld?.reason).toBe(choice === "keep" ? "keep" : "unanswered");
  }
  expect(await runStorePersonal(h.a.ports)).toMatchObject({ status: "ok", result: { answer: choice === "not-now" ? "unanswered" : choice } });
}, personalTimeout);

it("adds only the identity's own refs to one listing before it asks", async () => {
  const h = await personalFixture(), listings: { args: readonly string[]; rows: string[] }[] = [];
  await writeMixedBatch(h.a.store);
  const store = createRefStore({ ...h.a.ports, exec: async (...args) => {
    const result = await h.a.ports.exec(...args);
    if (args[1][0] === "for-each-ref") listings.push({ args: args[1], rows: result.stdout.split(/\r?\n/u).filter(Boolean) });
    return result;
  } });
  let asked = 0;
  const renderer = selectPersonal("not-now", async () => { asked = listings.length; });
  await runStateLeg({ store, cwd: h.a.root, context: makeInteractionContext(), output: makeCapturingSyncOutput().output }, { renderer });
  expect(asked).toBeGreaterThan(0);
  const before = listings.slice(0, asked);
  // the listing of every held ref reads names alone, as it does for a sync that can't ask
  expect(before.find(({ args }) => args.includes("refs/arc/history/work/"))?.args[1]).toBe("--format=%(refname)");
  const own = before.filter(({ args }) => args.includes(personalRef) && args.includes("refs/arc-remotes/origin/"));
  expect(own).toHaveLength(1);
  expect(own[0]?.rows.map(row => row.split(" ")[0]).filter(ref => !ref?.startsWith("refs/arc-remotes/origin/"))).toEqual([claimRef, personalRef]);
}, personalTimeout);

it("asks on the sync following a designation made after the pull", async () => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  await h.a.git(["config", "--unset", "remote.origin.arc-state"]);
  const { output } = makeCapturingSyncOutput();
  const input = { store: h.a.store, cwd: h.a.root, context: makeInteractionContext(), output };
  let questions = 0;
  const renderer = selectPersonal("publish", async () => { questions++; });
  const first = await runStateLeg(input, { renderer: {
    ...renderer, select: async (_context, question) => {
      const chosen = question.options.find(candidate => candidate.value === "push");
      if (!chosen) throw new Error("Expected the designation choices");
      return { kind: "answered", value: chosen.value };
    },
  }, execute: async () => { await h.a.git(["config", "remote.origin.arc-state", "push"]); return { status: "ok" }; } });
  expect(first.state.push.personalHeld?.reason).toBe("unanswered");
  expect(questions).toBe(0);
  expect((await runStateLeg(input, { renderer })).state.push.personalHeld).toBeUndefined();
  expect(questions).toBe(1);
  expect((await runStateLeg(input, { renderer })).state.push.personalHeld).toBeUndefined();
  expect(questions).toBe(1);
}, personalTimeout);

it("checks the address again after the personal question", async () => {
  const h = await personalFixture();
  const other = join(h.a.root, "another.git");
  await h.a.git(["init", "--bare", other]);
  await writeMixedBatch(h.a.store);
  const { output, stderr } = makeCapturingSyncOutput();
  const renderer = selectPersonal("publish", async () => { await h.a.git(["remote", "set-url", "--push", "origin", other]); });
  const result = await runStateLeg({ store: h.a.store, cwd: h.a.root, context: makeInteractionContext(), output }, { renderer });
  expect(result).toMatchObject({ failed: false, state: { push: { personalHeld: { address: other, reason: "unanswered" } } } });
  expect(stderr).toContain(`warn: The state push address is now ${other}. The answer was not saved. Run arc store personal to see the current address, then answer for that address.`);
  expect(await runStorePersonal(h.a.ports)).toMatchObject({ status: "ok", result: { answer: "unanswered" } });
  expect((await h.a.exec("git", [`--git-dir=${other}`, "for-each-ref", "--format=%(refname)", "refs/arc/"])).stdout).toBe("refs/arc/project/registry");
}, personalTimeout);

it.each(["publish", "keep"] as const)("goes on with project state when the %s answer can't be saved", async choice => {
  const h = await personalFixture(), path = personalAnswerPath(h.commonDir, SlugSchema.parse("andrew"));
  await writeMixedBatch(h.a.store);
  await mkdir(path, { recursive: true });
  const { output, stderr } = makeCapturingSyncOutput();
  const result = await runStateLeg({ store: h.a.store, cwd: h.a.root, context: makeInteractionContext(), output }, { renderer: selectPersonal(choice) });
  expect(result).toMatchObject({ failed: false, state: { push: { result: "success", personalHeld: { reason: "unanswered" } } } });
  const saved = `Make ${path} a file ARC can write, then answer again.`;
  expect(stderr.filter(line => line.startsWith("warn: The answer was not saved: ") && line.endsWith(saved))).toHaveLength(1);
  expect(await h.remoteTips()).toBe("refs/arc/project/registry");
  expect(await runStorePersonal(h.a.ports, { choice: "keep" })).toMatchObject({ status: "refused", refusal: { remedy: { text: saved } } });
}, personalTimeout);

it.each(["publish", "keep"] as const)("goes on when the identity stops being valid before the %s answer", async choice => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  const { output, stderr } = makeCapturingSyncOutput();
  const input = { store: h.a.store, cwd: h.a.root, context: makeInteractionContext(), output };
  const result = await runStateLeg(input, { renderer: selectPersonal(choice, async () => { await h.a.git(["config", "arc.identity", "New Name"]); }) });
  expect(stderr.filter(line => line.startsWith("warn: The answer was not saved: "))).toHaveLength(1);
  expect(result).toMatchObject({ failed: true, state: { push: { action: "push", result: "failed" } } });
  expect(await h.remoteTips()).toBe("");
  await h.a.git(["config", "arc.identity", "andrew"]);
  const next = await runStateLeg(input, { renderer: selectPersonal("not-now") });
  expect(next).toMatchObject({ failed: false, state: { push: { result: "success", personalHeld: { reason: "unanswered" } } } });
}, personalTimeout);

it("reports the hold in non-interactive text, JSON and the summary with exit zero", async () => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  const { output, stderr } = makeCapturingSyncOutput();
  const cwd = process.cwd(), exitCode = process.exitCode;
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const note = `andrew's own records (inbox, working memory, notes, queue, approvals and claims) were not sent to origin (${h.origin}). This clone has no answer yet about publishing them there. ARC couldn't tell who can read what you publish there. To choose, run arc store personal publish --to '${h.origin}' or arc store personal keep --to '${h.origin}'.`;
  const renderer = selectPersonal("publish", async () => { throw new Error("Unexpected personal question"); });
  try {
    process.chdir(h.a.root);
    await handleSync({}, { ...output, jsonMode: false }, makeInteractionContext({ noInput: true }), h.a.store, { renderer });
    expect(stderr).toContain(`warn: ${note}`);
    expect(process.exitCode ?? 0).toBe(0);
    stderr.length = 0;
    await handleSync({ json: true }, output, makeInteractionContext({ machineReadable: true }), h.a.store, { renderer });
    expect(JSON.parse(stdout.mock.calls.map(([chunk]) => String(chunk)).join(""))).toMatchObject({
      exitCode: 0, state: { push: { personalHeld: { identity: "andrew", reason: "unanswered", address: h.origin,
        families: ["personal", "claims"], remote: "origin" } } }, recommendedSummaryLine: expect.stringContaining(note),
    });
    expect(stderr).toContain(`warn: ${note}`);
    stdout.mockClear();
    stderr.length = 0;
    const info = vi.fn();
    expect(await runStorePersonal(h.a.ports, { choice: "keep" })).toMatchObject({ status: "ok" });
    await handleSync({ json: true }, { ...output, log: { ...output.log, info } }, makeInteractionContext({ machineReadable: true }), h.a.store, { renderer });
    expect(info).toHaveBeenCalledWith("Kept andrew's own record changes in this clone.");
    expect(stderr.join("\n")).not.toContain("andrew's own record");
    const kept = JSON.parse(stdout.mock.calls.map(([chunk]) => String(chunk)).join(""));
    expect(kept).toMatchObject({ exitCode: 0, state: { push: { personalHeld: { identity: "andrew", reason: "keep",
      families: ["personal", "claims"], remote: "origin" } } } });
    expect(kept.state.push.personalHeld).not.toHaveProperty("address");
    expect(kept.recommendedSummaryLine ?? "").not.toContain("andrew's own record");
  } finally {
    stdout.mockRestore();
    process.chdir(cwd);
    process.exitCode = exitCode;
  }
}, personalTimeout);
