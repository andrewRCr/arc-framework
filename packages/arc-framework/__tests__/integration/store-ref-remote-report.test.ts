/** Remote-move reports disclose publication and late-push behavior before and after execution. */
import { expect, it } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createKindRegistry, createRefStore, RecordReferenceSchema, type WriteCheck } from "../../src/lib/store/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { switchFixture, personal, provenance, capturePeerState, landPreparedOldPush } from "../helpers/store/remote-move.js";
import { invokeStoreMigrate } from "../helpers/store/migrate-command.js";
import { invokeStoreRemote } from "../helpers/store/remote-command.js";
import { runStoreCreationDesignation } from "../../src/lib/store/create.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

it("discloses a prepared push landing after the final listing in both trial and completed reports", async () => {
  const h = await switchFixture();
  success(await h.b.store.pull());
  const before = await capturePeerState(h);
  const beth = createRefStore({ ...h.b.ports, identity: async () => SlugSchema.parse("beth") });
  const late = RecordReferenceSchema.parse({ ...personal, owner: { type: "person", name: "beth" }, key: "late.md" });
  success(await beth.write({ action: "put", reference: late, expected: null, content: "Prepared before the switch.\n", provenance }));
  const after = await capturePeerState(h);
  const trial = await invokeStoreMigrate(["--to", h.to, "--trial"], h.ports);
  expect(trial.status, JSON.stringify(trial)).toBe("ok");
  if (trial.status !== "ok") throw new Error("Trial refused");
  const trialNotice = trial.result.notices.map(row => row.condition).join("\n");
  expect(trialNotice).toMatch(/Teammates follow.*pointer.*code/u);
  expect(trialNotice).toMatch(/Later publication stops.*already published state is not unpublished/u);
  expect(trialNotice).toMatch(/push composed before.*after.*last listing/u);
  const moved = await invokeStoreMigrate(["--to", h.to], { ...h.ports, migrateStep: async step => {
    if (step === "remote.finish") await landPreparedOldPush(h, before, after);
  } });
  expect(moved.status, JSON.stringify(moved)).toBe("ok");
  if (moved.status !== "ok") throw new Error("Move refused");
  expect(moved.result.notices).toEqual(trial.result.notices);
  expect((await h.remote("git", ["grep", "-F", "Prepared before the switch.", "refs/arc/user/beth/personal"])).stdout).toContain("Prepared before the switch.");
  expect((await h.a.exec("git", [`--git-dir=${h.destinationDirectory}`, "for-each-ref", "--format=%(refname)", "refs/arc/user/beth/personal"])).stdout).toBe("");
  expect((await h.a.exec("git", ["for-each-ref", "--format=%(refname)", "refs/arc/tmp/migrate/move"])).stdout).toBe("");
}, timeLimit("derived65685ms"));

it("retains a landed merge's advisory condition and remedy when resuming its switch", async () => {
  const h = await switchFixture();
  success(await h.b.store.pull());
  const destination = RecordReferenceSchema.parse({ ...personal, key: "destination.md" });
  const source = RecordReferenceSchema.parse({ ...personal, key: "source.md" });
  success(await h.b.store.write({ action: "put", reference: destination, expected: null, content: "Destination merge data.\n", provenance }));
  await h.b.git(["push", "--atomic", h.destinationDirectory, "refs/arc/project/registry:refs/arc/project/registry", "refs/arc/user/andrew/personal:refs/arc/user/andrew/personal"]);
  success(await h.store.write({ action: "put", reference: source, expected: null, content: "Source merge data.\n", provenance }));
  success(await h.store.push());
  const registry = createKindRegistry(PRODUCTION_REGISTRATIONS);
  const advisory = { condition: "Inspect the combined source and destination documents.", remedy: { text: "Save the combined documents." } };
  const check: WriteCheck = async ({ reference }) => reference.key === "source.md" ? [{ rule: "combined-documents", ...advisory }] : [];
  const ports = { ...h.ports, registry: { ...registry, "personal/document": { ...registry["personal/document"], check } } };
  const trial = await invokeStoreMigrate(["--to", h.to, "--trial"], ports);
  expect(trial.status, JSON.stringify(trial)).toBe("ok");
  if (trial.status === "ok") expect(trial.result.notices).toContainEqual(expect.objectContaining({ remedy: advisory.remedy, condition: expect.stringContaining(advisory.condition) }));
  await expect(invokeStoreMigrate(["--to", h.to], { ...ports, migrateStep: async step => {
    if (step === "remote.forwarded") throw new Error("Paused merged copy");
  } })).rejects.toThrow("Paused merged copy");
  const resumed = await invokeStoreMigrate([], ports);
  expect(resumed.status, JSON.stringify(resumed)).toBe("ok");
  if (resumed.status === "ok") expect(resumed.result.notices).toContainEqual(expect.objectContaining({ remedy: advisory.remedy, condition: expect.stringContaining(advisory.condition) }));
  success(await h.store.pull());
  expect(success(await h.store.read({ reference: destination })).content).toBe("Destination merge data.\n");
  expect(success(await h.store.read({ reference: source })).content).toBe("Source merge data.\n");
}, timeLimit("derived65685ms"));

const reportRef = "refs/arc/tmp/migrate/copied/report";

it("refuses an earlier copy journal on restart and preserves every journal ref", async () => {
  const h = await switchFixture();
  const { root, git } = h.a;
  const pending = "refs/arc/tmp/migrate/pending-copy/", journalRef = `${pending}record`;
  await expect(invokeStoreMigrate(["--to", h.to], { ...h.ports, exec: async (command, args, options) => {
    const result = await h.ports.exec(command, args, options);
    if (args.includes("push") && args.includes("--atomic") && args.includes(h.destinationDirectory)) {
      throw new Error("Paused after the destination push");
    }
    return result;
  } })).rejects.toThrow("Paused after the destination push");

  const tip = (await git(["rev-parse", journalRef])).stdout.trim();
  const journal = JSON.parse((await git(["cat-file", "blob", tip])).stdout) as {
    settled: Record<string, unknown>; attempt: { report: Record<string, unknown> };
  };
  const earlierFields = { refused: [], brokenChains: [], reviewMapping: [], differingNotes: [] };
  const earlier = { ...journal, settled: { ...journal.settled, ...earlierFields },
    attempt: { ...journal.attempt, report: { ...journal.attempt.report, ...earlierFields } } };
  const oldTip = (await h.ports.execInput(["hash-object", "-w", "--stdin"], JSON.stringify(earlier), { cwd: root })).trim();
  await git(["update-ref", journalRef, oldTip, tip]);
  const journalRefs = ["for-each-ref", "--format=%(refname) %(objectname)", pending];
  const before = (await git(journalRefs)).stdout;
  expect(before).toContain(`${journalRef} ${oldTip}`);
  expect(before).toContain(`${pending}tips/`);

  await expect(invokeStoreMigrate([], h.ports)).resolves.toMatchObject({ status: "refused", refusal: {
    code: "move-report-malformed", class: "recoverable", condition: expect.stringContaining(journalRef),
    remedy: { text: "Finish the move with the build that wrote the record." },
  } });
  expect((await git(journalRefs)).stdout).toBe(before);

  await git(["update-ref", journalRef, tip, oldTip]);
  expect(await invokeStoreMigrate([], h.ports)).toMatchObject({ status: "ok", result: { move: "remote" } });
  expect((await git(journalRefs)).stdout).toBe("");
}, timeLimit("derived65685ms"));

it.each(["no-target migration", "targeted migration", "remote setting", "creation designation", "recorded remote move"] as const)(
  "refuses an unreadable retained copy report during %s and keeps its landed account once readable", async entry => {
    const h = await switchFixture();
    const { root, git } = h.a;
    if (entry === "recorded remote move") {
      await expect(invokeStoreMigrate(["--to", h.to], { ...h.ports, migrateStep: async step => {
        if (step === "remote.forwarded") throw new Error("Paused after forwarding");
      } })).rejects.toThrow("Paused after forwarding");
    }
    if (entry === "creation designation") await git(["config", "--unset", "remote.origin.arc-state"]);

    const olderReport = {
      move: "remote", refs: [{ ref: "refs/arc/project/registry", scope: "project", action: "copy" }],
      refused: [], brokenChains: [], reviewMapping: [], differingNotes: [], notices: [],
    };
    const oldTip = (await h.ports.execInput(["hash-object", "-w", "--stdin"], JSON.stringify(olderReport), { cwd: root })).trim();
    await git(["update-ref", reportRef, oldTip]);
    const run = async () => {
      if (entry === "remote setting") return (await invokeStoreRemote(["origin", "push", "--json"], { cwd: root, ports: h.ports })).result;
      if (entry === "creation designation") return runStoreCreationDesignation(h.ports);
      return invokeStoreMigrate(entry === "targeted migration" ? ["--to", h.to] : [], h.ports);
    };
    const refused = await run();
    expect(refused).toMatchObject({ status: "refused", refusal: {
      code: "move-report-malformed", class: "recoverable", condition: expect.stringContaining(reportRef),
      remedy: { text: "Finish the move with the build that wrote the report." },
    } });
    expect((await git(["rev-parse", reportRef])).stdout.trim()).toBe(oldTip);

    const notice = { condition: "A landed copy needs inspection." };
    const readable = { move: "remote", refs: olderReport.refs, notices: [notice] };
    const readableTip = (await h.ports.execInput(["hash-object", "-w", "--stdin"], JSON.stringify(readable), { cwd: root })).trim();
    await git(["update-ref", reportRef, readableTip, oldTip]);
    const resumed = await run();
    expect(resumed.status, JSON.stringify(resumed)).toBe("ok");
    const landed = { refs: expect.arrayContaining([expect.objectContaining(olderReport.refs[0])]), notices: expect.arrayContaining([notice]) };
    if (entry === "remote setting") expect(resumed).toMatchObject({ result: { report: landed } });
    else if (entry === "creation designation") expect(resumed).toMatchObject({ result: { state: "set" } });
    else expect(resumed).toMatchObject({ result: landed });
    if (entry === "targeted migration" || entry === "recorded remote move") {
      expect(resumed).toMatchObject({ result: { move: "remote" } });
      expect((await git(["for-each-ref", "--format=%(refname)", "refs/arc/tmp/migrate/move"])).stdout).toBe("");
    }
  }, timeLimit("derived65685ms"));
