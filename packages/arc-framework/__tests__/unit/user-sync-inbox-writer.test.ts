/**
 * Unit tests for the targeted `USER-INBOX` entry remover — the write-side
 * complement to errand completion. Removal is title-keyed, idempotent (a no-op
 * when the entry is absent), and targeted (a single entry excised, sibling
 * entries and the rest of the file byte-stable — never a parse-and-re-render).
 * The writer mirrors the parser's view of an entry: an H3 managed-entry block
 * within `## Errand` / `## Work Unit`, where the section runs to the next `## `
 * heading or `---` rule.
 */

import { describe, it, expect } from "vitest";

import {
  InboxMutationConflictError,
  inboxEntrySourceDigest,
  inspectInboxEntry,
  listExecuteBoundInboxEntries,
  mutateInboxEntries,
  removeInboxEntry,
  removeInspectedInboxEntry,
} from "../../src/lib/user-sync/inbox-writer.js";

/** A realistic inbox: two `## Errand` entries, one `## Work Unit` entry, a trailing tombstone. */
const INBOX = `# User Inbox

> _Personal capture surface for items to handle later._

## Errand

> _Single-step captures._

### \`[ ]\` **First atomic**

- _Observation:_ first.

### \`[ ]\` **Second atomic**

- _Observation:_ second.

## Work Unit

> _Multi-step captures._

### \`[ ]\` **A backlog item**

- WU_Target: foo

- _Observation:_ backlog body.

---

## Removed: An old thing

- _Section:_ Atomic
- _Removed:_ 2026-06-01T00:00:00.000Z
`;

const FIRST_MARKED = INBOX.replace(
  "### `[ ]` **First atomic**",
  "### `[ ]` **First atomic**\n\n- _Disposition:_ `execute-bound`",
);
const BOTH_MARKED = FIRST_MARKED.replace(
  "### `[ ]` **Second atomic**",
  "### `[ ]` **Second atomic**\n\n- _Disposition:_ `execute-bound`",
);

describe("mutateInboxEntries", () => {
  it("projects the visible execute-bound disposition for an Errand adoption read", () => {
    const sourceDigest = inboxEntrySourceDigest(INBOX, "First atomic");

    expect(inspectInboxEntry(FIRST_MARKED, "First atomic")).toEqual({
      title: "First atomic",
      sourceDigest,
      executeBound: true,
    });
  });

  it("lists all execute-bound captures in stable file order", () => {
    const firstDigest = inboxEntrySourceDigest(INBOX, "First atomic");
    const secondDigest = inboxEntrySourceDigest(INBOX, "Second atomic");

    expect(listExecuteBoundInboxEntries(BOTH_MARKED)).toEqual({
      entries: [
        { title: "First atomic", sourceDigest: firstDigest },
        { title: "Second atomic", sourceDigest: secondDigest },
      ],
      diagnostics: [],
    });
  });

  it("replays an exact unmark and removal without widening the write", () => {
    const sourceDigest = inboxEntrySourceDigest(INBOX, "First atomic");
    const unmarked = mutateInboxEntries(FIRST_MARKED, [
      { kind: "unmark", title: "First atomic", sourceDigest },
    ]);
    expect(unmarked.content).toBe(INBOX);
    expect(mutateInboxEntries(unmarked.content, [
      { kind: "unmark", title: "First atomic", sourceDigest },
    ])).toMatchObject({ changed: false, content: INBOX });

    const removed = mutateInboxEntries(FIRST_MARKED, [
      { kind: "remove", title: "First atomic", sourceDigest },
    ]);
    expect(removed.content).not.toContain("First atomic");
    expect(mutateInboxEntries(removed.content, [
      { kind: "remove", title: "First atomic", sourceDigest },
    ])).toMatchObject({ changed: false, content: removed.content });
  });

  it("removes a marked entry using the digest of its held generation", () => {
    const held = INBOX.replace(
      "- _Observation:_ first.",
      "- _Hold:_ `true`\n- _Created:_ `2026-06-01`\n\n- _Observation:_ first.",
    );
    const sourceDigest = inboxEntrySourceDigest(held, "First atomic");

    expect(inspectInboxEntry(FIRST_MARKED, "First atomic").sourceDigest).toBe(sourceDigest);
    expect(mutateInboxEntries(FIRST_MARKED, [
      { kind: "remove", title: "First atomic", sourceDigest },
    ]).content).not.toContain("First atomic");
  });

  it("rejects changed, missing, duplicate, and malformed entry preimages", () => {
    const sourceDigest = inboxEntrySourceDigest(INBOX, "First atomic");
    expect(() => mutateInboxEntries(INBOX.replace("first.", "changed."), [
      { kind: "unmark", title: "First atomic", sourceDigest },
    ])).toThrow(/source digest changed/);
    expect(() => mutateInboxEntries(INBOX, [
      { kind: "unmark", title: "Missing", sourceDigest },
    ])).toThrow(/Missing INBOX\.USER entry/);

    const duplicate = INBOX.replace(
      "## Work Unit",
      "### `[ ]` **First atomic**\n\n- _Observation:_ duplicate.\n\n## Work Unit",
    );
    expect(() => mutateInboxEntries(duplicate, [
      { kind: "unmark", title: "First atomic", sourceDigest },
    ])).toThrow(/Duplicate INBOX\.USER entry title/);

    const malformed = INBOX.replace("### `[ ]` **First atomic**", "### `[ ]` First atomic");
    expect(() => mutateInboxEntries(malformed, [
      { kind: "unmark", title: "Second atomic", sourceDigest: inboxEntrySourceDigest(INBOX, "Second atomic") },
    ])).toThrow(/Malformed INBOX\.USER entry heading/);
  });

  it("reports a stable conflict code when an entry generation changes", () => {
    const sourceDigest = inboxEntrySourceDigest(INBOX, "First atomic");
    let thrown: unknown;

    try {
      mutateInboxEntries(INBOX.replace("first.", "changed."), [
        { kind: "unmark", title: "First atomic", sourceDigest },
      ]);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(InboxMutationConflictError);
    expect(thrown).toMatchObject({ code: "source-digest-changed" });
  });

  it("reports a stable conflict code when an entry title is duplicated", () => {
    const sourceDigest = inboxEntrySourceDigest(INBOX, "First atomic");
    const duplicate = INBOX.replace(
      "## Work Unit",
      "### `[ ]` **First atomic**\n\n- _Observation:_ duplicate.\n\n## Work Unit",
    );
    let thrown: unknown;

    try {
      mutateInboxEntries(duplicate, [
        { kind: "unmark", title: "First atomic", sourceDigest },
      ]);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(InboxMutationConflictError);
    expect(thrown).toMatchObject({ code: "duplicate-entry-title" });
  });

  it("rejects a batch that repeats one title", () => {
    const sourceDigest = inboxEntrySourceDigest(INBOX, "First atomic");

    expect(() => mutateInboxEntries(INBOX, [
      { kind: "remove", title: "First atomic", sourceDigest },
      { kind: "unmark", title: "First atomic", sourceDigest },
    ])).toThrow(/Duplicate INBOX\.USER mutation title/);
  });

  it("applies mixed mutations without shifting a later entry", () => {
    const firstDigest = inboxEntrySourceDigest(INBOX, "First atomic");
    const secondDigest = inboxEntrySourceDigest(INBOX, "Second atomic");

    const result = mutateInboxEntries(BOTH_MARKED, [
      { kind: "remove", title: "First atomic", sourceDigest: firstDigest },
      { kind: "unmark", title: "Second atomic", sourceDigest: secondDigest },
    ]);

    expect(result.content).not.toContain("First atomic");
    expect(inspectInboxEntry(result.content, "Second atomic")).toEqual({
      title: "Second atomic",
      sourceDigest: secondDigest,
      executeBound: false,
    });
  });

  it("rejects malformed or legacy disposition fields", () => {
    const sourceDigest = inboxEntrySourceDigest(INBOX, "First atomic");
    const malformed = INBOX.replace(
      "### `[ ]` **First atomic**",
      "### `[ ]` **First atomic**\n- _Disposition:_ `execute-bound`",
    );
    expect(() => mutateInboxEntries(malformed, [
      { kind: "remove", title: "First atomic", sourceDigest },
    ])).toThrow(/Malformed INBOX\.USER disposition fields/);

    const legacy = FIRST_MARKED.replace(
      "- _Disposition:_ `execute-bound`",
      "- _Disposition:_ `execute-bound`\n- _Dispatch:_ `dispatch-7`",
    );
    // The read reports the unreadable entry instead of discarding the whole queue with it.
    const listing = listExecuteBoundInboxEntries(legacy);
    expect(listing.entries).toEqual([]);
    expect(listing.diagnostics).toEqual([expect.stringMatching(/Malformed INBOX\.USER disposition fields/)]);
  });

  it("names the offending descriptor and rule for each disposition-grammar defect", () => {
    /** The one diagnostic `listExecuteBoundInboxEntries` reports for a malformed first entry. */
    const defect = (content: string): string => {
      const [first] = listExecuteBoundInboxEntries(content).diagnostics;
      return first ?? "";
    };

    // The recurring field defect: a descriptor added ahead of the managed field displaces it from
    // body line 1. Naming only the entry is not actionable, so the key and the move are both stated.
    expect(defect(FIRST_MARKED.replace(
      "\n\n- _Disposition:_ `execute-bound`",
      "\n\n- _Blocked by:_ something\n\n- _Disposition:_ `execute-bound`",
    ))).toBe(
      "Malformed INBOX.USER disposition fields for 'First atomic': descriptor '_Blocked by:_' precedes "
      + "'_Disposition:_' at body line 1; move '_Blocked by:_' after the disposition.",
    );

    expect(defect(FIRST_MARKED.replace(
      "- _Disposition:_ `execute-bound`",
      "- _Disposition:_ `execute-bound`\n\n- _Disposition:_ `execute-bound`",
    ))).toContain("'_Disposition:_' appears 2 times at body lines 1, 3; keep exactly one");

    expect(defect(FIRST_MARKED.replace(
      "- _Disposition:_ `execute-bound`",
      "- _Disposition:_ `execute-bound`\n- _Dispatch:_ `dispatch-7`",
    ))).toContain("'_Dispatch:_' at body line 2 cannot accompany '_Disposition:_'; remove it");

    expect(defect(INBOX.replace(
      "### `[ ]` **First atomic**\n",
      "### `[ ]` **First atomic**\n- _Dispatch:_ `dispatch-7`\n",
    ))).toContain("is a retired field with no '_Disposition:_'");

    expect(defect(INBOX.replace(
      "### `[ ]` **First atomic**\n",
      "### `[ ]` **First atomic**\n- _Disposition:_ `execute-bound`\n",
    ))).toContain("the heading must be followed by one blank line, but body line 0 is");

    expect(defect(FIRST_MARKED.replace(
      "- _Disposition:_ `execute-bound`",
      "- _Disposition:_ `deferred`",
    ))).toContain("must read exactly - _Disposition:_ `execute-bound`, but body line 1 is");
  });

  it("keeps well-formed execute-bound entries when a sibling heading is malformed", () => {
    const secondDigest = inboxEntrySourceDigest(INBOX, "Second atomic");
    // Corrupt only the first heading; the second entry stays byte-identical.
    const corrupted = BOTH_MARKED.replace("### `[ ]` **First atomic**", "### `[ ]` First atomic");

    const listing = listExecuteBoundInboxEntries(corrupted);

    expect(listing.entries).toEqual([{ title: "Second atomic", sourceDigest: secondDigest }]);
    expect(listing.diagnostics).toEqual([expect.stringMatching(/Malformed INBOX\.USER entry heading/)]);
  });
});

describe("removeInboxEntry", () => {
  it("removes the title-matched entry and leaves siblings byte-stable", () => {
    const result = removeInboxEntry(INBOX, "Second atomic");

    expect(result.removed).toBe(true);
    expect(result.content).toBe(`# User Inbox

> _Personal capture surface for items to handle later._

## Errand

> _Single-step captures._

### \`[ ]\` **First atomic**

- _Observation:_ first.

## Work Unit

> _Multi-step captures._

### \`[ ]\` **A backlog item**

- WU_Target: foo

- _Observation:_ backlog body.

---

## Removed: An old thing

- _Section:_ Atomic
- _Removed:_ 2026-06-01T00:00:00.000Z
`);
  });

  it("removes the first entry in a section, preserving the section guidance", () => {
    const result = removeInboxEntry(INBOX, "First atomic");

    expect(result.removed).toBe(true);
    expect(result.content).toContain(`## Errand

> _Single-step captures._

### \`[ ]\` **Second atomic**
`);
    expect(result.content).not.toContain("First atomic");
  });

  it("removes the only entry in a section, preserving the section heading and trailing rule", () => {
    const result = removeInboxEntry(INBOX, "A backlog item");

    expect(result.removed).toBe(true);
    expect(result.content).toContain(`## Work Unit

> _Multi-step captures._

---
`);
    expect(result.content).not.toContain("A backlog item");
  });

  it("is an idempotent no-op when the title is absent", () => {
    const result = removeInboxEntry(INBOX, "No such entry");

    expect(result.removed).toBe(false);
    expect(result.content).toBe(INBOX);
  });

  it("leaves the rest of the file — other section, tombstones — untouched", () => {
    const result = removeInboxEntry(INBOX, "First atomic");

    // The Work Unit entry and the tombstone block survive verbatim.
    expect(result.content).toContain(`### \`[ ]\` **A backlog item**

- WU_Target: foo

- _Observation:_ backlog body.`);
    expect(result.content).toContain(`## Removed: An old thing

- _Section:_ Atomic
- _Removed:_ 2026-06-01T00:00:00.000Z`);
  });

  it("matches the title insensitive to surrounding whitespace", () => {
    const result = removeInboxEntry(INBOX, "  Second atomic  ");

    expect(result.removed).toBe(true);
    expect(result.content).not.toContain("Second atomic");
  });

  it("matches a title carrying backticks and punctuation verbatim", () => {
    const content = `## Errand

### \`[ ]\` **\`assess-spec-readiness\` — codify the check (draft/spec asymmetry)**

- _Observation:_ body.

### \`[ ]\` **Keeper**

- _Observation:_ keep me.
`;
    const result = removeInboxEntry(
      content,
      "`assess-spec-readiness` — codify the check (draft/spec asymmetry)",
    );

    expect(result.removed).toBe(true);
    expect(result.content).toContain("### `[ ]` **Keeper**");
    expect(result.content).not.toContain("assess-spec-readiness");
  });

  it("does not remove an H3 that falls outside an entry section (below a rule)", () => {
    // A non-canonical `---` between entries ends the section for the reader, so
    // the entry beneath it is out of view — the writer mirrors that and no-ops.
    const content = `## Work Unit

### \`[ ]\` **In section**

- _Observation:_ visible.

---

### \`[ ]\` **Below the rule**

- _Observation:_ orphaned by the stray rule.
`;
    const result = removeInboxEntry(content, "Below the rule");

    expect(result.removed).toBe(false);
    expect(result.content).toBe(content);
  });

  it("refuses to remove a same-title replacement with a different source digest", () => {
    const inspected = inspectInboxEntry(INBOX, "First atomic");
    const replacement = INBOX.replace("- _Observation:_ first.", "- _Observation:_ replacement.");

    expect(() => removeInspectedInboxEntry(
      replacement,
      inspected,
    )).toThrow(/source digest changed/iu);
  });

  it("makes repeated generation-qualified removal an idempotent no-op", () => {
    const inspected = inspectInboxEntry(INBOX, "First atomic");
    const first = removeInspectedInboxEntry(INBOX, inspected);

    expect(removeInspectedInboxEntry(first.content, inspected)).toEqual({
      content: first.content,
      removed: false,
    });
  });

  it("refuses generation-qualified removal when the title is duplicated", () => {
    const single = `## Errand

### \`[ ]\` **Same title**

- _Observation:_ one.
`;
    const inspected = inspectInboxEntry(single, "Same title");
    const duplicate = `${single}
### \`[ ]\` **Same title**

- _Observation:_ two.
`;

    expect(() => removeInspectedInboxEntry(duplicate, inspected))
      .toThrow("Duplicate INBOX.USER entry title 'Same title'.");
  });
});

describe("inspectInboxEntry", () => {
  it("keeps the source generation stable across LF and CRLF files", () => {
    expect(inspectInboxEntry(INBOX.replaceAll("\n", "\r\n"), "First atomic").sourceDigest)
      .toBe(inspectInboxEntry(INBOX, "First atomic").sourceDigest);
  });

  it("returns a digest-qualified generation that authorizes exact removal", () => {
    const inspected = inspectInboxEntry(INBOX, "First atomic");

    expect(inspected).toMatchObject({
      title: "First atomic",
      sourceDigest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u),
      executeBound: false,
    });
    expect(removeInspectedInboxEntry(INBOX, inspected)).toMatchObject({
      removed: true,
    });
  });

  it("keeps the source generation stable across execute-bound marking", () => {
    expect(inspectInboxEntry(FIRST_MARKED, "First atomic")).toEqual({
      ...inspectInboxEntry(INBOX, "First atomic"),
      executeBound: true,
    });
  });
});
