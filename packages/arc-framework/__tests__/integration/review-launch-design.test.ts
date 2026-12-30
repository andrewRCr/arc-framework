/** a launch that admits a criteria read gives that read the design it bound, as text */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { handleReviewChunkingResolve } from "../../src/handlers/review.js";
import { handleReviewLaunch } from "../../src/handlers/review-launch.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { writeMetaDesign } from "../../src/lib/store/kinds/meta/writers.js";
import { bindReviewFixRound } from "../../src/scripts/review-gate/core/review-fix-round.js";
import { RecordedReviewLaunchEnvelopeSchema, type ReviewLaunchRequest } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { timeLimit } from "../helpers/time-limit.js";

const project = "123e4567-e89b-42d3-a456-426614174099";
const branch = "topic/linked";
const marks = [{ locus: "Success Criteria > 1", state: "[x]", evidence: "source:example", deviation: null }];

async function launchCheckout(layered = false) {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const base = await git("rev-parse", "HEAD");
  await git("update-ref", "refs/remotes/origin/main", base);
  await git("switch", "-c", branch);
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n");
  await git("add", ".gitignore");
  await git("commit", "-m", "Implement example");
  await h.reference.seedProject(project);
  const design = layered ? ["spec-example-prd.md", "spec-example-rfc.md"] : ["spec-example.md"];
  const meta = await h.reference.seedMeta("example", { branch: null, design: layered ? [] : design, taskList: "tasks-example.md" },
    { kind: "active" }, { branches: [{ repository: project, ref: branch, linkedAs: "adopted", excluded: [] }] });
  const { owner } = meta.reference;
  const parts = layered
    ? [await h.reference.seed(recordReferences["work-item/companion"](owner, "spec-prd"), "# Design PRD\n"),
      await h.reference.seed(recordReferences["work-item/companion"](owner, "spec-rfc"), "# Design RFC\n")]
    : [await h.reference.seed(recordReferences["work-item/spec"](owner), "# Design\n")];
  if (layered) lifecycleSuccess(await h.reference.store.write({
    action: "put", reference: meta.reference, expected: meta.version, content: writeMetaDesign(meta.content, design),
    placement: { kind: "active" }, links: meta.links, provenance: { verb: "save", lifecycleAction: "edit" },
  }));
  await h.reference.seed(recordReferences["work-item/task-list"](owner),
    `# Task List\n\n- **Design:** ${design.join(", ")}\n\n## Success Criteria\n\n- [x] The change has an exact reviewed head.\n`);
  const run = async (handler: typeof handleReviewLaunch, request: unknown) => {
    const output: string[] = [];
    await handler("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
      write: value => output.push(value), setExitCode: () => {} }, undefined, { ...h.native, store: h.reference.store });
    return JSON.parse(output.join("")) as unknown;
  };
  const launch = async (options: Pick<ReviewLaunchRequest, "criteriaReaderUnavailable" | "postPublicationFixes" | "fixRound"> = {}) => {
    const target = { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha: await git("rev-parse", "HEAD") };
    const sizing = await run(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true, target });
    return run(handleReviewLaunch, { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", marks, ...options });
  };
  return { owner, parts, launch };
}

it("gives the criteria read the spec the launch bound, as text", async () => {
  const { parts: [spec], launch } = await launchCheckout();
  expect(await launch()).toMatchObject({ state: "recorded", payload: {
    launch: { artifacts: { design: [{ part: "spec", version: spec?.version }] }, criteriaRead: expect.any(Object) },
    design: [{ part: "spec", version: spec?.version, content: "# Design\n" }],
  } });
}, timeLimit("derived43790ms"));

it("gives the criteria read both companions of a layered design", async () => {
  const { parts: [prd, rfc], launch } = await launchCheckout(true);
  const result = await launch();
  expect(result).toMatchObject({ state: "recorded", payload: { design: [
    { part: "prd", version: prd?.version, content: "# Design PRD\n" },
    { part: "rfc", version: rfc?.version, content: "# Design RFC\n" },
  ] } });
}, timeLimit("derived43790ms"));

it("gives no design text where the launch admits no criteria read", async () => {
  const { launch } = await launchCheckout();
  const result = await launch({ criteriaReaderUnavailable: true });
  expect(result).toMatchObject({ state: "recorded", payload: { launch: { skippedReads: [{ read: "criteria", reason: "no-reader" }] } } });
  expect(result).not.toHaveProperty("payload.design");
}, timeLimit("derived43790ms"));

it("returns both bound design parts when a recorded fix round replays", async () => {
  const { owner, launch } = await launchCheckout(true);
  const fixId = "report-default";
  const answers = [{ fixId, shippedOutcomeChanged: true, addsDeferral: false }];
  const { payload } = RecordedReviewLaunchEnvelopeSchema.parse(await launch({ postPublicationFixes: answers }));
  expect(payload.design).toHaveLength(2);

  const fixRound = bindReviewFixRound({ repositoryId: project, owner, criteria: { pass: 1, findingIds: [fixId] }, answers });
  expect(await launch({ fixRound })).toMatchObject({ state: "recorded", payload: {
    launch: { id: payload.launch.id }, design: payload.design,
  } });
}, timeLimit("derived43790ms"));
