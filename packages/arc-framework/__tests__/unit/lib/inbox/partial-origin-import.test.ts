/** Title-based partial bindings survive ID stamping without admitting changed captures. */
import { expect, it } from "vitest";
import { createInboxHarness } from "../../../helpers/inbox-harness.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";
import { settleStorePartialCapture } from "../../../../src/handlers/errand-entry-storage.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";

const original = "## Errand\n\n### **Concern**\n- _Created:_ `2026-01-01`\n\n<!-- Example identity:\n- _Id:_ `deadbeef`\n-->\nOriginal capture\n";
const bindings = ["\n", "\r\n"].flatMap(newline => ([
  { title: "Concern", legacyTitle: "Concern",
    digest: "sha256:08670f971dbf15741764547d60f673f442d5d7faef727fa3c26c5f93bf087265",
    stampedDigest: "sha256:4dafe4c04a5017eefb312ca078f69e48b4c6d68b1e45db2e8ff8ae1e60fec7b4" },
  { title: "Outer **inner** tail", legacyTitle: "Outer",
    digest: "sha256:2866c664a53b05130eeacf00fbbf4d4621a5630cbc5980a06f4431800b46f6ab",
    stampedDigest: "sha256:e2c2cfdbe0020fe393c45998257c009949a791e536c89d0fe2bb70437d257e16" },
] as const).map(binding => ({ newline, ...binding })));

it.each(bindings)("settles unchanged $title after ID stamping through its original binding with $newline endings", async ({ newline, title, legacyTitle, digest }) => {
  const h = createInboxHarness(), originalCapture = original.replace("**Concern**", `**${title}**`).replaceAll("\n", newline);
  await seed(h.fixture, h.fixture.reference("personal/inbox"), originalCapture);
  expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [{ title }] });
  const result = await settleStorePartialCapture({ errand: "small-fix", originEntry: legacyTitle, originEntrySourceDigest: digest, parentCheckoutPath: null }, h.context);
  expect(result).toMatchObject({ outcome: { kind: "applied" }, disposition: "removed" });
  expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [] });
});

it.each(bindings)("retains $title whose prose changed after ID stamping with $newline endings", async ({ newline, title, legacyTitle, digest }) => {
  const h = createInboxHarness(), originalCapture = original.replace("**Concern**", `**${title}**`).replaceAll("\n", newline);
  const stamped = await seed(h.fixture, h.fixture.reference("personal/inbox"), originalCapture);
  success(await h.context.store.write({ action: "put", reference: stamped.reference, expected: stamped.version,
    content: stamped.content.replace("Original capture", "Edited capture"), provenance: { verb: "edit", lifecycleAction: "edit" } }));
  expect(await settleStorePartialCapture({ errand: "small-fix", originEntry: legacyTitle, originEntrySourceDigest: digest, parentCheckoutPath: null }, h.context))
    .toMatchObject({ disposition: "retained" });
  expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [{ raw: expect.stringContaining("Edited capture") }] });
});

it.each(bindings)("keeps the original digest for $title with a legacy ID and $newline endings", async ({ newline, title, legacyTitle, stampedDigest: digest }) => {
  const h = createInboxHarness(), originalCapture = original.replace("**Concern**", `**${title}**`)
    .replace("- _Created:_ `2026-01-01`", "- _Created:_ `2026-01-01`\n- _Id:_ `12345678`").replaceAll("\n", newline);
  await seed(h.fixture, h.fixture.reference("personal/inbox"), originalCapture);
  expect(await settleStorePartialCapture({ errand: "small-fix", originEntry: legacyTitle, originEntrySourceDigest: digest, parentCheckoutPath: null }, h.context))
    .toMatchObject({ disposition: "removed" });
  expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [] });
});

it.each(["\n", "\r\n"])("retains ambiguous historical titles without removing either current identity with %j endings", async (newline) => {
  const h = createInboxHarness(), originalCapture = original.replace("**Concern**", "**Outer **inner** tail**").replaceAll("\n", newline);
  const digest = "sha256:2866c664a53b05130eeacf00fbbf4d4621a5630cbc5980a06f4431800b46f6ab";
  const saved = await seed(h.fixture, h.fixture.reference("personal/inbox"), originalCapture);
  success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version,
    content: `${saved.content}${newline}### **Outer **other** ending**${newline}- _Id:_ \`12345678\`${newline}${newline}Other concern${newline}`,
    provenance: { verb: "edit", lifecycleAction: "edit" } }));
  const before = success(await h.context.store.version());
  expect(await settleStorePartialCapture({ errand: "small-fix", originEntry: "Outer", originEntrySourceDigest: digest, parentCheckoutPath: null }, h.context))
    .toMatchObject({ disposition: "retained" });
  expect(success(await h.context.store.version())).toBe(before);
  expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [{ title: "Outer **inner** tail" }, { title: "Outer **other** ending" }] });
});

it.each(["capture", "queue"])("retains the provider condition and remedy when partial %s settlement refuses, then retries", async boundary => {
  const h = createInboxHarness(); await h.inbox("personal");
  const listed = await listInbox({ list: "personal" }, h.context);
  if (listed.state === "refused" || !listed.entries[0]) throw new Error("No partial capture");
  const row = listed.entries[0], { store } = h.context, read = store.read.bind(store), list = store.list.bind(store);
  const unavailable = { status: "refused" as const, refusal: { code: "namespace-corrupt" as const, class: "terminal" as const, namespace: "personal" as const,
    condition: "Capture state needs repair.", remedy: { text: "Restore the personal namespace, then retry this close." } } };
  let broken = true;
  store.read = input => broken && input.reference.kind === (boundary === "capture" ? "personal/inbox" : "personal/errand-queue") ? Promise.resolve(unavailable) : read(input);
  store.list = input => broken && boundary === "queue" && input.kinds?.includes("personal/errand-queue") === true ? Promise.resolve(unavailable) : list(input);
  const binding = { errand: "small-fix", originEntry: boundary === "capture" ? `personal:${row.id}` : null,
    originEntryVersion: row.version, parentCheckoutPath: null };
  const before = success(await h.context.store.version());
  expect(await settleStorePartialCapture(binding, h.context)).toMatchObject({ outcome: { kind: "refused",
    entryRefusal: { code: "namespace-corrupt", condition: "Capture state needs repair.",
      remedy: { text: "Restore the personal namespace, then retry this close." } } } });
  expect(success(await h.context.store.version())).toBe(before);
  broken = false;
  expect(await settleStorePartialCapture(binding, h.context)).toMatchObject({ outcome: { kind: boundary === "capture" ? "applied" : "idempotent" } });
});
