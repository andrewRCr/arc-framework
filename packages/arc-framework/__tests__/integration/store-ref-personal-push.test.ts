/** publication answers, mixed batches and repair commands against real receivers */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { expect, it } from "vitest";
import { handleStorePersonal } from "../../src/commands/store-personal.js";
import { createStoreCommandPorts } from "../../src/commands/store-ports.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { createRefStore, PushResultSchema, RecordReferenceSchema } from "../../src/lib/store/index.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { personalFixture, claimRef, personalRef, personalTimeout, writeMixedBatch } from "../helpers/store/personal-publication.js";
import { identity, personal, projectId, provenance } from "../helpers/store/remote-move.js";
import { success } from "../helpers/store/suite-tools.js";

it.each(["default", "separate"] as const)("publishes project changes and holds personal families in the %s layout", async layout => {
  const h = await personalFixture(layout);
  await writeMixedBatch(h.a.store);
  const held = PushResultSchema.parse(success(await h.a.store.push()));
  expect(held.personalHeld).toEqual({ identity: "andrew", remote: h.remoteName, address: h.origin, families: ["personal", "claims"], reason: "unanswered" });
  expect(held.publishes.find(row => row.status === "pushed")?.families).toEqual(["project-registry"]);
  expect(held.publishes.flatMap(row => row.families)).not.toContain("personal");
  expect(held.publishes.flatMap(row => row.families)).not.toContain("claims");
  expect(await h.remoteTips()).toBe("refs/arc/project/registry");

  expect(await runStorePersonal(h.a.ports, { choice: "publish", to: h.origin })).toMatchObject({ status: "ok" });
  const published = success(await h.a.store.push());
  expect(published.personalHeld).toBeUndefined();
  expect(published.publishes.find(row => row.status === "pushed")?.families).toEqual(["personal", "claims"]);
  expect(await h.remoteTips()).toContain(personalRef);
  expect(await h.remoteTips()).toContain(claimRef);
  expect(success(await h.a.store.push()).personalHeld).toBeUndefined();
}, personalTimeout);

it("binds publish to the effective push address and keeps a clone-wide keep answer", async () => {
  const h = await personalFixture();
  const other = join(h.a.root, "other.git");
  await h.a.git(["init", "--bare", other]);
  await writeMixedBatch(h.a.store);
  expect(await runStorePersonal(h.a.ports, { choice: "publish", to: h.origin })).toMatchObject({ status: "ok" });
  await h.a.git(["remote", "set-url", "--push", h.remoteName, other]);
  expect(await runStorePersonal(h.a.ports, { choice: "keep", to: h.origin })).toMatchObject({ status: "refused",
    refusal: { condition: `The state push address is now ${other}. The answer was not saved.` } });
  expect(success(await h.a.store.push()).personalHeld).toMatchObject({ reason: "unanswered", address: other });
  expect(await runStorePersonal(h.a.ports, { choice: "keep", to: other })).toMatchObject({ status: "ok" });
  await h.a.git(["remote", "set-url", "--push", h.remoteName, h.origin]);
  expect(success(await h.a.store.push()).personalHeld).toEqual({ reason: "keep", identity: "andrew", remote: "origin", families: ["personal", "claims"] });
  expect(await h.remoteTips()).toBe("refs/arc/project/registry");
}, personalTimeout);

it("records simultaneous answers for two identities in one clone", async () => {
  const h = await personalFixture();
  const bethPorts = { ...h.a.ports, identity: async () => SlugSchema.parse("beth") };
  const beth = createRefStore(bethPorts);
  const bethDoc = RecordReferenceSchema.parse({ ...personal, owner: { type: "person", name: "beth" } });
  success(await h.a.store.write({ action: "put", reference: personal, expected: null, content: "Andrew's notes.\n", provenance }));
  success(await beth.write({ action: "put", reference: bethDoc, expected: null, content: "Beth's notes.\n", provenance }));
  expect(await runStorePersonal(h.a.ports, { choice: "publish", to: h.origin })).toMatchObject({ status: "ok" });
  expect(success(await beth.push()).personalHeld).toMatchObject({ identity: "beth", reason: "unanswered" });
  const answers = await Promise.all([
    runStorePersonal(h.a.ports, { choice: "keep", to: h.origin }),
    runStorePersonal(bethPorts, { choice: "publish", to: h.origin }),
  ]);
  expect(answers).toMatchObject([{ status: "ok", result: { answer: "keep" } }, { status: "ok", result: { answer: "publish" } }]);
  expect(success(await h.a.store.push()).personalHeld).toMatchObject({ identity: "andrew", reason: "keep" });
  expect(success(await beth.push()).personalHeld).toBeUndefined();
  expect(await h.remoteTips()).toBe("refs/arc/user/beth/personal");
}, personalTimeout);

it("shares answers across worktrees with the same resolved relative address", async () => {
  const h = await personalFixture();
  const worktree = join(dirname(h.a.root), "linked");
  const operand = relative(h.a.root, h.origin);
  await h.a.git(["remote", "set-url", "origin", operand]);
  await h.a.git(["worktree", "add", "--detach", worktree]);
  const linked = createStoreCommandPorts(worktree), store = createRefStore(linked);
  expect(await runStorePersonal(linked, { choice: "publish", to: operand })).toMatchObject({ status: "ok", result: { address: h.origin } });
  await writeMixedBatch(h.a.store);
  expect(success(await store.push()).personalHeld).toBeUndefined();
  expect(await h.remoteTips()).toContain(personalRef);

  const nested = join(h.a.root, "checkouts", "nested"), localReceiver = join(h.a.root, "checkouts", "origin");
  await mkdir(dirname(nested), { recursive: true });
  await h.a.git(["init", "--bare", localReceiver]);
  await h.a.git(["worktree", "add", "--detach", nested]);
  const record = success(await h.a.store.read({ reference: personal }));
  success(await h.a.store.write({ action: "put", reference: personal, expected: record.version, content: "Another note.\n", provenance }));
  const another = createRefStore(createStoreCommandPorts(nested));
  expect(success(await another.push()).personalHeld).toMatchObject({ address: localReceiver, reason: "unanswered" });
}, personalTimeout);

it("holds a rewritten personal ref while publishing project state and offers Keep ours with publish", async () => {
  const h = await personalFixture();
  success(await h.b.store.write({ action: "put", reference: personal, expected: null, content: "Shared note.\n", provenance }));
  success(await h.b.store.push());
  success(await h.a.store.pull());
  const original = success(await h.a.store.read({ reference: personal }));
  success(await h.a.store.write({ action: "put", reference: personal, expected: original.version, content: "Local note.\n", provenance }));
  const tree = (await h.b.git(["rev-parse", `${personalRef}^{tree}`])).stdout.trim();
  const rewritten = (await h.b.git(["commit-tree", tree, "-m", "Rewrite personal state"])).stdout.trim();
  await h.b.git(["push", "--force", "origin", `${rewritten}:${personalRef}`]);
  success(await h.a.store.write({ action: "put", reference: identity, expected: null, content: JSON.stringify({ projectId }), provenance }));
  const held = success(await h.a.store.push());
  expect(held.personalHeld).toMatchObject({ reason: "unanswered", families: ["personal"] });
  expect(held.publishes).toContainEqual(expect.objectContaining({ status: "pushed", families: ["project-registry"] }));
  expect(held.pulls.flatMap(pull => pull.notices).find(notice => notice.kind === "history-diverged")?.remedy.text).not.toContain("Keep ours");
  expect((await h.remote("git", ["rev-parse", personalRef])).stdout.trim()).toBe(rewritten);
  expect(await runStorePersonal(h.a.ports, { choice: "publish", to: h.origin })).toMatchObject({ status: "ok" });
  const compared = success(await h.a.store.pull());
  expect(compared.pulls.flatMap(pull => pull.notices).find(notice => notice.kind === "history-diverged")?.remedy.text).toContain("Keep ours");
}, personalTimeout);

it("keeps a held personal ref outside the publication lock set", async () => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  const release = await h.a.ports.lock(personalRef);
  try {
    const store = createRefStore({ ...h.a.ports, lock: (ref, wait) => h.a.ports.lock(ref, ref === personalRef ? 0 : wait) });
    const held = success(await store.push());
    expect(held.personalHeld).toMatchObject({ reason: "unanswered" });
    expect(await h.remoteTips()).toBe("refs/arc/project/registry");
  } finally { await release(); }
}, personalTimeout);

it("shows the current address and records an explicit answer through store personal", async () => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  const output: string[] = [], codes: number[] = [];
  const io = { ports: h.a.ports, write: (line: string) => { output.push(line); }, setExitCode: (code: number) => { codes.push(code); } };
  await handleStorePersonal(undefined, {}, io);
  await handleStorePersonal("publish", { to: h.origin }, io);
  expect(codes).toEqual([0, 0]);
  expect(output).toEqual([
    `Personal publication for andrew to origin (${h.origin}): unanswered.\n`,
    `Personal publication for andrew to origin (${h.origin}): publish.\n`,
  ]);
  expect(await h.remoteTips()).toBe("");
  expect(success(await h.a.store.push()).personalHeld).toBeUndefined();
}, personalTimeout);

it("rereads an answer at send admission and retries with the current decision", async () => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  expect(await runStorePersonal(h.a.ports, { choice: "publish", to: h.origin })).toMatchObject({ status: "ok" });
  let addresses = 0;
  const store = createRefStore({ ...h.a.ports, exec: async (...args) => {
    const result = await h.a.ports.exec(...args);
    if (args[1].includes("get-url") && args[1].includes("--push") && ++addresses === 2) {
      expect(await runStorePersonal(h.a.ports, { choice: "keep", to: h.origin })).toMatchObject({ status: "ok" });
    }
    return result;
  } });
  const pushed = success(await store.push());
  expect(pushed.personalHeld).toMatchObject({ reason: "keep", families: ["personal", "claims"] });
  expect(pushed.publishes).toContainEqual(expect.objectContaining({ status: "pushed", retryCount: 1 }));
  expect(await h.remoteTips()).toBe("refs/arc/project/registry");
}, personalTimeout);

it("still names the held records when the receiver declines the project changes", async () => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  await writeFile(join(h.origin, "hooks", "pre-receive"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const pushed = PushResultSchema.parse(success(await h.a.store.push()));
  expect(pushed.publishes).toMatchObject([{ status: "failed", failure: { code: "refused" } }]);
  expect(pushed.publishes[0]?.families).not.toEqual(expect.arrayContaining(["personal"]));
  expect(pushed.publishes[0]?.families).not.toEqual(expect.arrayContaining(["claims"]));
  expect(pushed.personalHeld).toEqual({ identity: "andrew", remote: h.remoteName, address: h.origin, families: ["personal", "claims"], reason: "unanswered" });
}, personalTimeout);

it("accepts only branch refs as code carry", async () => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  const pushed = success(await h.a.store.push({ carry: { ref: personalRef } }));
  expect(pushed.carry).toEqual({ ref: personalRef, status: "refused", reason: "not-a-branch", message: "A carried code ref must be under refs/heads/." });
  expect(await h.remoteTips()).toBe("refs/arc/project/registry");
}, personalTimeout);
