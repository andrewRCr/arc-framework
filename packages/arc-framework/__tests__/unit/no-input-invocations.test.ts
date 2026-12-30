/** Pure signal scheduling through the same transport decision used by the CLI helper. */
import { describe, expect, it } from "vitest";
import { NO_INPUT_MATRIX } from "../fixtures/command-input/no-input-matrix.js";
import { usesPseudoTty } from "../helpers/cli-transport.js";
import { selectNoInputInvocations } from "../helpers/no-input-invocations.js";

function entry(commandPath: string) {
  const found = NO_INPUT_MATRIX.find((candidate) => candidate.commandPath === commandPath);
  if (found === undefined) throw new Error(`Missing matrix command ${commandPath}`);
  return found;
}

describe("distinct no-input invocations", () => {
  it("folds JSON pipe signals into the explicit no-input representative", () => {
    const item = entry("attest");
    expect(selectNoInputInvocations(item, "linux")).toEqual([
      { signal: "--no-input", args: ["--no-input", ...item.args], ci: "false", forceNoTty: false },
    ]);
  });

  it("folds stdin pipe signals without changing their argv", () => {
    const item = entry("candidate applicability resolve");
    expect(selectNoInputInvocations(item, "linux").map(({ signal, args }) => ({ signal, args }))).toEqual([
      { signal: "--no-input", args: ["--no-input", ...item.args] },
    ]);
  });

  it("retains explicit TTY and one pipe signal for implicit machine payloads", () => {
    expect(selectNoInputInvocations(entry("review pre-publication"), "linux").map(({ signal }) => signal))
      .toEqual(["--no-input", "CI"]);
  });

  it("retains all Linux signals for the plain join identity setup", () => {
    expect(selectNoInputInvocations(entry("join"), "linux").map(({ signal }) => signal))
      .toEqual(["--no-input", "CI", "non-TTY"]);
  });

  it.each(["win32", "darwin"] as const)("uses the explicit pipe representative for each command on %s", (platform) => {
    for (const item of NO_INPUT_MATRIX) {
      expect(selectNoInputInvocations(item, platform).map(({ signal }) => signal), item.commandPath)
        .toEqual(["--no-input"]);
    }
  });

  it("keeps each Linux command's distinct terminal signals and one pipe representative", () => {
    for (const item of NO_INPUT_MATRIX) {
      const explicitUsesTty = item.stdin === undefined && usesPseudoTty(["--no-input", ...item.args], "linux");
      const ciUsesTty = item.stdin === undefined && usesPseudoTty(item.args, "linux");
      const expected = ["--no-input"];
      if (explicitUsesTty || ciUsesTty) expected.push("CI");
      if (explicitUsesTty && ciUsesTty) expected.push("non-TTY");

      expect(selectNoInputInvocations(item, "linux").map(({ signal }) => signal), item.commandPath)
        .toEqual(expected);
    }
  });
});
