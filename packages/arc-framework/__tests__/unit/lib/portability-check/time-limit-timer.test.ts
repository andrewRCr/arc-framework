import { describe, expect, it } from "vitest";
import { timeLimitTimer } from "../../../../src/lib/portability-check/rule.js";
import type { PortabilityError } from "../../../../src/lib/portability-record.js";

function error(message: string, name = "Error", causes: PortabilityError["causes"] = []): PortabilityError {
  return { name, message, causes };
}

const helperCause = { name: "TestTimeLimitError", message: "runCli timed out after 5000ms" };

describe("timeLimitTimer", () => {
  it.each([
    { label: "Vitest's case limit", recorded: error("Test timed out in 5000ms.\nIf this is a long-running test, pass a timeout value."), timer: "case" },
    { label: "Vitest's hook limit", recorded: error("Hook timed out in 10000ms.\nIf this is a long-running hook, pass a timeout value."), timer: "hook" },
    { label: "an around-hook phase", recorded: error('The teardown phase of "aroundEach" hook timed out after 10000ms.', "AroundHookTeardownError"), timer: "hook" },
    { label: "a helper's own error", recorded: error("runCli timed out after 5000ms", "TestTimeLimitError"), timer: "helper" },
    { label: "a helper deep in the cause chain", recorded: error("could not run the fixture", "Error", [
      { name: "Error", message: "child command failed" }, helperCause,
    ]), timer: "helper" },
    { label: "a case-limit message on a helper's error", recorded: error("Test timed out in 5000ms.", "TestTimeLimitError", [helperCause]), timer: "case" },
    { label: "a hook-limit message wrapping a helper", recorded: error("Hook timed out in 10000ms.", "Error", [helperCause]), timer: "hook" },
  ] as const)("names the timer for $label", ({ recorded, timer }) => {
    expect(timeLimitTimer(recorded)).toBe(timer);
  });

  it.each([
    { label: "an ordinary failure", recorded: error("expected 1 to be 2", "AssertionError") },
    { label: "a limit quoted later in the message", recorded: error("expected 'Test timed out in 5000ms.' to be ''", "AssertionError") },
    { label: "a helper's name only in a message", recorded: error('promise rejected "TestTimeLimitError: late"', "AssertionError") },
  ])("names no timer for $label", ({ recorded }) => {
    expect(timeLimitTimer(recorded)).toBeUndefined();
  });
});
