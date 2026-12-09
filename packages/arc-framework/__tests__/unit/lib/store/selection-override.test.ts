/** The in-repo override selects the operational store implementation a composition builds. */

import { resolve } from "node:path";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { Store } from "../../../../src/lib/store/contract.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { PROJECTED_LIFECYCLE_ROOTS } from "../../../../src/lib/layout/index.js";
import { RecordReferenceSchema } from "../../../../src/lib/store/identity.js";
import type { RefStorePorts, StorePorts } from "../../../../src/lib/store/ports.js";

const built = vi.hoisted(() => ({ inRepo: [] as unknown[], ref: [] as unknown[] }));
const refBatches = vi.hoisted(() => ({
  readMany: vi.fn<NonNullable<Store["readMany"]>>(),
  lookupSlugs: vi.fn<NonNullable<Store["lookupSlugs"]>>(),
}));
const versionOf = (backend: string) => async () => ({ status: "ok" as const, result: backend });
vi.mock("../../../../src/lib/store/in-repo/backend.js", () => ({
  createInRepoBackend: (ports: StorePorts) => { built.inRepo.push(ports); return { version: versionOf("in-repo") } as unknown as Store; },
}));
vi.mock("../../../../src/lib/store/ref/backend.js", () => ({
  createRefBackend: (ports: RefStorePorts) => {
    built.ref.push(ports);
    return { version: versionOf("ref"), ...refBatches } as unknown as Store;
  },
}));

const { createStore, selectStore } = await import("../../../../src/lib/store/create.js");
const { projectionProcessState } = await import("../../../../src/lib/store/projection/process-state.js");

const checkoutRoot = resolve("/selected-checkout");
const slugs = ["first", "second"].map(name => SlugSchema.parse(name));
const references = slugs.map(name => RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }));

/** Ports with a supported Git release and a fixed tree listing. */
function ports(gitCalls: string[] = [], tracked = ""): StorePorts {
  const refuse = async (): Promise<never> => { throw new Error("No file or lock access is expected"); };
  return {
    checkoutRoot,
    exec: async (_command, args) => {
      gitCalls.push(args.join(" "));
      if (args[0] === "--version") return { stdout: "git version 2.53.0\n", stderr: "" };
      return { stdout: args[0] === "ls-tree" ? tracked : "", stderr: "" };
    },
    execInput: async () => "",
    fs: { readFile: refuse, readdir: refuse, lstat: refuse, mkdir: refuse, writeFile: refuse, exclusiveCreate: refuse, unlink: refuse },
    clock: () => new Date(0),
    identity: async () => null,
    remote: async () => null,
    locks: { tracked: refuse, notes: refuse },
  };
}

beforeEach(() => {
  built.inRepo.length = 0;
  built.ref.length = 0;
  refBatches.readMany.mockReset();
  refBatches.lookupSlugs.mockReset();
  projectionProcessState().composedCapabilities.clear();
});

describe("operational store selection", () => {
  it("builds the in-repo implementation under the override, reading no Git to choose", async () => {
    const gitCalls: string[] = [];
    const callerPorts = ports(gitCalls);
    const store = selectStore(callerPorts, { ARC_IN_REPO_STORE: "1" });
    expect(store.capabilities.stateOffBranch).toBe(false);
    expect(store).not.toHaveProperty("readMany");
    expect(store).not.toHaveProperty("lookupSlugs");
    expect(projectionProcessState().composedCapabilities.get(checkoutRoot)).toBe(false);
    expect(await store.version()).toEqual({ status: "ok", result: "in-repo" });
    expect(built.inRepo).toEqual([callerPorts]);
    expect(built.ref).toEqual([]);
    expect(gitCalls).toEqual([]);
  });

  it.each([
    ["unset", {}],
    ["empty", { ARC_IN_REPO_STORE: "" }],
  ])("builds the ref backend from the caller's ports with the override %s", async (_case, environment) => {
    const store = selectStore(ports(), environment);
    expect(store.capabilities.stateOffBranch).toBe(true);
    expect(store.readMany).toBeTypeOf("function");
    expect(store.lookupSlugs).toBeTypeOf("function");
    expect(projectionProcessState().composedCapabilities.get(checkoutRoot)).toBe(true);
    expect(await store.version()).toEqual({ status: "ok", result: "ref" });
    expect(built.inRepo).toEqual([]);
    expect(built.ref).toEqual([expect.objectContaining({ checkoutRoot })]);
  });

  it("answers empty batches without inspecting the checkout or constructing a backend", async () => {
    const gitCalls: string[] = [];
    const store = selectStore(ports(gitCalls), {});
    expect(await store.readMany?.({ references: [] })).toEqual([]);
    expect(await store.lookupSlugs?.({ slugs: [] })).toEqual([]);
    expect(gitCalls).toEqual([]);
    expect(built).toEqual({ inRepo: [], ref: [] });
  });

  it.each(["selected", "public"] as const)("passes entire batches to the ref backend from the %s store", async composition => {
    vi.stubEnv("ARC_IN_REPO_STORE", "");
    onTestFinished(() => { vi.unstubAllEnvs(); });
    const store = composition === "selected" ? selectStore(ports(), {}) : createStore(ports());
    const missing = { status: "refused" as const, refusal: { code: "not-found" as const, class: "recoverable" as const,
      condition: "The record is missing.", remedy: { text: "Select an existing record." } } };
    const results = [missing, missing];
    refBatches.readMany.mockResolvedValue(results);
    refBatches.lookupSlugs.mockResolvedValue(results);
    expect(await store.readMany?.({ references })).toBe(results);
    expect(await store.lookupSlugs?.({ slugs })).toBe(results);
    expect(refBatches.readMany).toHaveBeenCalledExactlyOnceWith({ references });
    expect(refBatches.lookupSlugs).toHaveBeenCalledExactlyOnceWith({ slugs });
    expect(built.ref).toHaveLength(1);
  });

  it("routes every item to the tracked-state refusal without building the ref backend", async () => {
    const gitCalls: string[] = [];
    const store = selectStore(ports(gitCalls, `${PROJECTED_LIFECYCLE_ROOTS[0]}/record.md\0`), {});
    const item = expect.objectContaining({ status: "refused", refusal: expect.objectContaining({ code: "tracked-state" }) });
    expect(await store.readMany?.({ references })).toEqual([item, item]);
    expect(await store.lookupSlugs?.({ slugs })).toEqual([item, item]);
    expect(gitCalls.map(call => call.split(" ")[0])).toEqual(["rev-parse", "ls-tree"]);
    expect(built).toEqual({ inRepo: [], ref: [] });
  });

  it("builds nothing before the store's first use", () => {
    selectStore(ports(), {});
    selectStore(ports(), { ARC_IN_REPO_STORE: "1" });
    expect(built).toEqual({ inRepo: [], ref: [] });
  });
});
