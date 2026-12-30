/** archive reports the receiver once as its work and cohort are published */
import { expect, it, vi } from "vitest";
import { join } from "node:path";
import { renderMetaFile } from "../../src/lib/store/kinds/meta/writers.js";
import { RecordReferenceSchema } from "../../src/lib/store/index.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { identity, projectId, provenance } from "../helpers/store/remote-move.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

it("names the remote in each failed push of a saved archive, then prints one receiver for both closing pushes", async () => {
  const h = await refSyncFixture();
  const cli = await repairCliFixture();
  const cohort = RecordReferenceSchema.parse({ kind: "cohort/document", owner: { type: "cohort", name: "group" } });
  const work = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "example" } });
  for (const [reference, content] of [[identity, JSON.stringify({ projectId })],
    [cohort, "# Cohort: group\n\n**Purpose:** Complete the shared work.\n"]] as const) {
    success(await h.a.store.write({ action: "put", reference, content, expected: null, provenance }));
  }
  const made = success(await h.a.store.write({ action: "put", reference: work, expected: null, provenance, placement: { kind: "active" },
    content: renderMetaFile("example", { state: "Active", owner: "andrew", workClass: "Light", currentWorkflow: "process-task-loop", cohort: "group" }) }));
  const sibling = success(await h.a.store.write({ action: "put", expected: null, provenance, placement: { kind: "active" },
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "sibling" } }),
    content: renderMetaFile("sibling", { state: "Active", owner: "andrew", workClass: "Light", currentWorkflow: "process-task-loop", cohort: "group" }) }));
  await h.a.git(["remote", "set-url", "origin", join(h.a.root, "missing.git")]);
  const unreachable = await repairCli(cli, ["archive", "example", "--yes", "--pr-url", "https://github.com/o/r/pull/1"], { store: h.a.store });
  expect(unreachable.exitCode).toBe(1);
  const unreached = unreachable.stdout + unreachable.stderr;
  expect(unreached).toContain("Archive persisted; completion is pending: State push to origin failed: fatal: ");
  await h.a.git(["remote", "set-url", "origin", h.origin]);
  const retry = /arc archive (\S+)/u.exec(unreached)?.[1];
  expect(retry).toBe("uid" in made.reference.owner ? made.reference.owner.uid : undefined);
  const mirror = join(h.a.root, "mirror.git");
  await h.a.exec("git", ["init", "--bare", mirror]);
  for (const address of [h.origin, mirror]) await h.a.git(["config", "--add", "remote.origin.pushurl", address]);
  const stopped = await repairCli(cli, ["archive", retry ?? ""], { store: h.a.store });
  expect(stopped.exitCode).toBe(1);
  const failure = stopped.stdout + stopped.stderr;
  expect(failure).toContain("Archive persisted; completion is pending: State push to origin failed: Remote origin has multiple push addresses:");
  expect(failure).toContain(`arc archive ${retry}`);
  const saved = success(await h.a.store.read({ reference: made.reference }));
  if (saved.placement?.kind !== "completed") throw new Error("Expected the saved archive");
  if (!sibling.version) throw new Error("Expected the sibling version");
  expect(success(await h.a.store.read({ reference: cohort })).placement?.kind).not.toBe("completed");
  success(await h.a.store.write({ action: "put", reference: sibling.reference, expected: sibling.version, provenance,
    placement: { kind: "completed", quarter: saved.placement.quarter },
    content: renderMetaFile("sibling", { state: "Shipped", owner: "andrew", workClass: "Light", cohort: "group" }) }));
  expect((await h.remote("git", ["for-each-ref", "refs/arc/"])).stdout).toBe("");
  await h.a.git(["config", "--replace-all", "remote.origin.pushurl", h.origin]);
  const push = vi.spyOn(h.a.store, "push");
  const closed = await repairCli(cli, ["archive", retry ?? ""], { store: h.a.store });
  expect(closed.exitCode ?? 0, closed.stdout + closed.stderr).toBe(0);
  expect(push).toHaveBeenCalledTimes(2);
  for (const pushed of await Promise.all(push.mock.results.map(result => result.value))) {
    expect(pushed).toMatchObject({ status: "ok", result: { destination: { remote: "origin", address: h.origin } } });
  }
  // the summary box moves a long address to its own line
  expect((closed.stdout + closed.stderr).replace(/[\s│]+/gu, " ").split("State pushed to origin (")).toHaveLength(2);
  expect(success(await h.a.store.read({ reference: made.reference })).version).toBe(saved.version);
  expect(success(await h.a.store.read({ reference: cohort })).placement?.kind).toBe("completed");
}, timeLimit("derived147790ms"));
