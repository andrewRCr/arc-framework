/** a project that lets no merge be given ahead lands its Errands as it did before that was possible */
import { expect, it } from "vitest";
import { CALLS_BEFORE_GIVEN_AHEAD } from "../fixtures/errand-landing-calls.js";
import { errandSlug } from "../helpers/landing-errand.js";
import { landByAsking } from "../helpers/landing-calls.js";
import { ask, runStep, type WordAnswer } from "../helpers/given-ahead-landing.js";

it("keeps no log of its asks, a withdrawal included, and sends the calls it always sent", async () => {
  const answers: WordAnswer[] = [];
  const { f, calls } = await landByAsking(async (d, at) => {
    answers.push(at === "change gate" ? await ask(d, "change-gate") : at === "merge ask" ? await ask(d, "other")
      : await runStep<WordAnswer>(d, { argv: ["arc", "errand", "merge-word", "withdraw", errandSlug, "--json"] }));
  });
  expect(answers).toMatchObject([{ state: "not-offered", code: "step-off", ending: null }, { state: "not-offered", code: "other-ask", ending: null },
    { state: "nothing-to-withdraw", code: "step-off" }]);
  // every path that any stored state ever held, so a log that was written and then removed would show too
  const stored = await f.git("rev-list", "--objects", "--glob=refs/arc/*");
  expect(stored).toMatch(/landed-fix/u);
  expect(stored).not.toMatch(/autonomy-log/u);
  expect(calls).toEqual(CALLS_BEFORE_GIVEN_AHEAD);
}, 600_000);
