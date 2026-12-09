import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runWithInteractionProgress } from "../../src/handlers/shared.js";
import type { InteractionContext } from "../../src/lib/command-input/interaction-context.js";
import * as terminal from "../../src/lib/terminal.js";

const spinner = {
  start: vi.fn(), stop: vi.fn(), cancel: vi.fn(), error: vi.fn(),
  clear: vi.fn(), message: vi.fn(), isCancelled: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(terminal, "spinner").mockReturnValue(spinner);
  vi.spyOn(terminal.log, "info").mockImplementation(() => undefined);
  vi.spyOn(terminal.log, "error").mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

describe.each(["allowed", "forbidden"] as const)("runWithInteractionProgress with presenters %s", (presenters) => {
  const context: Pick<InteractionContext, "subprocess"> = {
    subprocess: { presenters, terminalPrompts: "forbidden", ambientStdin: "closed" },
  };

  const start = "Starting...";
  const done = "Started.";
  const failed = "Start failed.";

  function run(operation: () => Promise<boolean>): Promise<boolean> {
    return runWithInteractionProgress(context, start, done, operation, (value) => value, failed);
  }

  function expectProgress(succeeded: boolean): void {
    const finalLabel = succeeded ? done : failed;
    if (presenters === "allowed") {
      expect(spinner.start.mock.calls).toEqual([[start]]);
      expect(spinner.stop.mock.calls).toEqual([[finalLabel]]);
      expect(terminal.log.info).not.toHaveBeenCalled();
      expect(terminal.log.error).not.toHaveBeenCalled();
    } else {
      expect(terminal.spinner).not.toHaveBeenCalled();
      expect(vi.mocked(terminal.log.info).mock.calls).toEqual(succeeded ? [[start], [done]] : [[start]]);
      expect(vi.mocked(terminal.log.error).mock.calls).toEqual(succeeded ? [] : [[failed]]);
    }
  }

  it("reports completion and preserves a successful result", async () => {
    await expect(run(async () => true)).resolves.toBe(true);
    expectProgress(true);
  });

  it("reports failure and preserves an unsuccessful result", async () => {
    await expect(run(async () => false)).resolves.toBe(false);
    expectProgress(false);
  });

  it("reports failure and rethrows when the operation throws", async () => {
    const error = new Error("operation failed");
    await expect(run(async () => { throw error; })).rejects.toBe(error);
    expectProgress(false);
  });
});
