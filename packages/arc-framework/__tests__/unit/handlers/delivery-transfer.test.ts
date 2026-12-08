/** Output-boundary coverage for delivery transfer refusals that carry a condition and remedy. */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildDeliveryTransferBundle } from "../../../src/lib/delivery/transfer.js";
import { deliveryStackPlanForWorkUnitFixture } from "../../fixtures/delivery-plan.js";
import { deliveryStateFixture } from "../../fixtures/delivery-state.js";

const mocks = vi.hoisted(() => ({
  root: "/repo",
  enumerateCurrent: vi.fn(),
  enumerate: vi.fn(),
}));

vi.mock("../../../src/lib/config/status-reader.js", () => ({
  readConfigSettings: async () => ({ settings: { "branch.base": "main" }, warnings: [] }),
}));
vi.mock("../../../src/lib/release/wu-resolution.js", () => ({
  resolveActiveWu: async () => ({ status: "resolved", name: "demo", path: ".arc/active/meta-demo.md" }),
}));
vi.mock("../../../src/handlers/shared.js", () => ({
  requireArcProjectRoot: () => mocks.root,
}));
vi.mock("../../../src/lib/delivery/local-stores.js", () => ({
  RepositoryDeliveryPlanStore: class {
    enumerateCurrent(): unknown {
      return mocks.enumerateCurrent();
    }
  },
  RepositoryDeliveryStateStore: class {
    read(): never {
      throw new Error("The refusal precedes any state read.");
    }
  },
}));
vi.mock("../../../src/lib/delivery/plan-resolution.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../src/lib/delivery/plan-resolution.js")>(),
  createCheckoutDeliveryRenameTransitionSource: () => ({ enumerate: () => mocks.enumerate() }),
}));

const { handleDeliveryTransferExport, handleDeliveryTransferImport } = await import(
  "../../../src/handlers/delivery-transfer.js"
);

const condition = "The store's lineage could not be read.";
const remedy = { text: "Pull state, then retry." };
const plan = deliveryStackPlanForWorkUnitFixture("demo");
let stdout = "";
let stderr = "";
let stdoutSpy: ReturnType<typeof vi.spyOn>;
let stderrSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.root = "/repo";
  stdout = "";
  stderr = "";
  process.exitCode = undefined;
  stdoutSpy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    stdout += String(chunk);
    return true;
  });
  stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    stderr += String(chunk);
    return true;
  });
  mocks.enumerateCurrent.mockResolvedValue({ status: "ok", value: [plan] });
  mocks.enumerate.mockResolvedValue({ status: "refused", reason: "substrate-unreachable", condition, remedy });
});

afterEach(() => {
  stdoutSpy.mockRestore();
  stderrSpy.mockRestore();
  process.exitCode = undefined;
});

describe("delivery transfer refusal detail", () => {
  it("reports a refused rename read's condition and remedy on export, in text and JSON output", async () => {
    await handleDeliveryTransferExport({ output: "bundle.json" });
    expect(stderr).toBe([
      "delivery transfer export refused: substrate-unreachable",
      condition,
      `Remedy: ${remedy.text}`,
      "",
    ].join("\n"));
    expect(process.exitCode).toBe(1);

    await handleDeliveryTransferExport({ output: "bundle.json", json: true });
    expect(JSON.parse(stdout)).toEqual({
      schemaVersion: 1,
      command: "delivery transfer export",
      status: "refused",
      reason: "substrate-unreachable",
      condition,
      remedy,
    });
  });

  it("reports a refused rename read's condition and remedy on import", async () => {
    const root = await mkdtemp(join(tmpdir(), "arc-delivery-transfer-"));
    try {
      mocks.root = root;
      const built = buildDeliveryTransferBundle({ plan, state: { revision: 1, value: deliveryStateFixture(plan) } });
      if (built.status !== "ready") throw new Error(`Expected a transfer bundle, got ${built.reason}`);
      await writeFile(join(root, "bundle.json"), JSON.stringify(built.bundle));

      await handleDeliveryTransferImport({ input: "bundle.json", json: true });
      expect(JSON.parse(stdout)).toEqual({
        schemaVersion: 1,
        command: "delivery transfer import",
        status: "refused",
        reason: "substrate-unreachable",
        condition,
        remedy,
      });
      expect(process.exitCode).toBe(1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
