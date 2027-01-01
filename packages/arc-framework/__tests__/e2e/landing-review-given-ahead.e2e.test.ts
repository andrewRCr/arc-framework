/** an Errand whose merge is approved at its change gate lands with no further ask, every step run as it was printed */
import { expect, it } from "vitest";
import { errandPull, errandRepository, reviewAndPublish } from "../helpers/landing-errand.js";
import { ask, errandAtGate, mergeGiven, placeOf, readLog, runStep, type WordAnswer } from "../helpers/given-ahead-landing.js";

// the run takes about 15 s on Linux and has taken 140 s on Windows
const testTimeout = 600_000;

it("lands on the approval given at the change gate, at the approval's head and by its method, and keeps what let it", async () => {
  const f = await errandAtGate(), d = f.session();
  const offer = await ask(d, "change-gate");
  expect(offer, JSON.stringify(offer)).toMatchObject({ state: "offered", offerText: expect.stringContaining("`yes, and merge`") });
  const head = await d.approveChange("fix: land the fix");
  const given = await runStep<WordAnswer>(d, offer.give);
  expect(given, JSON.stringify(given)).toMatchObject({ state: "written", head });

  const progress = await reviewAndPublish(d);
  const { act } = await mergeGiven(d, progress);
  expect(await f.host.sent()).toEqual([]);
  const landed = await d.next(act);
  expect(landed, JSON.stringify(landed)).toMatchObject({ state: "merged", nextAction: "complete", close: { state: "closed", outcome: "applied" } });

  // the change gate was the last time the person was asked anything, and no release waited for them
  expect({ gates: d.gate.length, asks: d.asks, stops: d.stops() }).toEqual({ gates: 1, asks: [], stops: [] });
  expect(await f.host.sent()).toEqual([{ act: "ready" }, { act: "merge", head, method: "merge" }]);
  const [mergeCommit] = await f.host.merges();
  expect(await f.mergedHead()).toBe(head);

  expect(await placeOf(f)).toBe("completed");
  const base = await f.git("--git-dir", f.origin, "rev-parse", `${mergeCommit ?? ""}^1`);
  const policy = expect.stringMatching(/^sha256:[0-9a-f]{64}$/u);
  expect(await readLog(f)).toMatchObject([
    { type: "merge-word", entry: "ending", id: offer.ending },
    { type: "merge-word", entry: "word", id: given.word, head, branch: f.branch, base: "main", method: "merge", policy, endings: [offer.ending] },
    { type: "act", kind: "merge", namedBy: "arc review resolve", word: given.word,
      target: { repository: errandRepository, pullRequest: errandPull, base: "main", head, method: "merge" },
      evidence: { settings: base, method: policy, paths: 1, size: 1, review: expect.any(String), checks: 1, hostReview: 0, overlap: 0 } },
    { type: "close", landed: { repository: errandRepository, pullRequest: errandPull, head, mergeCommit } },
  ]);
}, testTimeout);
