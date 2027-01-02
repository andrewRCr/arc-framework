/** a design unit that was an Errand, and keeps a grant that only a newer build can read, through each change that takes all of its records */
import { expect, it } from "vitest";
import { ENTRIES, logOf } from "../fixtures/autonomy-log.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { errandToEnd, SLUG, toldBy } from "../helpers/store/errand-to-end.js";
import { nativeDecomposeFixture } from "../helpers/store/ref-decompose.js";
import { newerGrant, put } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { acquireDecomposeOrigin } from "../../src/lib/decompose/acquire-origin.js";
import { prepareDecomposePreflight } from "../../src/lib/decompose/preflight.js";
import { checkAutonomyAct } from "../../src/lib/autonomy/act-check.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { createKindRegistry, recordReferences } from "../../src/lib/store/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import type { RefStorePorts } from "../../src/lib/store/ports.js";

/** a store on the same repository whose build admits whatever grant a newer one would write */
const newerStore = (ports: RefStorePorts) => createRefStore({ ...ports, registry: createKindRegistry(PRODUCTION_REGISTRATIONS.filter(({ kind }) => !kind.endsWith("/autonomy-grant"))) });

/** promote an Errand whose grant a newer build wrote over, which the promotion leaves as it is */
async function promotedUnit() {
  const errand = await errandToEnd();
  await errand.give();
  await errand.add("aaaaaaaa", { ...ENTRIES.signal, text: `Left from ${SLUG}.` });
  await put(newerStore(errand.h.fixture.ports), errand.grant, newerGrant(3));
  toldBy(await errand.arc(["errand", "promote", SLUG, "--name", "wider-work", "--type", "feat", "--floor", "scale", "--class", "Light", "--json"]));
  const contents = async () => (await errand.stored()).map(record => record?.content);
  return { ...errand, contents, before: await contents() };
}

it("is reviewed and published as any other unit, with no change gate of the run that it had as an Errand", async () => {
  const errand = await errandToEnd(), head = await errand.git("rev-parse", "HEAD");
  const check = async (owner = errand.owner) => Promise.all(([{ kind: "review", head }, { kind: "publish", target: { repository: "owner/repo", base: "main", head } }] as const)
    .map(act => checkAutonomyAct({ store: errand.store, owner, checkoutRoot: errand.f.cwd, exec: errand.f.exec, identity: "test-user" }, { act, namedBy: "arc review resolve", generation: null, approval: null })));
  const given = await errand.give();
  await errand.add("aaaaaaaa", { ...ENTRIES.ended, grant: given.id });
  for (const answer of await check()) expect(answer).toMatchObject({ outcome: "refused", reason: "change-gate-owed" });
  toldBy(await errand.arc(["errand", "promote", SLUG, "--name", "wider-work", "--type", "feat", "--floor", "scale", "--class", "Light", "--json"]));
  const { reference: { owner } } = success(await errand.store.lookup({ kind: "slug", slug: SlugSchema.parse("wider-work") }));
  for (const answer of await check(owner)) expect(answer).toMatchObject({ outcome: "admitted", released: { by: "person" } });
}, 8 * CALL_LIMIT);

it("is renamed, and keeps its grant and its log as they are", async () => {
  const unit = await promotedUnit();
  const renamed = await unit.arc(["rename", "wider-work", "better-name", "--json"]);
  expect(renamed.result, renamed.stdout + renamed.stderr).toMatchObject({ status: "renamed" });
  expect(await unit.contents()).toEqual(unit.before);
  const shown = await unit.arc(["autonomy", "show", "better-name", "--json"]);
  expect(shown.result).toMatchObject({ outcome: "shown", grant: { state: "unreadable" }, log: { entries: [{ entry: { kind: "given" } }, { id: "aaaaaaaa" }] } });
}, 8 * CALL_LIMIT);

it("is reconciled, and keeps its grant and its log as they are", async () => {
  const unit = await promotedUnit();
  const reconciled = await unit.arc(["design-unit", "reconcile", "wider-work", "--apply", "--json"]);
  expect(reconciled.result, reconciled.stdout + reconciled.stderr).toMatchObject({ slug: "wider-work", status: "pending", dependency: { conflicts: [] } });
  expect(await unit.contents()).toEqual(unit.before);
}, 8 * CALL_LIMIT);

it("is split up, with the log among the records that are read", async () => {
  const h = await nativeDecomposeFixture("default"), { owner } = h.primary.reference;
  await put(h.store, recordReferences["work-item/autonomy-log"](owner), logOf(["00000001", ENTRIES.given]));
  await put(newerStore(h.ports), recordReferences["work-item/autonomy-grant"](owner), newerGrant(3));
  const acquired = await acquireDecomposeOrigin(h.ctx, "origin");
  if (acquired.status === "refused") throw new Error(JSON.stringify(acquired));
  expect(acquired.result.records.map(({ reference }) => reference.kind)).toContain("work-item/autonomy-log");
  expect(await prepareDecomposePreflight(h.ctx, "origin")).toMatchObject({ status: "ok" });
}, 4 * CALL_LIMIT);
