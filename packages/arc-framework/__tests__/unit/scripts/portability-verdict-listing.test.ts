/** the checkout port's listing of earlier scheduled nightlies, against a mocked subprocess */
import { execFileSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { checkout } from "../../../src/scripts/portability-verdict.js";
import { unscaledTimeLimit } from "../../helpers/time-limit.js";

vi.mock("node:child_process", async original => ({
  ...await original<typeof import("node:child_process")>(),
  execFileSync: vi.fn(),
}));

describe("scheduled nightly listing", () => {
  it("asks GitHub for two earlier scheduled runs without filtering their status", () => {
    const runs = [
      { id: 100, status: "in_progress", conclusion: null, run_attempt: 1 },
      { id: 99, status: "completed", conclusion: "failure", run_attempt: 1 },
    ];
    const command = vi.mocked(execFileSync).mockClear().mockReturnValueOnce(JSON.stringify({ workflow_runs: runs }));
    expect(checkout.earlierNightlies("2026-12-15T09:17:00Z", 299_000)).toEqual(
      runs.map(run => ({ ...run, id: String(run.id) })),
    );
    expect(command).toHaveBeenCalledExactlyOnceWith("gh", ["api",
      "repos/{owner}/{repo}/actions/workflows/full-portability.yml/runs?branch=main&event=schedule&created=%3C2026-12-15T09%3A17%3A00Z&per_page=2",
    ], expect.objectContaining({
      // eslint-disable-next-line arc/time-limit-class -- the listing hands the run's remaining budget to its subprocess as this limit
      timeout: unscaledTimeLimit(299_000),
    }));
  });

  it("reads the messages GitHub attached to a job", () => {
    const command = vi.mocked(execFileSync).mockClear().mockReturnValueOnce(JSON.stringify([{ message: "Stopped" }, { message: null }]));
    expect(checkout.annotations(41)).toEqual(["Stopped"]);
    expect(command).toHaveBeenCalledExactlyOnceWith("gh", ["api", "repos/{owner}/{repo}/check-runs/41/annotations?per_page=100"], expect.anything());
  });

  it("rejects a malformed run listing", () => {
    vi.mocked(execFileSync).mockReturnValueOnce('{"workflow_runs":[{"id":100}]}');
    expect(() => checkout.earlierNightlies("2026-12-15T09:17:00Z", 300_000)).toThrow(/run_attempt/u);
  });
});
