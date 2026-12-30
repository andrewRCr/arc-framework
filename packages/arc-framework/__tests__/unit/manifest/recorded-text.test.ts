import { describe, expect, it } from "vitest";

import { hashContent } from "../../../src/lib/manifest/hash.js";
import { findRecordedText } from "../../../src/lib/manifest/recorded-text.js";

describe("findRecordedText", () => {
  it("picks the text the manifest records, wherever it stands", () => {
    expect(findRecordedText(["new\n", undefined, "old\n"], hashContent("old\n"))).toBe("old\n");
  });

  it("picks nothing when no text is the recorded one", () => {
    expect(findRecordedText(["new\n", undefined], hashContent("old\n"))).toBeUndefined();
  });

  it("picks the first text present when the manifest records no hash", () => {
    expect(findRecordedText([undefined, "stored\n", "older\n"], undefined)).toBe("stored\n");
  });

  it.each([
    { name: "CRLF text of an LF install", text: "a\r\nb\r\n", recorded: "a\nb\n" },
    { name: "LF text of a CRLF install", text: "a\nb\n", recorded: "a\r\nb\r\n" },
  ])("accepts $name", ({ text, recorded }) => {
    expect(findRecordedText([text], hashContent(recorded))).toBe(text);
  });
});
