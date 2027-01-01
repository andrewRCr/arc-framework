/** a run handed over through the built command: the text, the answer, what is stored, and a second run over the first */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { AutonomySetResultSchema } from "../../src/lib/autonomy/set-result.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { AutonomyGrantSchema } from "../../src/lib/store/kinds/autonomy/index.js";
import { parseAutonomyLog } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { errandRepository, ERRAND_TIMEOUT_MS, openErrand, primaryReference, resultJson } from "../helpers/store-errand-fixture.js";
import { runArcNoTty, runArcWithStdin } from "./helpers.js";

const ADDRESS = "https://github.com/example/project.git", PLAN = "Use the linter's own fix.\n\n## Approved\n";

it("gives a run only on an answer to the text it printed, and replaces it only on another", async () => {
  const repo = await errandRepository(), config = join(repo.root, ".arc", "system", "arc-config.yml");
  const kept = (await readFile(config, "utf8")).split("\n").filter(line => !/^(?:autonomy\.ceiling|review\.standard_sources):/u.test(line)).join("\n");
  await writeFile(config, `${kept.trimEnd()}\nautonomy.ceiling: merge-ready\nreview.standard_sources: [delegated-agent]\n`);
  await repo.git(["commit", "-am", "Let a run be given"]);
  await repo.git(["push", "origin", "main"]);
  await repo.git(["config", `url.${repo.remote}.insteadOf`, ADDRESS]);
  await repo.git(["config", "remote.origin.url", ADDRESS]);
  const { checkout } = await openErrand(repo, "tidy-imports", "--intent", "Sort the imports.");
  const plan = join(repo.root, ".git", "plan.md");
  await writeFile(plan, PLAN);
  const set = ["autonomy", "set", "merge-ready", "--plan"], ask = async (args: string[], exitCode: number) =>
    AutonomySetResultSchema.parse(resultJson(await runArcNoTty([...args, "--json"], checkout), exitCode));
  const { owner } = (await repo.read(primaryReference("tidy-imports"))).reference;
  const stored = async () => ({ grant: AutonomyGrantSchema.parse(JSON.parse((await repo.read(recordReferences["work-item/autonomy-grant"](owner))).content)),
    entries: parseAutonomyLog((await repo.read(recordReferences["work-item/autonomy-log"](owner))).content).entries });

  // without --json a person reads the text, the advice beside it and the call to make on a yes
  const read = await runArcNoTty([...set, plan], checkout);
  expect(read).toMatchObject({ exitCode: 1, stdout: "" });
  const asked = await ask([...set, plan], 1);
  if (asked.outcome !== "confirmation-required") throw new Error(JSON.stringify(asked));
  expect(asked).toMatchObject({ operation: "autonomy-set", because: "not-answered", subject: { kind: "errand", slug: "tidy-imports" }, checkoutPath: checkout });
  expect(asked.generation).toBe(`errand-v1/tidy-imports/${asked.subject.claimId}`);
  for (const part of [asked.confirmation.text, asked.preflight.text, `arc autonomy set merge-ready --plan ${plan} --confirm ${asked.confirmation.id}`]) expect(read.stderr).toContain(part);
  expect(asked.recommendedPromptText).toContain(`--confirm ${asked.confirmation.id} --json`);
  await expect(stored()).rejects.toThrow();

  const given = await ask([...set, plan, "--confirm", asked.confirmation.id], 0), first = await stored();
  expect(given).toMatchObject({ outcome: "applied", replaced: null, owed: { stops: 0, decisions: 0 }, grant: { id: first.grant.id, generation: first.grant.generation } });
  expect(first.grant).toMatchObject({ confirmation: asked.confirmation, plan: PLAN, giver: { identity: "test-user", relayed: true },
    spanStart: await repo.git(["rev-parse", "HEAD"], checkout), coordinates: { publication: { repository: "example/project", changeRequest: null } } });
  expect(first.entries).toMatchObject([{ id: first.grant.generation, kind: "given", grant: first.grant.id }]);

  // the first answer is no answer to a second run, and the plan can come on stdin
  const stale = await ask([...set, plan, "--confirm", asked.confirmation.id], 1);
  expect(stale).toMatchObject({ outcome: "confirmation-required", because: "text-changed", confirmation: { text: expect.stringContaining("A yes ends it and puts this one in its place.") } });
  const over = async (args: string[], exitCode: number) => AutonomySetResultSchema.parse(resultJson(await runArcWithStdin([...set, "-", ...args, "--json"], checkout, "Sort by hand.\n"), exitCode));
  const again = await over([], 1);
  if (again.outcome !== "confirmation-required") throw new Error(JSON.stringify(again));
  expect(again.recommendedPromptText).toContain("with the same plan on stdin");
  expect(await over(["--confirm", again.confirmation.id], 0)).toMatchObject({ outcome: "applied", replaced: first.grant.id });
  const second = await stored();
  expect(second.grant).toMatchObject({ plan: "Sort by hand.\n", confirmation: again.confirmation });
  expect(second.entries).toMatchObject([{ id: first.grant.generation }, { kind: "ended", grant: first.grant.id }, { id: second.grant.generation, kind: "given", grant: second.grant.id }]);

  expect(await ask(["autonomy", "set", "task"], 1)).toMatchObject({ outcome: "refused", reason: "level-not-built" });
  expect(await ask(["autonomy", "set", "everything"], 1)).toMatchObject({ outcome: "error", error: { code: "locus.autonomy-set.input" } });
  expect(await stored()).toEqual(second);
}, ERRAND_TIMEOUT_MS);
