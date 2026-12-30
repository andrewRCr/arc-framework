/** personal publication through the store and sync command bindings */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Command } from "commander";
import { expect, it, vi } from "vitest";
import { handleStorePersonal } from "../../src/commands/store-personal.js";
import { handleSync } from "../../src/handlers/sync.js";
import { PushResultSchema } from "../../src/lib/store/index.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { registerProjectionHooks } from "../../src/lib/store/projection/command-hooks.js";
import { projectionCommandBinding } from "../../src/lib/store/projection/engine.js";
import { projectionProcessState } from "../../src/lib/store/projection/process-state.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { writeProjectedIgnores } from "../helpers/projected-ignores.js";
import { personalFixture, personalRef, personalTimeout, selectPersonal, writeMixedBatch } from "../helpers/store/personal-publication.js";
import { seedProjection } from "../helpers/store/projection/seeded-projection.js";
import { personal, provenance } from "../helpers/store/remote-move.js";
import { success } from "../helpers/store/suite-tools.js";
import { makeCapturingSyncOutput } from "../helpers/sync-output.js";

it("asks through the command's store in a checkout with projected files", async () => {
  const h = await personalFixture();
  await writeMixedBatch(h.a.store);
  const saved = success(await h.a.store.read({ reference: personal }));
  const path = ".arc/user/andrew/shared.md";
  await writeProjectedIgnores(h.a.root, "andrew");
  await seedProjection({ store: h.a.store, checkout: h.a.root, files: [{ reference: saved.reference, path }] });
  const cli = new Command(), cwd = process.cwd(), exitCode = process.exitCode;
  const observed = vi.fn(async (message: string) => {
    expect(message).toContain(`Publish your records to ${h.origin}?`);
    expect(await readFile(join(h.a.root, path), "utf8")).toContain("Working notes.");
  });
  const { output } = makeCapturingSyncOutput();
  registerProjectionHooks(cli);
  cli.command("sync").action(async () => {
    expect(projectionProcessState().start).toMatchObject({ kind: "ready" });
    await handleSync({}, output, makeInteractionContext(), projectionCommandBinding().store, { renderer: selectPersonal("publish", observed) });
  });
  try {
    process.chdir(h.a.root);
    await cli.parseAsync(["sync"], { from: "user" });
    expect(observed).toHaveBeenCalledTimes(1);
    expect(await h.remoteTips()).toContain(personalRef);
    expect(process.exitCode ?? 0).toBe(0);
  } finally {
    process.chdir(cwd);
    process.exitCode = exitCode;
  }
}, personalTimeout);

it("records and shows keep without a publisher and requires an address for publish or --to", async () => {
  const h = await personalFixture();
  await h.a.git(["config", "remote.origin.arc-state", "off"]);
  const output: string[] = [], codes: number[] = [];
  const io = { ports: h.a.ports, write: (line: string) => { output.push(line); }, setExitCode: (code: number) => { codes.push(code); } };
  await handleStorePersonal(undefined, {}, io);
  await handleStorePersonal("keep", {}, io);
  await handleStorePersonal(undefined, {}, io);
  expect(codes).toEqual([0, 0, 0]);
  expect(output).toEqual([
    "Personal publication for andrew: unanswered.\n",
    "Personal publication for andrew: keep.\n",
    "Personal publication for andrew: keep.\n",
  ]);
  for (const input of [{ choice: "publish" }, { choice: "keep", to: h.origin }, { to: h.origin }]) {
    expect(await runStorePersonal(h.a.ports, input)).toMatchObject({ status: "refused",
      refusal: { condition: "This clone has no single state publisher to answer for.",
        remedy: { text: expect.stringContaining("arc store remote <remote> push") } } });
  }
}, personalTimeout);

it.each(["multiple", "unusable"])("keeps a personal-only push with %s push addresses", async addresses => {
  const h = await personalFixture();
  await h.a.git(["config", "remote.origin.pushurl", addresses === "multiple" ? h.origin : "address\nline"]);
  if (addresses === "multiple") await h.a.git(["config", "--add", "remote.origin.pushurl", join(h.a.root, "other.git")]);
  const refused = await runStorePersonal(h.a.ports, { choice: "publish" });
  expect(refused).toMatchObject({ status: "refused", refusal: { code: addresses === "multiple" ? "store" : "request-invalid" } });
  expect(await runStorePersonal(h.a.ports, { choice: "keep" })).toMatchObject({ status: "ok" });
  expect(await runStorePersonal(h.a.ports)).toEqual({ status: "ok", result: { identity: "andrew", answer: "keep" } });
  success(await h.a.store.write({ action: "put", reference: personal, expected: null, content: "Notes.\n", provenance }));
  const pushed = PushResultSchema.parse(success(await h.a.store.push()));
  expect(pushed.personalHeld).toEqual({ identity: "andrew", families: ["personal"], remote: "origin", reason: "keep" });
  expect(pushed.publishes).toMatchObject([{ status: "noop" }]);
  expect(await h.remoteTips()).not.toContain(personalRef);
}, personalTimeout);

it("shows several push addresses without their user names and queries", async () => {
  const h = await personalFixture();
  await h.a.git(["config", "remote.origin.pushurl", "https://me:token@example.test/repo?key=value"]);
  await h.a.git(["config", "--add", "remote.origin.pushurl", "ssh://person@second.test/repo"]);
  expect(await runStorePersonal(h.a.ports)).toMatchObject({ status: "ok", result: { answer: "unanswered" } });
  expect(await runStorePersonal(h.a.ports, { choice: "publish" })).toMatchObject({ status: "refused", refusal: { code: "store",
    refusal: { condition: "Remote origin has multiple push addresses: https://example.test/repo, ssh://second.test/repo." } } });
}, personalTimeout);
