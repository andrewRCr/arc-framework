/** state publication selects one effective address in its invoking checkout */
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { expect, it, vi } from "vitest";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { handleSync } from "../../src/handlers/sync.js";
import { runStateLeg } from "../../src/handlers/sync-state-leg.js";
import { createRefStore } from "../../src/lib/store/index.js";
import { makeCommit } from "../helpers/integration.js";
import { makeCapturingSyncOutput } from "../helpers/sync-output.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { refPublicationFixture } from "../helpers/store/ref-sync.js";
import { personal, provenance } from "../helpers/store/remote-move.js";
import { success } from "../helpers/store/suite-tools.js";
import { invokeStoreRemote } from "../helpers/store/remote-command.js";
import { timeLimit } from "../helpers/time-limit.js";

const ref = "refs/arc/user/andrew/personal";
const record = { action: "put", reference: personal, expected: null, content: "Pending publication.\n", provenance } as const;
const timeout = timeLimit("derived147790ms");

it.each(["origin", "backing", "secondary", "worktree"] as const)("requires one push address for %s and retries pending state", async kind => {
  const { publisher, name, origin, mirror, remote, configure } = await refPublicationFixture(kind);
  const write = success(await publisher.store.write(record));
  const key = `remote.${name}.pushurl`, extra = kind === "worktree" ? ["--worktree"] : [];
  await configure(["config", "--add", key, origin]);
  await configure(["config", ...extra, "--add", key, mirror]);
  const { output, stderr } = makeCapturingSyncOutput();
  const input = { store: publisher.store, cwd: publisher.root, context: makeInteractionContext(), output };
  const stopped = await runStateLeg(input);
  expect(stopped).toMatchObject({ failed: true, state: { push: { result: "failed", remote: name } } });
  expect(stderr.join("\n")).toContain(`State push to ${name} failed: Remote ${name} has multiple push addresses: ${origin}, ${mirror}.`);
  expect(stderr.join("\n").match(/get-url --push --all/gu)).toHaveLength(1);
  const command = stderr.join("\n").match(/confirm it with git (.+?)\. Then/u)?.[1];
  expect(command).toBe(`${publisher.gitDir && kind === "backing" ? `'--git-dir=${publisher.gitDir}' ` : ""}remote get-url --push --all ${name}`);
  const words = [...(command ?? "").matchAll(/'([^']*)'|([^ ]+)/gu)].map(match => match[1] ?? match[2] ?? "");
  expect((await publisher.exec("git", words)).stdout).toBe(`${origin}\n${mirror}`);
  expect((await remote("git", ["for-each-ref", ref])).stdout).toBe("");
  expect((await publisher.exec("git", [`--git-dir=${mirror}`, "for-each-ref", ref])).stdout).toBe("");
  expect(success(await publisher.store.read({ reference: personal })).version).toBe(write.version);
  await configure(["config", ...extra, "--unset-all", key]);
  if (kind !== "worktree") await configure(["config", "--add", key, origin]);
  const notes: string[] = [];
  output.log.info = line => { notes.push(line); };
  expect(await runStateLeg(input)).toMatchObject({ failed: false, state: { push: { result: "success", remote: name, address: origin } } });
  expect(await runStateLeg(input)).toMatchObject({ failed: false, state: { push: { result: "noop", remote: name } } });
  expect(notes).toEqual([`State pushed to ${name} (${origin}).`, `No state changes to publish to ${name}.`]);
  const local = kind === "worktree" ? await publisher.exec("git", ["rev-parse", ref]) : await publisher.git(["rev-parse", ref]);
  expect((await remote("git", ["rev-parse", ref])).stdout).toBe(local.stdout);
}, timeout);

it("publishes to its push address when Git lists it twice", async () => {
  const { publisher, configure, name, mirror, remote } = await refPublicationFixture("origin");
  for (const address of [mirror, mirror]) await configure(["config", "--add", "remote.origin.pushurl", address]);
  expect(await runStorePersonal(publisher.ports, { choice: "publish", to: mirror })).toMatchObject({ status: "ok" });
  success(await publisher.store.write(record));
  expect(success(await publisher.store.push())).toMatchObject({ destination: { remote: name, address: mirror },
    publishes: expect.arrayContaining([expect.objectContaining({ status: "pushed", families: ["personal"] })]) });
  expect((await remote("git", ["for-each-ref", ref])).stdout).toBe("");
  expect((await publisher.exec("git", [`--git-dir=${mirror}`, "for-each-ref", "--format=%(refname)", ref])).stdout).toBe(ref);
}, timeout);

it("checks fresh addresses when admitting pending state", async () => {
  const { publisher, configure, origin, mirror, remote } = await refPublicationFixture("origin");
  await configure(["config", "remote.origin.pushurl", origin]);
  success(await publisher.store.write(record));
  let adjusted = false, sends = 0;
  const store = createRefStore({ ...publisher.ports, exec: async (...args) => {
    const result = await publisher.ports.exec(...args);
    if (!adjusted && args[1].includes("get-url") && args[1].includes("--push")) {
      adjusted = true;
      await configure(["config", "--add", "remote.origin.pushurl", mirror]);
    }
    if (args[1].includes("push")) sends++;
    return result;
  } });
  const pushed = success(await store.push());
  expect(adjusted).toBe(true);
  expect(sends).toBe(0);
  expect(pushed.publishes).toEqual([expect.objectContaining({ status: "failed", failure: { code: "multiple-push-addresses", class: "recoverable",
    condition: `Remote origin has multiple push addresses: ${origin}, ${mirror}.`, remedy: expect.any(Object) } })]);
  expect((await remote("git", ["for-each-ref", ref])).stdout).toBe("");
}, timeout);

it("names the address of an accepted push when the store has to be reopened before it is recorded", async () => {
  const { publisher, name, origin, remote } = await refPublicationFixture("backing"), { ports, gitDir } = publisher;
  if (!gitDir) throw new Error("A backing store needs its own directory");
  success(await publisher.store.write(record));
  let step: "pending" | "accepted" | "away" | "reopened" = "pending";
  const reopen = async (): Promise<void> => {
    if (step !== "away") return;
    step = "reopened";
    await rename(`${gitDir}-away`, gitDir);
  };
  const store = createRefStore({ ...ports,
    exec: async (...args) => {
      await reopen();
      const result = await ports.exec(...args);
      if (args[1].includes("push")) step = "accepted";
      return result;
    },
    execInput: async (...args) => {
      await reopen();
      if (step !== "accepted") return ports.execInput(...args);
      step = "away";
      await rename(gitDir, `${gitDir}-away`);
      throw Object.assign(new Error("The store directory is gone."), { code: "ENOENT", path: join(gitDir, "HEAD") });
    } });
  const { output } = makeCapturingSyncOutput(), notes: string[] = [];
  output.log.info = line => { notes.push(line); };
  expect(await runStateLeg({ store, cwd: publisher.root, context: makeInteractionContext(), output }))
    .toMatchObject({ failed: false, state: { push: { result: "success", remote: name, address: origin } } });
  expect(step).toBe("reopened");
  expect(notes).toEqual([`State pushed to ${name} (${origin}).`]);
  expect((await remote("git", ["for-each-ref", "--format=%(refname)", ref])).stdout).toBe(ref);
}, timeout);

it.each(["origin", "backing", "secondary"] as const)("looks up no push address for %s when there is nothing to send", async kind => {
  const { publisher, name, configure } = await refPublicationFixture(kind), { ports } = publisher;
  success(await publisher.store.write(record));
  success(await publisher.store.push());
  const lookups: string[][] = [];
  const store = createRefStore({ ...ports, exec: async (...args) => {
    if (args[1].includes("--push") || args[1].includes("show")) lookups.push(args[1]);
    return ports.exec(...args);
  } });
  await configure(["config", `remote.${name}.pushurl`, "two\nlines"]);
  const { output } = makeCapturingSyncOutput();
  expect(await runStateLeg({ store, cwd: publisher.root, context: makeInteractionContext(), output }))
    .toMatchObject({ failed: false, state: { push: { result: "noop", remote: name } } });
  expect(lookups).toEqual([]);
}, timeout);

it("shows the publisher and distinct tracked pointer in sync and remote inspection", async () => {
  const { publisher, origin } = await refPublicationFixture("origin");
  const pointer = "https://reader:token@example.invalid/state";
  const display = "https://example.invalid/state";
  const ports = { ...publisher.ports, backingRepository: async () => pointer };
  const store = createRefStore(ports);
  success(await store.write(record));
  await mkdir(join(publisher.root, ".arc", "system"), { recursive: true });
  await writeFile(join(publisher.root, ".arc", "system", "arc-config.yml"), "");
  await publisher.exec("git", ["remote", "add", "reader", pointer]);
  await publisher.exec("git", ["config", "remote.reader.arc-state", "off"]);
  const view = await invokeStoreRemote([], { cwd: publisher.root, ports });
  expect(view.output).toContain(`origin (code): push ${origin}, with tracked backing repository ${display}\n`);
  expect(view.output).toContain(`reader (code): off ${display}\n`);
  const jsonView = await invokeStoreRemote(["--json"], { cwd: publisher.root, ports });
  expect(jsonView.output).not.toContain("reader:token");
  const cwd = process.cwd(), exitCode = process.exitCode;
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  try {
    process.chdir(publisher.root);
    await handleSync({ json: true }, undefined, makeInteractionContext({ machineReadable: true }), store);
    expect(JSON.parse(stdout.mock.calls.map(([chunk]) => String(chunk)).join(""))).toMatchObject({
      exitCode: 0, state: { push: { result: "success", remote: "origin", address: origin, backingPointer: display } },
      recommendedSummaryLine: `**State:** published to origin (${origin}), with tracked backing repository ${display}.`,
    });
  } finally {
    stdout.mockRestore();
    process.chdir(cwd);
    process.exitCode = exitCode;
  }
}, timeout);

it("sends state when the tracked backing setting can't be read", async () => {
  const { publisher, name, origin } = await refPublicationFixture("origin");
  const store = createRefStore({ ...publisher.ports, backingRepository: async () => { throw new Error("The backing pointer is not a repository location."); } });
  success(await store.write(record));
  const pushed = success(await store.push());
  expect(pushed.publishes).toEqual(expect.arrayContaining([expect.objectContaining({ status: "pushed", families: ["personal"] })]));
  expect(pushed.destination).toEqual({ remote: name, address: origin });
}, timeout);

it("counts real push addresses and displays them without HTTP user information", async () => {
  const { publisher, configure } = await refPublicationFixture("origin");
  for (const user of ["first:one", "second:two"]) {
    await configure(["config", "--add", "remote.origin.pushurl", `https://${user}@example.invalid/state`]);
  }
  success(await publisher.store.write(record));
  const result = success(await publisher.store.push());
  const failure = result.publishes[0];
  expect(failure).toMatchObject({ status: "failed", failure: { code: "multiple-push-addresses",
    condition: "Remote origin has multiple push addresses: https://example.invalid/state, https://example.invalid/state." } });
  expect(JSON.stringify(result)).not.toMatch(/first:one|second:two/u);
}, timeout);

it("reports a failed state leg and completes the code push", async () => {
  const { publisher, configure, origin, mirror, remote } = await refPublicationFixture("origin");
  await mkdir(join(publisher.root, ".arc", "system"), { recursive: true });
  await writeFile(join(publisher.root, ".arc", "system", "arc-config.yml"), "");
  await publisher.exec("git", ["config", "arc.pushInterlock", "on-sync"]);
  const code = await makeCommit(publisher.root, "Code for both receivers");
  for (const address of [origin, mirror]) await configure(["config", "--add", "remote.origin.pushurl", address]);
  success(await publisher.store.write(record));

  const cwd = process.cwd(), exitCode = process.exitCode;
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const { output } = makeCapturingSyncOutput();
  try {
    process.chdir(publisher.root);
    await handleSync({ json: true }, output, makeInteractionContext({ machineReadable: true }), publisher.store);
    expect(process.exitCode).toBe(1);
    expect(JSON.parse(stdout.mock.calls.map(([chunk]) => String(chunk)).join(""))).toMatchObject({
      exitCode: 1, state: { push: { result: "failed", remote: "origin" } }, worktree: { result: "success" },
    });
  } finally {
    stdout.mockRestore();
    process.chdir(cwd);
    process.exitCode = exitCode;
  }
  expect((await remote("git", ["rev-parse", "refs/heads/main"])).stdout).toBe(code);
  expect((await publisher.exec("git", [`--git-dir=${mirror}`, "rev-parse", "refs/heads/main"])).stdout).toBe(code);
  expect((await remote("git", ["for-each-ref", ref])).stdout).toBe("");
  expect((await publisher.exec("git", [`--git-dir=${mirror}`, "for-each-ref", ref])).stdout).toBe("");
}, timeout);
