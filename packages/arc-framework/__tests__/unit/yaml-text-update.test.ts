/** editing a YAML file's text changes only the entries that differ */
import { describe, expect, it } from "vitest";
import { updateYamlText } from "../../src/lib/yaml-text-update.js";

const lines = (...text: string[]): string => `${text.join("\n")}\n`;

describe("updateYamlText", () => {
  it("returns the same text when it already says what is wanted", () => {
    const text = "a: 1   # one\n\n\nb: [x,y]";
    expect(updateYamlText(text, { b: ["x", "y"], a: 1 })).toBe(text);
  });
  it.each([
    { name: "an empty file", text: "", wanted: { a: { b: "c" } }, result: lines("a:", "  b: c") },
    { name: "a file with only comments", text: "# later\n", wanted: { a: 1 }, result: lines("# later", "a: 1") },
    { name: "a file that is only braces", text: "# hooks\n{}\n", wanted: { a: 1 }, result: lines("# hooks", "a: 1") },
    { name: "a file that is only braces and a comment", text: "{}  # none yet\n", wanted: { a: 1 }, result: lines("  # none yet", "a: 1") },
    { name: "a file that is only braces on one line", text: "{}\n", wanted: { a: 1, b: 2 }, result: lines("a: 1", "b: 2") },
    { name: "a marked file that is only braces", text: "---\n# hooks\n{}\n# end\n", wanted: { a: 1 }, result: lines("---", "# hooks", "a: 1", "# end") },
    { name: "a marked file with only comments", text: "---\n# later\n", wanted: { a: 1 }, result: lines("---", "# later", "a: 1") },
    { name: "a file without a final newline", text: "a: 1", wanted: { a: 1, b: 2 }, result: lines("a: 1", "b: 2") },
    { name: "an entry that holds nothing", text: lines("a:   # later", "b: 1"), wanted: { a: { c: 2 }, b: 1 }, result: lines("a:   # later", "  c: 2", "b: 1") },
    { name: "an empty map in braces", text: lines("a: {}  # none", "b: 1"), wanted: { a: { c: 2 }, b: 1 }, result: lines("a:  # none", "  c: 2", "b: 1") },
    { name: "an empty list in brackets", text: lines("a: []"), wanted: { a: [{ c: 2 }] }, result: lines("a:", "  - c: 2") },
    { name: "a list written on one line", text: lines("a: [x, 'y',]  # two"), wanted: { a: ["x", "y", "z"] }, result: lines("a: [x, 'y', z,]  # two") },
    { name: "a list level with its key", text: lines("a:", "- x", "b: 1"), wanted: { a: ["x", { c: 2, d: 3 }], b: 1 }, result: lines("a:", "- x", "- c: 2", "  d: 3", "b: 1") },
    { name: "a list whose items start on the next line", text: lines("a:", "  -", "    c: 1"), wanted: { a: [{ c: 1 }, { c: 2 }] }, result: lines("a:", "  -", "    c: 1", "  - c: 2") },
    { name: "an empty list on its own line", text: lines("a:", "  # none", "", "  []  # yet", "b: 1"), wanted: { a: ["x"], b: 1 }, result: lines("a:", "  # none", "", "  # yet", "  - x", "b: 1") },
    { name: "a list whose first item starts with a comment", text: lines("a:", "    - # pre-checks", "      b: 1"), wanted: { a: [{ b: 1 }, { b: 2 }] }, result: lines("a:", "    - # pre-checks", "      b: 1", "    - b: 2") },
    { name: "a file with a byte-order mark", text: "\uFEFFa: 1\n", wanted: { a: 1, b: 2 }, result: "\uFEFFa: 1\nb: 2\n" },
    { name: "text that spans lines", text: lines("a:", "  b: |", "    # text, not a comment", "    more", "", "# end"), wanted: { a: { b: "# text, not a comment\nmore\n", c: 1 } },
      result: lines("a:", "  b: |", "    # text, not a comment", "    more", "  c: 1", "", "# end") },
    { name: "a value inside braces", text: lines("a: {b: true, c: 1}  # flags"), wanted: { a: { b: false, c: 1 } }, result: lines("a: {b: false, c: 1}  # flags") },
    { name: "an entry to remove", text: lines("a:", "  b: 1", "  c:", "    - 2", "  # about d", "  d: 3"), wanted: { a: { b: 1, d: 3 } }, result: lines("a:", "  b: 1", "  # about d", "  d: 3") },
    { name: "a shared value elsewhere in the file", text: lines("x: &shared", "  y: 1", "a:", "  b: *shared"), wanted: { x: { y: 1 }, a: { b: { y: 1 }, c: 2 } },
      result: lines("x: &shared", "  y: 1", "a:", "  b: *shared", "  c: 2") },
    { name: "a map that takes in another", text: lines("x: &shared", "  y: 1", "a:", "  <<: *shared", "  z: 2"), wanted: { x: { y: 1 }, a: { y: 1, z: 2, c: 3 } },
      result: lines("x: &shared", "  y: 1", "a:", "  <<: *shared", "  z: 2", "  c: 3") },
  ])("edits $name", ({ text, wanted, result }) => {
    expect(updateYamlText(text, wanted)).toBe(result);
    const windows = updateYamlText(text.replaceAll("\n", "\r\n"), wanted);
    expect(windows).toBe(text.includes("\n") ? result.replaceAll("\n", "\r\n") : result);
  });
  it("keeps a comment block with the entries above it, and one after a blank line with what follows", () => {
    const text = lines("a:", "  b: 1", "  # - off", "", "    # deeper", "", "# about the rest");
    expect(updateYamlText(text, { a: { b: 1, c: 2 } })).toBe(lines("a:", "  b: 1", "  # - off", "", "    # deeper", "  c: 2", "", "# about the rest"));
    expect(updateYamlText(text, { a: { b: 1 }, c: 2 })).toBe(lines("a:", "  b: 1", "  # - off", "", "    # deeper", "c: 2", "", "# about the rest"));
  });
  it.each([
    { name: "a new entry inside braces", text: "a: {b: 1}\n", wanted: { a: { b: 1, c: 2 } } },
    { name: "a map added to a one-line list", text: "a: [{b: 1}]\n", wanted: { a: [{ b: 1 }, { c: 2 }] } },
    { name: "a shared value changed in one place", text: "x: &shared\n  y: 1\na: *shared\n", wanted: { x: { y: 1 }, a: { y: 1, c: 2 } } },
    { name: "the first entry of a list item, removed", text: "a:\n  - b: 1\n    c: 2\n", wanted: { a: [{ c: 2 }] } },
    { name: "an entry to remove that has a comment in it", text: "a: 1\nb: 2 # two\n", wanted: { a: 1 } },
    { name: "an entry another place takes in", text: "a:\n  - &one\n    b: 1\n    c: 2\n  - <<: *one\n    d: 3\n", wanted: { a: [{ b: 1 }, { b: 1, c: 2, d: 3 }] } },
    { name: "an entry taken in under a key that reads like its path", text: "a:\n  - &one\n    b: 1\n    c: 2\n  - <<: *one\na/0:\n  <<: *one\n",
      wanted: { a: [{ b: 1 }, { b: 1 }], "a/0": { b: 1, c: 2 } } },
    { name: "quoted text that runs onto a line with more on it", text: "a: {b: !!bool \"fal\\\n  se\", c: 1}  # flags\n", wanted: { a: { b: true, c: 1 } } },
    { name: "a date", text: "a: 1\nb: 2024-01-01\n", wanted: { a: 2, b: new Date("2025-01-01") } },
    { name: "text in a block", text: "a:\n  b: !!bool >- # why\n    false\n  # next\n", wanted: { a: { b: true } } },
    { name: "a shorter list", text: "a:\n  - 1\n  - 2\n", wanted: { a: [1] } },
    { name: "text turned into a map", text: "a: x\n", wanted: { a: { b: 1 } } },
    { name: "text that isn't YAML", text: "a: [\n", wanted: { a: 1 } },
  ])("gives up on $name", ({ text, wanted }) => {
    expect(updateYamlText(text, wanted)).toBeNull();
  });
});
