/** remote move advice and address admission over native receivers */
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { expect, it } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { invokeStoreMigrate } from "../helpers/store/migrate-command.js";
import { invokeStoreRemote } from "../helpers/store/remote-command.js";
import { identity, personal, projectId, provenance, switchFixture } from "../helpers/store/remote-move.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { followFixture } from "../helpers/store/follow.js";
import { success } from "../helpers/store/suite-tools.js";
import { createRefStore } from "../../src/lib/store/index.js";
import { runStateLeg } from "../../src/handlers/sync-state-leg.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { makeCapturingSyncOutput } from "../helpers/sync-output.js";
import { runArcNoTty } from "../e2e/helpers.js";
import { timeLimit } from "../helpers/time-limit.js";

const timeout = timeLimit("derived147790ms");

it("checks all effective addresses when the backing pointer is also a remote name", async () => {
  const h = await switchFixture("code", "upstream");
  await h.a.exec("git", ["config", "--add", "remote.upstream.pushurl", h.destinationDirectory]);
  await h.a.exec("git", ["config", "--add", "remote.upstream.pushurl", h.origin]);
  const ports = { ...h.ports, backingRepository: async () => "upstream" };
  const refused = await invokeStoreMigrate(["--to", "backing"], ports);
  expect(refused).toMatchObject({ status: "refused", refusal: { code: "store", refusal: { code: "multiple-push-addresses",
    condition: `Remote upstream has multiple push addresses: ${h.destinationDirectory}, ${h.origin}.`,
    remedy: { argv: ["git", "remote", "get-url", "--push", "--all", "upstream"] } } } });
  expect((await h.a.exec("git", ["remote", "get-url", "--push", "--all", "upstream"])).stdout).toBe(`${h.destinationDirectory}\n${h.origin}`);
  expect((await h.a.exec("git", [`--git-dir=${h.destinationDirectory}`, "for-each-ref", "refs/arc/"])).stdout).toBe("");
}, timeout);

it("omits user information when the destination given as an address has several push addresses", async () => {
  const h = await switchFixture("code", "upstream"), target = "https://name:secret@example.invalid/state";
  for (const address of [target, "https://name:secret@second.invalid/state"]) {
    await h.a.exec("git", ["config", "--add", `remote.${target}.pushurl`, address]);
  }
  const refused = await invokeStoreMigrate(["--to", target], h.ports);
  expect(refused).toMatchObject({ status: "refused", refusal: { code: "store", refusal: { code: "multiple-push-addresses",
    condition: "Remote https://example.invalid/state has multiple push addresses: https://example.invalid/state, https://second.invalid/state." } } });
  expect(JSON.stringify(refused)).not.toMatch(/name:|secret/u);
  // Git knows no remote by the shortened address, so the remedy names no command for it
  expect(refused).toMatchObject({ refusal: { refusal: { remedy: { text: expect.stringMatching(/^Leave one push address for https:\/\/example\.invalid\/state in Git's configuration\. Then retry/u) } } } });
}, timeout);

it("omits user information when an address is given where a remote's name belongs", async () => {
  const h = await switchFixture("code", "upstream"), address = "https://name:secret@example.invalid/state";
  const conflict = await invokeStoreRemote([address, "push"], { cwd: h.a.root, ports: h.ports });
  expect(conflict.output).toBe("role-conflict: origin is the configured state publisher.\n"
    + "Run arc store migrate --to with that address to move state and its designation.\n");
  expect(conflict.result).toMatchObject({ refusal: { remedy: expect.not.objectContaining({ argv: expect.anything() }) } });
  const unknown = await invokeStoreRemote([address, "off"], { cwd: h.a.root, ports: h.ports });
  expect(unknown.output).toContain("request-invalid: Remote https://example.invalid/state is not configured.\n");
  expect(JSON.stringify([conflict, unknown])).not.toMatch(/name:|secret/u);
}, timeout);

it("asks for an address when the tracked backing repository is a remote's name", async () => {
  const h = await refSyncFixture("default"), destination = join(h.a.root, "team.git");
  await h.a.exec("git", ["init", "--bare", destination]);
  await h.a.exec("git", ["remote", "add", "team", destination]);
  let pointer = "team";
  const ports = { ...h.a.ports, backingRepository: async () => pointer };
  success(await createRefStore(ports).write({ action: "put", reference: identity, expected: null, content: JSON.stringify({ projectId }), provenance }));
  const remedy = async (): Promise<string> => {
    const outcome = await invokeStoreMigrate(["--to", "backing"], ports);
    if (outcome.status !== "refused" || outcome.refusal.code !== "store") throw new Error("The move should stop for its empty source");
    return outcome.refusal.refusal.remedy.text;
  };
  expect(await remedy()).toBe("storage.backing_repository holds the name of the remote team. Set it to that remote's address, then retry the move.");
  pointer = destination;
  expect(await remedy()).toBe("Run arc store remote 'origin' off, then arc store remote 'backing' push, then arc sync to start publishing state there.");
}, timeout);

it.each(["empty", "split addresses", "state held remotely", "no local identity", "separate layout", "different pointer", "matching pointer",
  "new backing pointer", "existing backing pointer"] as const)(
  "selects the project identity remedy for this source and destination (%s)",
  async scenario => {
    const h = await refSyncFixture(scenario === "separate layout" ? "separate" : "default");
    const destination = join(h.a.root, "team state.git");
    await h.a.exec("git", ["init", "--bare", destination]);
    await h.a.exec("git", ["remote", "add", "team", destination]);
    const backing = scenario === "new backing pointer" || scenario === "existing backing pointer";
    const matching = scenario === "matching pointer" || scenario === "existing backing pointer";
    let pointer = matching ? destination : scenario === "different pointer" ? "https://example.invalid/other" : null;
    const ports = { ...h.a.ports, backingRepository: async () => pointer };
    const store = createRefStore(ports);
    if (scenario !== "no local identity") {
      success(await store.write({ action: "put", reference: identity, expected: null, content: JSON.stringify({ projectId }), provenance }));
    }
    if (scenario === "split addresses") {
      const receiver = join(h.a.root, "push.git");
      await h.a.exec("git", ["init", "--bare", receiver]);
      await h.a.git(["config", "remote.origin.pushurl", receiver]);
    }
    if (scenario === "state held remotely") {
      success(await h.b.store.write({ action: "put", reference: personal, expected: null, content: "Remote state.\n", provenance }));
      success(await h.b.store.push());
    }
    const outcome = await invokeStoreMigrate(["--to", backing ? destination : "team"], ports);
    const start = scenario === "empty" || matching || backing;
    const publisher = backing ? "backing" : "team";
    const pointerStep = scenario === "new backing pointer" ? "Set storage.backing_repository to the requested destination. " : "";
    const expected = start
      ? `${pointerStep}Run arc store remote 'origin' off, then arc store remote '${publisher}' push${matching && !backing ? " --own-state" : ""}, then arc sync to start publishing state there.`
      : `Publish the project identity to ${h.remoteName} from a clone whose store holds it, then retry the move.`;
    expect(outcome).toMatchObject({ status: "refused", refusal: { code: "store", refusal: { code: "not-found", remedy: { text: expected } } } });
    if (!start || outcome.status !== "refused" || outcome.refusal.code !== "store") return;
    if (pointerStep) pointer = destination;
    for (const match of outcome.refusal.refusal.remedy.text.matchAll(/arc store remote '([^']+)' (off|push)( --own-state)?/gu)) {
      const args = [match[1] ?? "", match[2] ?? "", ...match[3] ? [match[3].trim()] : []];
      const changed = await invokeStoreRemote(args, { cwd: h.a.root, ports });
      expect(changed.exitCode, changed.output).toBe(0);
    }
    const system = join(h.a.root, ".arc", "system");
    await mkdir(system, { recursive: true });
    await writeFile(join(system, "arc-config.yml"), pointer === null ? "" : `storage.backing_repository: '${pointer}'\n`);
    await writeFile(join(h.a.root, ".gitignore"), ".arc/user/*/\n");
    const synced = await runArcNoTty(["--no-input", "sync"], h.a.root, { env: { ARC_IN_REPO_STORE: undefined }, timeout: timeLimit("derived65685ms") });
    expect(synced.exitCode, synced.stdout + synced.stderr).toBe(0);
    expect(synced.stdout).toContain(`State pushed to ${publisher} (${destination}).`);
    expect((await h.a.exec("git", [`--git-dir=${destination}`, "for-each-ref", "--format=%(refname)", "refs/arc/project/registry"])).stdout)
      .toBe("refs/arc/project/registry");
    expect((await h.remote("git", ["for-each-ref", "refs/arc/"])).stdout).toBe("");
  }, timeout);

it("keeps the project identity remedy when a move is recorded", async () => {
  const h = await switchFixture("code", "upstream");
  await expect(invokeStoreMigrate(["--to", "upstream"], { ...h.ports, migrateStep: async step => {
    if (step === "remote.copy") throw new Error("Pause the recorded move.");
  } })).rejects.toThrow("Pause the recorded move.");
  for (const ref of ["refs/arc/project/registry", "refs/arc/user/andrew/personal"]) {
    await h.remote("git", ["update-ref", "-d", ref]);
  }
  expect(await invokeStoreMigrate(["--to", "upstream"], h.ports)).toMatchObject({ status: "refused", refusal: { code: "store",
    refusal: { code: "not-found", remedy: { text: "Publish the project identity to origin from a clone whose store holds it, then retry the move." } } } });
}, timeout);

it("moves state with the role-conflict remedy and leaves a forwarding record", async () => {
  const h = await switchFixture("code", "upstream");
  const refused = await invokeStoreRemote(["upstream", "push"], { cwd: h.a.root, ports: h.ports });
  expect(refused.output).toBe("role-conflict: origin is the configured state publisher.\nRun arc store migrate --to upstream to move state and its designation.\n");
  const to = /arc store migrate --to (\w+)/u.exec(refused.output)?.[1];
  expect((await invokeStoreMigrate(["--to", to ?? ""], h.ports)).status).toBe("ok");
  expect((await h.remote("git", ["for-each-ref", "--format=%(refname)", "refs/arc/"])).stdout).toBe("refs/arc/project/moved");
}, timeout);

it("names the new publisher when a second clone follows and publishes local state", async () => {
  const { follower, destinationDirectory } = await followFixture();
  expect((await invokeStoreRemote(["backing", "push"], { cwd: follower.root, ports: follower.ports })).exitCode).toBe(0);
  expect(await runStorePersonal(follower.ports, { choice: "publish", to: destinationDirectory })).toMatchObject({ status: "ok" });
  const { output } = makeCapturingSyncOutput(), info: string[] = [];
  output.log.info = line => { info.push(line); };
  expect(await runStateLeg({ store: follower.store, cwd: follower.root, context: makeInteractionContext(), output })).toMatchObject({
    failed: false, state: { push: { remote: "backing", address: destinationDirectory } },
  });
  expect(info).toContain(`State pushed to backing (${destinationDirectory}).`);
}, timeout);
