/** Registered join inputs exercise cancellation with injected terminal and Store ports. */
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import type { JoinStorePorts } from "../../src/handlers/join.js";
const binding = vi.hoisted(() => ({ ports: null as JoinStorePorts | null }));
vi.mock("../../src/handlers/join.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/handlers/join.js")>();
  return { ...original, handleJoin: (...args: Parameters<typeof original.handleJoin>) =>
    original.handleJoin(args[0], args[1], binding.ports ?? args[2]) };
});
import { createTempRepo, cleanupTempDir, makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { personalReference } from "../helpers/store/personal-fixture.js";
import { createStoreSyncPort } from "../../src/lib/store/operational-sync.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { timeLimit } from "../helpers/time-limit.js";

const unreachable = { status: "unreachable", condition: "State remote offline.",
  remedy: { text: "Reconnect the state remote, then retry join." } } as const;

it("stops setup on an unreachable state remote and completes it after repair", async () => {
  const cwd = await createTempRepo(); onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd);
  await exec("git", ["config", "arc.identity", "previous-person"]);
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "pm.mode: none\n");
  const h = createLifecycleHarness(); h.store.environment.identity = "alice";
  let offline = true, output = "";
  binding.ports = { openStore: () => h.store, sync: () => createStoreSyncPort({ pull: async () => offline
    ? unreachable
    : { status: "pulled" } }) };
  const originalCwd = process.cwd(), originalExit = process.exitCode;
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output += String(chunk); return true; });
  try {
    process.chdir(cwd); process.exitCode = undefined;
    const argv = ["--no-input", "join", "--contributor", "--tools", "", "--identity", "alice"];
    await dispatchRegisteredCli(argv);
    expect(output).toContain("State remote offline.");
    expect(output).toContain("Reconnect the state remote, then retry join.");
    expect.soft(output).not.toContain("Workspace setup complete"); expect.soft(output).not.toContain("Done.");
    expect.soft((await exec("git", ["config", "--get", "arc.identity"])).stdout.trim()).toBe("previous-person");
    for (const kind of ["personal/inbox", "personal/working-memory"] as const) {
      expect.soft(await h.store.read({ reference: personalReference(kind, undefined, "alice") })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    }
    expect.soft(process.exitCode).toBe(1);
    offline = false; output = ""; process.exitCode = undefined;
    await dispatchRegisteredCli(argv);
    expect(output).not.toContain("State remote offline."); expect(output).not.toContain("Reconnect the state remote");
    expect(output).toContain("Workspace setup complete"); expect(process.exitCode).toBeUndefined();
    expect((await exec("git", ["config", "--get", "arc.identity"])).stdout.trim()).toBe("alice");
    for (const kind of ["personal/inbox", "personal/working-memory"] as const) {
      expect(await h.store.read({ reference: personalReference(kind, undefined, "alice") })).toMatchObject({ status: "ok" });
    }
  } finally { out.mockRestore(); binding.ports = null; process.chdir(originalCwd); process.exitCode = originalExit; }
}, timeLimit("derived43790ms"));

it.each(["code", "state"])("cancels designation and checks the new pull after selecting %s", async role => {
  const cwd = await createTempRepo(); onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd);
  await exec("git", ["config", "arc.identity", "previous-person"]);
  await exec("git", ["config", "arc.role", "maintainer"]);
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "pm.mode: none\n");
  const beforeConfig = (await exec("git", ["config", "--local", "--list"])).stdout;
  const beforeFiles = (await readdir(cwd)).sort();
  const h = createLifecycleHarness(); h.store.environment.identity = "alice";
  const beforeState = lifecycleSuccess(await h.store.version());
  let cancel = true, output = "", pulledAfterDesignation = false, offline = role === "state";
  const designations = new Map<string, string>();
  binding.ports = { openStore: () => h.store,
    sync: () => createStoreSyncPort({ pull: async () => {
      if (designations.has("upstream")) {
        expect((await exec("git", ["config", "--local", "--list"])).stdout).toBe(beforeConfig);
        expect(lifecycleSuccess(await h.store.version())).toBe(beforeState);
        pulledAfterDesignation = true;
        if (offline) return unreachable;
        return role === "code" ? { status: "no-remote" } : { status: "pulled" };
      }
      return { status: "designation-needed", remote: "upstream", choices: ["state", "code"],
        remedy: { text: "arc store remote upstream state", argv: ["arc", "store", "remote", "upstream", "state"] } };
    } }),
    renderer: { confirm: async () => ({ kind: "answered", value: true }), text: async () => ({ kind: "cancelled" }), multiselect: async () => ({ kind: "cancelled" }),
      select: async (_context, question) => {
        if (cancel) return { kind: "cancelled" };
        const option = question.options.find(option => option.value === role);
        if (!option) throw new Error(`No ${role} choice`);
        return { kind: "answered", value: option.value };
      } },
    execute: async ([command, family, verb, remote, role]) => {
      if (command !== "arc" || family !== "store" || verb !== "remote" || remote === undefined || role === undefined) throw new Error("Invalid designation");
      designations.set(remote, role);
      return { status: "ok" };
    },
  };
  const originalCwd = process.cwd(), originalExit = process.exitCode;
  const inTty = Object.getOwnPropertyDescriptor(process.stdin, "isTTY"), outTty = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");
  Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: true });
  Object.defineProperty(process.stdout, "isTTY", { configurable: true, value: true });
  vi.stubEnv("CI", ""); vi.stubEnv("FORCE_COLOR", "0");
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output += String(chunk); return true; });
  try {
    process.chdir(cwd); process.exitCode = undefined;
    const argv = ["join", "--contributor", "--tools", "", "--identity", "alice"];
    await dispatchRegisteredCli(argv);
    expect((await exec("git", ["config", "--local", "--list"])).stdout).toBe(beforeConfig);
    expect((await readdir(cwd)).sort()).toEqual(beforeFiles);
    expect(await readdir(join(cwd, ".arc"))).toEqual(["system"]);
    expect(lifecycleSuccess(await h.store.version())).toBe(beforeState);
    for (const kind of ["personal/inbox", "personal/working-memory"] as const) {
      expect(await h.store.read({ reference: personalReference(kind, undefined, "alice") })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    }
    expect(designations.size).toBe(0);
    expect(output).not.toContain("Workspace setup complete"); expect(output).not.toContain("Done.");
    cancel = false; output = "";
    await dispatchRegisteredCli(argv);
    expect([...designations]).toEqual([["upstream", role]]);
    expect(pulledAfterDesignation).toBe(true);
    if (offline) {
      expect(process.exitCode).toBe(1);
      expect(output).toContain(unreachable.condition);
      expect(output).not.toContain("Workspace setup complete");
      expect((await exec("git", ["config", "--local", "--list"])).stdout).toBe(beforeConfig);
      expect(lifecycleSuccess(await h.store.version())).toBe(beforeState);
      offline = false; output = ""; process.exitCode = undefined;
      await dispatchRegisteredCli(argv);
      expect(output).not.toContain(unreachable.condition);
    }
    expect((await exec("git", ["config", "--get", "arc.identity"])).stdout.trim()).toBe("alice");
    for (const kind of ["personal/inbox", "personal/working-memory"] as const) {
      expect(await h.store.read({ reference: personalReference(kind, undefined, "alice") })).toMatchObject({ status: "ok" });
    }
    expect(process.exitCode).toBeUndefined();
    expect(output).toContain("Workspace setup complete"); expect(output).toContain("Done.");
  } finally {
    out.mockRestore(); binding.ports = null; process.chdir(originalCwd); process.exitCode = originalExit;
    if (inTty) Object.defineProperty(process.stdin, "isTTY", inTty); else Reflect.deleteProperty(process.stdin, "isTTY");
    if (outTty) Object.defineProperty(process.stdout, "isTTY", outTty); else Reflect.deleteProperty(process.stdout, "isTTY");
    vi.unstubAllEnvs();
  }
}, timeLimit("derived43790ms"));

it("completes setup when the chosen designation exits non-zero, reporting the failed designation", async () => {
  const cwd = await createTempRepo(); onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd);
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "pm.mode: none\n");
  const h = createLifecycleHarness(); h.store.environment.identity = "alice";
  // The recommended remedy runs through join's own executor and exits 3, as a refused or unanswerable designation does.
  const failing = [process.execPath, "-e", "process.exitCode = 3", "state"];
  let output = "";
  binding.ports = { openStore: () => h.store,
    sync: () => createStoreSyncPort({ pull: async () => ({ status: "designation-needed", remote: "upstream", choices: ["state", "code"],
      remedy: { text: failing.join(" "), argv: failing } }) }),
    renderer: { confirm: async () => ({ kind: "answered", value: true }), text: async () => ({ kind: "cancelled" }), multiselect: async () => ({ kind: "cancelled" }),
      select: async (_context, question) => {
        const option = question.options.find(option => option.value === "state");
        if (!option) throw new Error("No recommended state choice");
        return { kind: "answered", value: option.value };
      } } };
  const originalCwd = process.cwd(), originalExit = process.exitCode;
  const inTty = Object.getOwnPropertyDescriptor(process.stdin, "isTTY"), outTty = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");
  Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: true });
  Object.defineProperty(process.stdout, "isTTY", { configurable: true, value: true });
  vi.stubEnv("CI", ""); vi.stubEnv("FORCE_COLOR", "0");
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output += String(chunk); return true; });
  try {
    process.chdir(cwd); process.exitCode = undefined;
    await dispatchRegisteredCli(["join", "--contributor", "--tools", "", "--identity", "alice"]);
    expect(output).toContain("exited with code 3; setup continues without that designation");
    expect(output).not.toContain("Setup failed.");
    expect(output).toContain("Workspace setup complete"); expect(output).toContain("Done.");
    expect((await exec("git", ["config", "--get", "arc.identity"])).stdout.trim()).toBe("alice");
    expect(process.exitCode).toBeUndefined();
  } finally {
    out.mockRestore(); binding.ports = null; process.chdir(originalCwd); process.exitCode = originalExit;
    if (inTty) Object.defineProperty(process.stdin, "isTTY", inTty); else Reflect.deleteProperty(process.stdin, "isTTY");
    if (outTty) Object.defineProperty(process.stdout, "isTTY", outTty); else Reflect.deleteProperty(process.stdout, "isTTY");
    vi.unstubAllEnvs();
  }
}, timeLimit("derived43790ms"));
