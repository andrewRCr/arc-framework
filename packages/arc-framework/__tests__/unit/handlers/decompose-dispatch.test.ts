/** Machine-readable refusals for decomposition forms unavailable on tracked state. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { canonicalize } from "../../../src/lib/kernel/canonical/canonical-json.js";
import { handleDecompose } from "../../../src/handlers/decompose.js";
import { decomposeDiscardStep, decomposeRevisionStep } from "../../../src/lib/store/pre-flip-steps.js";
import { createDefaultStorePorts } from "../../../src/lib/store/default-ports.js";
import { inRepoStore } from "../../helpers/store/in-repo-ports.js";

const { root } = vi.hoisted(() => ({ root: vi.fn() }));
vi.mock("../../../src/lib/paths.js", async original => ({
  ...await original<typeof import("../../../src/lib/paths.js")>(), resolveArcRoot: root,
}));
const authority = `sha256:${"a".repeat(64)}`;
let previousExitCode: typeof process.exitCode;
beforeEach(() => {
  vi.resetAllMocks();
  root.mockReturnValue("/repo");
  previousExitCode = process.exitCode;
  process.exitCode = undefined;
});
afterEach(() => { vi.restoreAllMocks(); process.exitCode = previousExitCode; });

it.each([
  { options: { revise: true as const }, reason: "unsupported", remedy: decomposeRevisionStep("origin") },
  { options: { revise: "cut.json" }, reason: "unsupported", remedy: decomposeRevisionStep("origin") },
  { options: { revise: "cut.json", apply: authority }, reason: "unsupported", remedy: decomposeRevisionStep("origin") },
  { options: { discard: true as const }, reason: "unsupported", remedy: decomposeDiscardStep() },
  { options: { discard: true as const, apply: authority }, reason: "unsupported", remedy: decomposeDiscardStep() },
  { options: { finish: true as const }, reason: "unsupported", terminal: true, remedy: "Finishing a decomposition is unsupported on the in-repo storage backend." },
  { options: { finish: true as const, apply: authority }, reason: "unsupported", terminal: true, remedy: "Finishing a decomposition is unsupported on the in-repo storage backend." },
])("emits one canonical refusal for $options", async ({ options, reason, remedy, terminal }) => {
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  await handleDecompose("origin", options, undefined, { store: inRepoStore(createDefaultStorePorts({ checkoutRoot: "/repo" })) });
  const output = stdout.mock.calls.map(call => String(call[0])).join("");
  expect(output.length).toBeGreaterThan(0);
  const result = JSON.parse(output);
  expect(result).toMatchObject({ status: "refused", reason, class: terminal ? "terminal" : "recoverable", remedy: { text: terminal ? remedy : expect.stringContaining(remedy) } });
  expect(output).toBe(`${canonicalize(result)}\n`);
  expect(stderr.mock.calls.map(call => String(call[0])).join("")).toBe(`${reason}\n${result.remedy.text}\n`);
  expect(process.exitCode).toBe(1);
});
