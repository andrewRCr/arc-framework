/** a checkpoint names no unbound request after the published design unit's head moves */
import { expect, it } from "vitest";
import { branch, hostedCheckout, maxPasses, repository } from "../helpers/hosted-admission-e2e.js";
import { CHECKPOINT_ARGV, commandsAt, launchOwedRead } from "../helpers/hosted-checkpoint-e2e.js";
import { readResult } from "../helpers/review-closure-e2e.js";
import { timeLimit } from "../helpers/time-limit.js";

const FOLLOW_UP = { schemaVersion: 1, purpose: "follow-up", marks: [], scope: "whole-target" };

it("names no request for a read owed at an earlier head, where the follow-up needs its criteria marked again", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", maxPasses, "singleton", "codex-pr", undefined, false, true);
  const run = await commandsAt(fixture);
  await fixture.git("reset", "--hard", fixture.readTarget.headSha);
  await launchOwedRead(fixture, run, fixture.readTarget.headSha);
  await fixture.git("reset", "--hard", fixture.headSha);

  const owed = readResult(await run(CHECKPOINT_ARGV), 0);
  expect(owed, JSON.stringify(owed)).toMatchObject({ reason: "review-closure-open",
    payload: { closure: { owedOnPullRequest: { headSha: fixture.readTarget.headSha },
      blockers: [{ kind: "code-read-owed" }, { kind: "criteria-marks-owed" }] } },
    remedy: { argv: CHECKPOINT_ARGV } });
  const status = readResult(await run(["arc", "review", "status", "--target",
    JSON.stringify({ repository, headRef: branch, headSha: fixture.headSha }), "--source", "codex-pr"]), 0);
  expect(status, JSON.stringify(status)).toMatchObject({ nextAction: "review-hosted-request" });
  expect(status.action.launch).toMatchObject(FOLLOW_UP);
}, timeLimit("derived147790ms"));
