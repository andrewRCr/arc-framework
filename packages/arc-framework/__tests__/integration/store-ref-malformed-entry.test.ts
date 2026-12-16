/** A stored list holding one entry this build's grammar refuses stays listed, and writes to it refuse naming that entry. */
import { expect, it } from "vitest";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { ENTRY_REGISTRATIONS } from "../../src/lib/store/kinds/entry-registration.js";
import { createKindRegistry } from "../../src/lib/store/registry.js";
import { MALFORMED_ENTRY_REMEDY } from "../../src/lib/store/kinds/entry-list.js";

const good = (id: string): string => `### \`[ ]\` **Readable ${id}**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`${id}\`\n\nProse.`;
const broken = "### `[ ]` **Broken**\n- _Created:_ `2026-01-01`\n- _Id:_ `22222222`\n- _Hold:_ `maybe`\n\nProse.";
const badHeader = "## Memories\n\n**A title that never closes**\n_Remove when: done._\n_Id:_ `12345678`\n\nBody.\n";

it("lists a personal inbox a newer writer left with an entry this grammar refuses, and refuses writes naming it", async () => {
  // the fixture's registry declares no entry-list parsers, standing in for a writer whose grammar accepts both records
  const f = await createRefFixture();
  const inbox = f.reference("personal/inbox"), memory = f.reference("personal/working-memory");
  const content = `## Errand\n\n${good("11111111")}\n\n${broken}\n`;
  for (const [reference, bytes] of [[inbox, content], [memory, badHeader]] as const) {
    success(await f.store.write({ action: "put", expected: null, provenance: testProvenance, reference, content: bytes }));
  }
  const registry = f.ports.registry, parsers = createKindRegistry(ENTRY_REGISTRATIONS);
  if (registry === undefined) throw new Error("expected the fixture's registry");
  const store = createRefStore({ ...f.ports, registry: { ...registry,
    "personal/inbox": { ...registry["personal/inbox"], parser: parsers["personal/inbox"].parser },
    "personal/working-memory": { ...registry["personal/working-memory"], parser: parsers["personal/working-memory"].parser } } });

  const listing = success(await store.list({ family: "personal" }));
  if (listing.status !== "complete") throw new Error(`expected a complete listing, got ${listing.status}`);
  expect(listing.records.find((record) => record.reference.kind === "personal/inbox")).toMatchObject({ content });
  expect(listing.records.some((record) => record.reference.kind === "personal/working-memory")).toBe(false);
  expect(listing.diagnostics).toEqual([expect.objectContaining({ kind: "malformed" })]);

  const stored = success(await store.read({ reference: inbox }));
  expect(stored).toMatchObject({ content });
  expect(await store.write({ action: "put", expected: stored.version, provenance: testProvenance, reference: inbox,
    content: `${content}\n${good("33333333")}\n` })).toMatchObject({ status: "refused", refusal: { code: "record-malformed",
    condition: expect.stringContaining("Entry 22222222 (Errand): Invalid Hold entry value: maybe"), remedy: { text: MALFORMED_ENTRY_REMEDY } } });
  expect(success(await store.read({ reference: inbox }))).toMatchObject({ content, version: stored.version });
});
