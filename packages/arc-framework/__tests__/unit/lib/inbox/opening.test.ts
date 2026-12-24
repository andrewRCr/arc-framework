/** what an entry opens with, and where its first sentence ends */
import { describe, expect, it } from "vitest";
import { firstSentence, openingSentence, readOpening } from "../../../../src/lib/inbox/opening.js";

const HEAD = "### `[ ]` **Title**\n\n- _Kind:_ `Fix`\n- _Id:_ `12345678`\n";
const under = (text: string): string => `${HEAD}\n${text}`;

describe("the opening", () => {
  it.each([
    ["a paragraph", "It fails for anyone.\n\n- _Observation:_ why", "It fails for anyone."],
    ["a paragraph over several lines", "It fails for anyone\nwho runs it. Always.\n\nMore.", "It fails for anyone who runs it. Always."],
    ["a line that a wrap starts with a number", "It has failed since\n2024. Nobody knew.", "It has failed since 2024. Nobody knew."],
    ["a paragraph that a list follows at once", "It fails.\n- one\n- two", "It fails."],
    ["a paragraph after a comment", "<!-- a note -->\nIt fails.", "It fails."],
    ["a paragraph with Windows line ends", "It fails\r\nhere.\r\n\r\nMore.", "It fails here."],
  ])("is %s", (_case, text, opening) => { expect(readOpening(under(text))).toBe(opening); });

  it.each([["a list item", "- _Observation:_ It fails."], ["a numbered item", "1. It fails."], ["a heading", "#### Why\n\nIt fails."], ["a quote", "> It fails."],
    ["a code block", "```\nIt fails.\n```"], ["an indented code block", "    It fails."], ["a table", "| It | fails. |"], ["a comment alone", "<!-- It fails. -->"], ["nothing", ""]])(
    "is missing when %s follows the fields", (_case, text) => {
      expect(readOpening(under(text))).toBeNull();
      expect(openingSentence(under(text))).toBeNull();
    });

  it("is read past a field that is written below it", () => {
    expect(readOpening(`### **Title**\n- _Id:_ \`12345678\`\n\nIt fails.\n\n- _Area:_ \`Tests\``)).toBe("It fails.");
  });
});

describe("its first sentence", () => {
  it.each([
    ["ends at its stop", "It fails.", " It should not."],
    ["ends at a question or an exclamation", "Why does it fail?!", " Nobody knows."],
    ["keeps the dots of a code name", "The file arc-config.yml of v1.2.3 breaks Node.js users.", " Fix it."],
    ["keeps an abbreviation", "Some commands, e.g. Route or i.e. Edit, fail vs. Save.", " Fix it."],
    ["keeps a stop before a word in lower case", "It prints etc. and stops.", " Fix it."],
    ["keeps a number after its abbreviation", "Check no. 5 fails.", " Fix it."],
    ["ends at a no that is an answer", "The answer is no.", " Fix it."],
    ["keeps what a code span holds", "Run `arc save. Then stop.` first.", " Fix it."],
    ["ends after a code span", "It breaks `arc save`.", " Fix it."],
    ["ends before a code span", "It breaks.", " `arc save` stops."],
    ["ends after a link", "It breaks [the guide](https://example.test/a.b?c=d).", " Fix it."],
    ["ends inside a link's text", "[It breaks.](https://example.test/a.b)", " Fix it."],
    ["ends after an address", "See https://example.test/a.b.", " Fix it."],
    ["ends inside quotes or brackets", "It says \"Not found.\"", " (It lies.) Fix it."],
    ["ends inside emphasis", "**It fails.**", " Fix it."],
  ])("%s", (_case, sentence, rest) => {
    expect(firstSentence(`${sentence}${rest}`)).toBe(sentence);
    expect(firstSentence(sentence)).toBe(sentence);
  });

  it("is the whole paragraph when nothing ends it", () => { expect(firstSentence("It fails for anyone")).toBe("It fails for anyone"); });

  it("shows up to 200 characters, and cuts a longer one at a word", () => {
    const exact = `${"word ".repeat(39)}ends.`, longer = `${"word ".repeat(60)}ends.`;
    expect(exact).toHaveLength(200);
    expect(openingSentence(under(exact))).toBe(exact);
    expect(openingSentence(under(longer))).toBe(`${"word ".repeat(40).trimEnd()}\u2026`);
    expect([...openingSentence(under("\u{1F600}".repeat(250))) ?? ""]).toHaveLength(200);
  });
});
