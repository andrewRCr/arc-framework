/** claim refusals name the materialization route supported by the checkout marker */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { writeWorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { SlugSchema, type Slug } from "../../../../src/lib/kernel/index.js";
import { readAdoptionClaim } from "../../../../src/lib/store/projection/adoption-claim.js";
import { ProjectionAdmissionSchema } from "../../../../src/lib/store/projection-admission.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";

const markerOrigin = { spawnedByArc: true, spawningIdentity: "andrew", createdAt: new Date(0).toISOString() };
const workUnitCommand = "arc materialize <slug> --here";
const errandCommand = "arc errand materialize <slug>";

it.each([
  {
    label: "a design unit",
    subject: { kind: "work-unit", name: "missing-unit", uid: "11111111-1111-4111-8111-111111111111" },
    commands: ["arc materialize missing-unit --here"],
  },
  {
    label: "an Errand",
    subject: { kind: "errand", slug: "missing-errand", claimId: "a".repeat(32) },
    commands: ["arc errand materialize missing-errand", "continue in the allocated checkout"],
  },
  { label: "a checkout without a marker", subject: null, commands: [workUnitCommand, errandCommand] },
] as const)("names the materialize route for $label in live and captured refusals", async ({ subject, commands }) => {
  const checkout = await mkdtemp(join(tmpdir(), "arc-adoption-claim-"));
  onTestFinished(() => rm(checkout, { recursive: true, force: true }));
  const { store } = createReferenceFixture();
  let claim: Slug | null = null;
  if (subject?.kind === "work-unit") {
    claim = SlugSchema.parse(subject.name);
    await writeWorktreeMarker(checkout, { ...markerOrigin, createdFor: subject });
  } else if (subject?.kind === "errand") {
    claim = SlugSchema.parse(subject.slug);
    await writeWorktreeMarker(checkout, { ...markerOrigin, createdFor: subject, provisioning: "ready" });
  }
  const input = { checkout, store, claim, context: {} };
  const live = await readAdoptionClaim(input);
  const local = ProjectionAdmissionSchema.shape.local.parse({
    path: ".arc/active/notes-example.md", source: "file", layoutActive: "flat", viewInFlight: { mode: "mine", pins: [] },
    claim, marker: subject === null ? null : {
      kind: "current", subject, provisioning: subject.kind === "errand" ? "ready" : null, husk: false,
    },
    indexedMetadata: [], prospectiveMetadata: [],
  });
  const captured = await readAdoptionClaim({ ...input, checkout: join(checkout, "without-marker"), local });
  expect(captured).toEqual(live);
  expect(live.kind).toBe("refused");
  if (live.kind !== "refused") throw new Error("Expected the claim to be missing");
  for (const command of commands) expect(live.mark.remedy.text).toContain(command);
  if (subject?.kind === "errand") expect(live.mark.remedy.text).not.toContain("--here");
  if (subject?.kind === "work-unit") expect(live.mark.remedy.text).not.toContain(errandCommand);
});

it("names both generic commands when the marker's design-unit name is unusable", async () => {
  const checkout = await mkdtemp(join(tmpdir(), "arc-adoption-claim-"));
  onTestFinished(() => rm(checkout, { recursive: true, force: true }));
  await writeWorktreeMarker(checkout, { ...markerOrigin, wuName: "Old Work Unit" });
  const result = await readAdoptionClaim({ checkout, store: createReferenceFixture().store, claim: null, context: {} });
  expect(result).toMatchObject({ kind: "refused", mark: { remedy: { text: expect.stringContaining(workUnitCommand) } } });
  if (result.kind !== "refused") throw new Error("Expected the claim to be missing");
  expect(result.mark.remedy.text).toContain(errandCommand);
  expect(result.mark.remedy.text).not.toContain("Old Work Unit");
});
