/** INBOX.USER captures selected by the work unit their `WU_Target` line names. */

import { describe, expect, it } from "vitest";

import { listInboxEntriesNamingTarget } from "../../../src/lib/user-sync/inbox-target.js";

const entry = (title: string, ...bullets: string[]): string =>
  ["### `[ ]` **" + title + "**", "", ...bullets, ""].join("\n");

const inbox = (errand: string[], workUnit: string[]): string =>
  ["# User Inbox", "", "## Errand", "", ...errand, "## Work Unit", "", ...workUnit].join("\n");

describe("listInboxEntriesNamingTarget", () => {
  it("selects the target spellings the store reads in file order, and reports the others as malformed captures", () => {
    const content = inbox([], [
      entry("Backticked line", "- `WU_Target: seam-lifecycle`", "- _Observation:_ one."),
      entry("Managed field", "- _WU_Target:_ `seam-lifecycle`"),
      entry("Managed field, bare value", "- _WU_Target:_ seam-lifecycle"),
      entry("Bare line", "- WU_Target: seam-lifecycle"),
    ]);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle")).toEqual({
      entries: [
        { title: "Backticked line", section: "Work Unit", held: false },
        { title: "Managed field", section: "Work Unit", held: false },
      ],
      diagnostics: [
        "INBOX.USER Work Unit entry \"Managed field, bare value\" is malformed: '- _WU_Target:_ seam-lifecycle' is not a WU_Target field ARC writes, which is - _WU_Target:_ `<value>` alone on its line",
        "INBOX.USER Work Unit entry \"Bare line\" is malformed: '- WU_Target: seam-lifecycle' is not a WU_Target field ARC writes, which is - _WU_Target:_ `<value>` alone on its line",
      ],
    });
  });

  it("reports a capture whose target line is not a list item as malformed, since it may name the target", () => {
    const content = inbox([], [
      entry("Paragraph line", "WU_Target: seam-lifecycle"),
      entry("Paragraph field", "_WU_Target:_ `seam-lifecycle (planned)`"),
    ]);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle")).toEqual({
      entries: [],
      diagnostics: [
        "INBOX.USER Work Unit entry \"Paragraph line\" is malformed: 'WU_Target: seam-lifecycle' names the managed field WU_Target outside the descriptor list under the heading, where it is never read",
        "INBOX.USER Work Unit entry \"Paragraph field\" is malformed: '_WU_Target:_ `seam-lifecycle (planned)`' names the managed field WU_Target outside the descriptor list under the heading, where it is never read",
      ],
    });
  });

  it("reports a target line outside every entry that is not a list item", () => {
    const content = inbox([], [entry("Before the rule", "- _Observation:_ one."), "---", "", "WU_Target: seam-lifecycle", "", "_WU_Target:_ `seam-locus`", ""]);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle")).toEqual({
      entries: [],
      diagnostics: ["A target line naming seam-lifecycle is not a list item, so no capture reads it: WU_Target: seam-lifecycle"],
    });
  });

  it("does not report a non-list target line inside a comment left unclosed", () => {
    const content = inbox([], [entry("Readable", "- _WU_Target:_ `seam-locus`"), "<!--", "WU_Target: seam-lifecycle", ""]);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle")).toEqual({ entries: [], diagnostics: [] });
  });

  it("reads a planned or provisional commitment suffix as the same target", () => {
    const content = inbox([], [
      entry("Planned hint", "- `WU_Target: seam-lifecycle (planned)`"),
      entry("Provisional hint", "- _WU_Target:_ `seam-lifecycle (provisional)`"),
    ]);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle").entries.map((found) => found.title))
      .toEqual(["Planned hint", "Provisional hint"]);
  });

  it("reports whether each selected capture is held", () => {
    const content = inbox([], [
      entry("Held for adoption", "- _Hold:_ `true`", "- _Created:_ `2026-10-11`", "", "- `WU_Target: seam-lifecycle`"),
      entry("Released hold", "- _Hold:_ `false`", "- `WU_Target: seam-lifecycle`"),
    ]);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle").entries).toEqual([
      { title: "Held for adoption", section: "Work Unit", held: true },
      { title: "Released hold", section: "Work Unit", held: false },
    ]);
  });

  it("selects a capture in the Errand section when it carries a target line", () => {
    const content = inbox([entry("Misfiled capture", "- _WU_Target:_ `seam-lifecycle`")], []);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle").entries).toEqual([
      { title: "Misfiled capture", section: "Errand", held: false },
    ]);
  });

  it("skips other targets, undecided targets, slug prefixes, and prose mentions", () => {
    const content = inbox([], [
      entry("Other target", "- `WU_Target: seam-locus`"),
      entry("Undecided", "- _WU_Target:_ `TBD`"),
      entry("Longer slug", "- `WU_Target: seam-lifecycle-followup`"),
      entry("Prose mention", "- _Routed from:_ the inbox (`WU_Target: seam-lifecycle`), housekeep drain."),
    ]);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle")).toEqual({ entries: [], diagnostics: [] });
    expect(listInboxEntriesNamingTarget(content, "seam").entries).toEqual([]);
  });

  it("reports a capture whose target item is nested under a descriptor as malformed", () => {
    const content = inbox([], [entry("Nested", "- _Observation:_ an example capture:", "  - `WU_Target: seam-lifecycle`")]);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle")).toEqual({
      entries: [],
      diagnostics: ["INBOX.USER Work Unit entry \"Nested\" is malformed: '- `WU_Target: seam-lifecycle`' names the managed field WU_Target outside the descriptor list under the heading, where it is never read"],
    });
  });

  it("ignores commented shape examples", () => {
    const content = inbox([], ["<!--", entry("Example", "- `WU_Target: seam-lifecycle`"), "-->", ""]);

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle")).toEqual({ entries: [], diagnostics: [] });
  });

  it("reports an entry it cannot read, since that entry may name the target", () => {
    const content = inbox([], [
      "### `[ ]` missing bold title",
      "",
      "- `WU_Target: seam-lifecycle`",
      "",
      entry("Readable", "- `WU_Target: seam-lifecycle`"),
    ]);

    const listing = listInboxEntriesNamingTarget(content, "seam-lifecycle");

    expect(listing.entries).toEqual([{ title: "Readable", section: "Work Unit", held: false }]);
    expect(listing.diagnostics).toEqual(["INBOX.USER Work Unit entry missing bold title: ### `[ ]` missing bold title"]);
  });

  it("lists a capture in a repeated section, as the store reads it, and once the sections merge", () => {
    const first = entry("First section", "- _WU_Target:_ `other`");
    const misplaced = entry("Second section", "- _WU_Target:_ `seam-lifecycle`");
    const duplicated = [inbox([], [first]), "## Work Unit", "", misplaced].join("\n");

    expect(listInboxEntriesNamingTarget(duplicated, "seam-lifecycle")).toEqual({
      entries: [{ title: "Second section", section: "Work Unit", held: false }],
      diagnostics: [],
    });
    expect(listInboxEntriesNamingTarget(inbox([], [first, misplaced]), "seam-lifecycle")).toEqual({
      entries: [{ title: "Second section", section: "Work Unit", held: false }],
      diagnostics: [],
    });
  });

  it("reports a target line past a rule that ends its section, then lists it once the rule is gone", () => {
    const before = entry("Before the rule", "- `WU_Target: seam-lifecycle`");
    const after = entry("After the rule", "- `WU_Target: seam-lifecycle`");

    expect(listInboxEntriesNamingTarget(inbox([], [before, "---", "", after]), "seam-lifecycle")).toEqual({
      entries: [{ title: "Before the rule", section: "Work Unit", held: false }],
      diagnostics: ["A line naming seam-lifecycle sits outside any readable inbox entry: - `WU_Target: seam-lifecycle`"],
    });
    expect(listInboxEntriesNamingTarget(inbox([], [before, after]), "seam-lifecycle").entries).toEqual([
      { title: "Before the rule", section: "Work Unit", held: false },
      { title: "After the rule", section: "Work Unit", held: false },
    ]);
  });

  it.each([["a wide marker gap", "-  _WU_Target:_ `seam-lifecycle`"], ["a tab after the marker", "-\t_WU_Target:_ `seam-lifecycle`"],
    ["a bare label with its value on the next line", "- WU_Target:\n`seam-lifecycle`"]])(
    "reports a target past a rule that ends its section when it is spelled with %s", (_spelling, line) => {
      const content = inbox([], [entry("Before the rule", "- _Observation:_ one."), "---", "", entry("After the rule", line)]);
      expect(listInboxEntriesNamingTarget(content, "seam-lifecycle").diagnostics).toEqual([
        `A line naming seam-lifecycle sits outside any readable inbox entry: ${line.replace(/^-\s+/u, "- ").replace("\n", " ")}`,
      ]);
    });

  it("reports an unbulleted target label whose value sits alone on the next line, in a capture or outside every entry", () => {
    const content = inbox([], [entry("Paragraph label", "_WU_Target:_", "`seam-lifecycle`"), "---", "", "_WU_Target:_", "`seam-lifecycle`", ""]);
    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle").diagnostics).toEqual([
      "INBOX.USER Work Unit entry \"Paragraph label\" is malformed: '_WU_Target:_' names the managed field WU_Target outside the descriptor list under the heading, where it is never read",
      "A target line naming seam-lifecycle is not a list item, so no capture reads it: _WU_Target:_ `seam-lifecycle`",
    ]);
  });

  it("reads removal tombstones after the sections as no target", () => {
    const content = [
      inbox([], [entry("Live", "- _WU_Target:_ `seam-lifecycle`")]),
      "## Removed: Retired capture",
      "",
      "- _Section:_ Work Unit",
      "- _Removed:_ 2026-10-01T00:33:26.897Z",
      "",
    ].join("\n");

    expect(listInboxEntriesNamingTarget(content, "seam-lifecycle")).toEqual({
      entries: [{ title: "Live", section: "Work Unit", held: false }],
      diagnostics: [],
    });
  });
});
