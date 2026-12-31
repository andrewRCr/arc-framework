/** the clone's open partial Errand joins the store's open work, and a marker that cannot be read is listed beside it */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import type { GitExec } from "../../../../src/lib/git/exec.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { readOpenWorkInClone } from "../../../../src/lib/inbox/index.js";
import type { StoreRefusal } from "../../../../src/lib/store/refusal.js";
import { fullErrandMarker, partialErrandMarker } from "../../../helpers/primary-checkout-markers.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";
import { makeTempRoot } from "../../../helpers/temp-repo.js";

const exec: GitExec = async () => { throw new Error("fatal: not a git repository"); };

/** a primary checkout as Git's files describe it, beside a store that holds one open design unit */
async function clone() {
  const checkoutRoot = await makeTempRoot("arc-open-work-");
  onTestFinished(() => rm(checkoutRoot, { recursive: true, force: true }));
  await mkdir(join(checkoutRoot, ".git"));
  const f = createReferenceFixture();
  const unit = await seed(f, f.reference("work-item/meta"));
  const stored = { type: "work-unit", name: unit.reference.owner.name, reference: unit.reference };
  return { f, checkoutRoot, stored, read: () => readOpenWorkInClone({ store: f.store, checkoutRoot, exec }) };
}

it("adds the open partial Errand by its name", async () => {
  const { checkoutRoot, stored, read } = await clone();
  await writeWorktreeMarker(checkoutRoot, partialErrandMarker("refresh-fixtures"));
  expect(success(await read())).toEqual({ items: [expect.objectContaining(stored), { type: "partial-errand", name: "refresh-fixtures" }], unread: [] });
});

it.each([["no Errand is open", null], ["a full Errand is, which the store holds", fullErrandMarker("tidy-notes")]])("adds nothing while %s", async (_case, marker) => {
  const { checkoutRoot, stored, read } = await clone();
  if (marker) await writeWorktreeMarker(checkoutRoot, marker);
  expect(success(await read())).toEqual({ items: [expect.objectContaining(stored)], unread: [] });
});

it("lists a damaged marker as unread beside the store's own unread items", async () => {
  const { f, checkoutRoot, stored, read } = await clone();
  const cohort = await seed(f, f.reference("cohort/document"));
  await f.plant(cohort.reference, "family-unreadable");
  const path = resolveWorktreeMarkerPath(checkoutRoot);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "{ damaged");
  expect(success(await read())).toEqual({ items: [expect.objectContaining(stored)],
    unread: [expect.objectContaining({ family: "cohort" }), { family: "partial-errand", reason: expect.stringContaining(path) }] });
});

it("lists a primary checkout that cannot be found as unread", async () => {
  const { f, stored } = await clone();
  const checkoutRoot = await makeTempRoot("arc-open-work-lost-");
  onTestFinished(() => rm(checkoutRoot, { recursive: true, force: true }));
  expect(success(await readOpenWorkInClone({ store: f.store, checkoutRoot, exec }))).toEqual({ items: [expect.objectContaining(stored)],
    unread: [{ family: "partial-errand", reason: expect.stringContaining("Cannot find the primary checkout") }] });
});

it("returns the store's refusal", async () => {
  const { checkoutRoot } = await clone();
  const refusal: StoreRefusal = { code: "unsupported", class: "terminal", case: "open-work", condition: "Not here.", remedy: { text: "Elsewhere." } };
  const store = { openWork: async () => ({ status: "refused" as const, refusal }) };
  expect(await readOpenWorkInClone({ store, checkoutRoot, exec })).toEqual({ status: "refused", refusal });
});
