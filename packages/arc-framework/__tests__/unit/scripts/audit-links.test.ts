/** Link targets, heading anchors, and file selection for the installed-layout link audit. */

import { fromMarkdown } from "mdast-util-from-markdown";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  auditLinks,
  headingAnchors,
  selectLinkAuditFiles,
  type LinkAuditIo,
  type MarkdownParseCache,
} from "../../../src/scripts/audit-links.js";

vi.mock("mdast-util-from-markdown", { spy: true });
beforeEach(() => vi.resetAllMocks());

function fixtureIo(files: Record<string, string>, directories: readonly string[] = []): LinkAuditIo {
  return {
    readFile(path) {
      const content = files[path];
      if (content === undefined) throw new Error(`no content for ${path}`);
      return content;
    },
    kind(path) {
      if (files[path] !== undefined) return "file";
      return directories.includes(path) ? "directory" : null;
    },
  };
}

const target = "# Target\n\n## Known Section\n\n## Use `arc check` \u00a7 Gates \u2014 now\n";

describe("headingAnchors", () => {
  it("derives the anchors GitHub renders for headings, numbering repeats", () => {
    expect([...headingAnchors(`${target}\n### Notes\n\nNotes\n-----\n`)]).toEqual([
      "target", "known-section", "use-arc-check--gates--now", "notes", "notes-1",
    ]);
  });

  it("skips a numbered slug an earlier heading already holds", () => {
    expect([...headingAnchors("## Retry\n\n## Retry-1\n\n## Retry\n\n## Retry\n")]).toEqual([
      "retry", "retry-1", "retry-2", "retry-3",
    ]);
  });

  it("includes HTML anchor ids and names", () => {
    const anchors = headingAnchors('<a id="custom"></a>\n\nText <a name="legacy"></a> here.\n');
    expect(anchors.has("custom")).toBe(true);
    expect(anchors.has("legacy")).toBe(true);
  });

  it("ignores inline and unterminated HTML comments", () => {
    const markdown = [
      'Text <!-- <a id="inline"></a> --> <a id="visible"></a>.',
      "",
      "<!--",
      '<a name="unfinished"></a>',
    ].join("\n");
    expect([...headingAnchors(markdown)]).toEqual(["visible"]);
  });

  it("ignores heading-like lines inside fenced code", () => {
    expect([...headingAnchors("```md\n# Not a heading\n```\n")]).toEqual([]);
  });
});

describe("auditLinks", () => {
  it("parses each distinct content once across audits that share a cache", () => {
    const cache: MarkdownParseCache = new Map();
    const content = "[Guide](guide.md)";
    const io = fixtureIo({
      "a/source.md": content,
      "a/guide.md": "# Guide",
      "b/source.md": content,
      "b/other.md": "[Reference](reference.md)",
    });

    expect(auditLinks(["a/source.md"], io, cache).diagnostics).toEqual([]);
    expect(auditLinks(["b/source.md", "b/other.md"], io, cache).diagnostics).toEqual([
      "b/source.md:1:1: broken link -> guide.md",
      "b/other.md:1:1: broken link -> reference.md",
    ]);
    expect(fromMarkdown, "parse the two distinct documents once each").toHaveBeenCalledTimes(2);
  });

  it("uses the same parse for a document's links and its target anchors", () => {
    const io = fixtureIo({
      "source.md": "[Guide](guide.md#guide)",
      "guide.md": "# Guide\n\n[Missing](missing.md)",
    });

    expect(auditLinks(["source.md", "guide.md"], io).diagnostics).toEqual([
      "guide.md:3:1: broken link -> missing.md",
    ]);
    expect(fromMarkdown, "parse the guide once for both its links and anchors").toHaveBeenCalledTimes(2);
  });

  it("skips link parsing without link syntax and still checks targeted anchors", () => {
    const io = fixtureIo({
      "source.md": "[Guide](guide.md#guide) [Missing](guide.md#missing)",
      "guide.md": "# Guide",
      "notes.md": "# Notes\n\nSee <https://example.com> or write to team@example.com.",
    });

    expect(auditLinks(["source.md", "guide.md", "notes.md"], io).diagnostics).toEqual([
      "source.md:1:25: missing anchor -> guide.md#missing",
    ]);
    expect(fromMarkdown, "parse only the link source and its anchor target").toHaveBeenCalledTimes(2);
  });

  it.each([
    "/.arc/active/meta-example.md", "/.arc/backlog/planned/example/draft-example.md",
    "/.arc/completed/old/cohort-group.md", "/.arc/%61ctive/./meta-example.md",
  ])("refuses normalized movable targets before existence feedback: %s", url => {
    const source = ".arc/reference/source.md";
    const io = fixtureIo({ [source]: `[x](${url})` });
    expect(auditLinks([source], io).diagnostics).toEqual([`${source}:1:1: link to movable artifact -> ${url}`]);
  });

  it("checks ignored targets in one batch and preserves the tracked user README", () => {
    const source = ".arc/reference/source.md";
    const privateTarget = ".arc/user/alice/private.md";
    const readme = ".arc/user/README.md";
    const io = fixtureIo({
      [source]: "[first](/.arc/user/alice/private.md)\n[again](../user/alice/./private.md)\n[users](/.arc/user/README.md)\n",
      [privateTarget]: "# Private\n", [readme]: "# Users\n",
    });
    const observed: string[][] = [];
    const result = auditLinks([source], { ...io, ignoredTargets(paths) {
      observed.push([...paths]);
      return new Set([privateTarget]);
    } });
    expect(result).toEqual({ pass: false, diagnostics: [
      `${source}:1:1: link to ignored ARC path -> /.arc/user/alice/private.md`,
      `${source}:2:1: link to ignored ARC path -> ../user/alice/./private.md`,
    ] });
    expect(observed).toEqual([[privateTarget, readme]]);
  });

  it("keeps lifecycle prefix lookalikes and ordinary tracked README targets linkable", () => {
    const source = ".arc/reference/source.md";
    const io = fixtureIo({
      [source]: "[one](/.arc/active-other/meta-example.md) [two](/.arc/active/README.md)",
      ".arc/active-other/meta-example.md": "# Example", ".arc/active/README.md": "# Active",
    });
    expect(auditLinks([source], io)).toEqual({ pass: true, diagnostics: [] });
  });
  it("passes links, images, and definitions that name existing files, directories, and headings", () => {
    const io = fixtureIo({
      ".arc/a/source.md": [
        "See [the target](target.md), [its section](target.md#known-section), and",
        "[the gate](./target.md#use-arc-check--gates--now). ![diagram](../img/flow.png)",
        "See [the folder](../b/) and [the reference][ref].",
        "",
        "[ref]: ../b/other.md#other",
        "",
      ].join("\n"),
      ".arc/a/target.md": target,
      ".arc/b/other.md": "# Other\n",
      ".arc/img/flow.png": "png",
    }, [".arc/b"]);
    expect(auditLinks([".arc/a/source.md"], io)).toEqual({ pass: true, diagnostics: [] });
  });

  it("refuses missing indexed sources with repair guidance and keeps auditing other files", () => {
    const missing = ".arc/a/missing file.md";
    const present = ".arc/a/source.md";
    const io = fixtureIo({ [present]: "See [it](gone.md).\n" });
    const missingIo: LinkAuditIo = {
      ...io,
      readFile(path) {
        if (path === missing) throw Object.assign(new Error("missing"), { code: "ENOENT" });
        return io.readFile(path);
      },
    };

    expect(auditLinks([missing, present], missingIo)).toEqual({
      pass: false,
      diagnostics: [
        `${missing}: indexed Markdown file is missing from the working tree; stage its deletion or restore the file`,
        `${present}:1:5: broken link -> gone.md`,
      ],
    });
  });

  it("preserves permission failures instead of presenting them as missing files", () => {
    const error = Object.assign(new Error("permission denied"), { code: "EACCES" });
    const io: LinkAuditIo = {
      readFile() { throw error; },
      kind() { return "file"; },
    };

    expect(() => auditLinks([".arc/a/source.md"], io)).toThrow(error);
  });

  it("reports a link to a missing file at its position", () => {
    const io = fixtureIo({ ".arc/a/source.md": "# Source\n\nSee [it](missing.md).\n" });
    expect(auditLinks([".arc/a/source.md"], io).diagnostics).toEqual([
      ".arc/a/source.md:3:5: broken link -> missing.md",
    ]);
  });

  it("reports a fragment that names no heading in the target", () => {
    const io = fixtureIo({
      ".arc/a/source.md": "See [it](target.md#unknown-section).\n",
      ".arc/a/target.md": target,
    });
    expect(auditLinks([".arc/a/source.md"], io).diagnostics).toEqual([
      ".arc/a/source.md:1:5: missing anchor -> target.md#unknown-section",
    ]);
  });

  it("reports comment-only fragments and resolves live anchors in the same HTML block", () => {
    const io = fixtureIo({
      ".arc/a/source.md": "[Commented](target.md#commented)\n[Live](target.md#live)\n",
      ".arc/a/target.md": [
        '<div title="<!--">',
        '<a name="live"></a>',
        "<!--",
        '<a id="commented"></a>',
        "-->",
        "</div>",
      ].join("\n"),
    });
    expect(auditLinks([".arc/a/source.md"], io).diagnostics).toEqual([
      ".arc/a/source.md:1:1: missing anchor -> target.md#commented",
    ]);
  });

  it("checks reference definitions", () => {
    const io = fixtureIo({ ".arc/a/source.md": "See [it][ref].\n\n[ref]: gone.md\n" });
    expect(auditLinks([".arc/a/source.md"], io).diagnostics).toEqual([
      ".arc/a/source.md:3:1: broken link -> gone.md",
    ]);
  });

  it("resolves percent-encoded paths and fragments", () => {
    const io = fixtureIo({
      ".arc/a/source.md": "See [it](my%20target.md#known-section).\n",
      ".arc/a/my target.md": target,
    });
    expect(auditLinks([".arc/a/source.md"], io).pass).toBe(true);
  });

  it("resolves a path without its query string and still checks the fragment", () => {
    const io = fixtureIo({
      ".arc/a/source.md": [
        "See [raw](target.md?plain=1), [raw section](target.md?plain=1#known-section),",
        "and [raw missing](target.md?plain=1#unknown).",
        "",
      ].join("\n"),
      ".arc/a/target.md": target,
    });
    expect(auditLinks([".arc/a/source.md"], io).diagnostics).toEqual([
      ".arc/a/source.md:2:5: missing anchor -> target.md?plain=1#unknown",
    ]);
  });

  it("reports a link that leaves the repository without probing outside it", () => {
    const io = fixtureIo({ ".arc/a/source.md": "See [host file](../../../etc/hosts).\n" });
    const guarded: LinkAuditIo = {
      readFile: io.readFile,
      kind(path) {
        if (path.startsWith("..")) throw new Error(`probed outside the repository: ${path}`);
        return io.kind(path);
      },
    };
    expect(auditLinks([".arc/a/source.md"], guarded).diagnostics).toEqual([
      ".arc/a/source.md:1:5: link leaves the repository -> ../../../etc/hosts",
    ]);
  });

  it("skips external links, in-file fragments, and code", () => {
    const io = fixtureIo({
      ".arc/a/source.md": [
        "See [docs](https://example.com), [mail](mailto:x@example.com), and [below](#nowhere).",
        "",
        "Inline `[code](missing.md)` stays literal.",
        "",
        "```md",
        "[fenced](missing.md)",
        "```",
        "",
      ].join("\n"),
    });
    expect(auditLinks([".arc/a/source.md"], io)).toEqual({ pass: true, diagnostics: [] });
  });

  it("leaves fragments into non-Markdown targets unchecked", () => {
    const io = fixtureIo({
      ".arc/a/source.md": "See [line ten](run.sh#L10).\n",
      ".arc/a/run.sh": "#!/bin/sh\n",
    });
    expect(auditLinks([".arc/a/source.md"], io).pass).toBe(true);
  });
});

describe("selectLinkAuditFiles", () => {
  it("keeps tracked installed-layout Markdown outside the archive and template sources", () => {
    expect(selectLinkAuditFiles([
      ".arc/system/rules.md",
      ".arc/active/meta-example.md",
      ".arc/completed/2026/meta-old.md",
      ".arc/reference/templates/template-spec.md",
      ".arc/reference/brief.template.md",
      ".arc/system/arc-checks.yml",
      "packages/arc-framework/arc/system/rules.md",
      "README.md",
    ])).toEqual([".arc/active/meta-example.md", ".arc/system/rules.md"]);
  });
});
