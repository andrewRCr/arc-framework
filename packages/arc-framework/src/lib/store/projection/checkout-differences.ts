/** Draw every difference between a held stampless save and the current stored text. */
import { isDeepStrictEqual } from "node:util";
import { diffIndices } from "node-diff3";
import type { SideLabel } from "../conflict.js";
import { createMarkerRenderer } from "./marker-render.js";

/** Retain the file's common lines and final-newline choice, drawing every differing span. */
export function drawCheckoutDifferences(input: {
  current: string; incoming: string; currentLabel: SideLabel; incomingLabel: SideLabel;
}): { content: string; length: number } {
  const renderer = createMarkerRenderer([input.current, input.incoming]);
  const draw = (current: readonly string[], incoming: readonly string[]) => renderer.renderLines({ length: renderer.length,
    current: { lines: current, label: input.currentLabel }, incoming: { lines: incoming, label: input.incomingLabel } }, { shows: "checkout" });
  const lines = textLines(input.incoming);
  // a hold between two texts of the same lines still needs a person to end it
  const content = isDeepStrictEqual(textLines(input.current), lines) ? draw(lines, lines).join("\n") + (input.incoming.endsWith("\n") ? "\n" : "")
    : drawLineDifferences(input.current, input.incoming, draw);
  return { content, length: renderer.length };
}

/** draw each span in which two texts differ, keeping the edited one's common lines and final newline */
export function drawLineDifferences(stored: string, edited: string,
  draw: (current: readonly string[], incoming: readonly string[]) => readonly string[]): string {
  const current = textLines(stored), incoming = textLines(edited);
  const result: string[] = [];
  let cursor = 0;
  for (const range of diffIndices(current, incoming)) {
    const [start, count] = range.buffer1;
    const [otherStart, otherCount] = range.buffer2;
    result.push(...incoming.slice(cursor, otherStart));
    result.push(...draw(current.slice(start, start + count), incoming.slice(otherStart, otherStart + otherCount)));
    cursor = otherStart + otherCount;
  }
  result.push(...incoming.slice(cursor));
  return result.join("\n") + (edited.endsWith("\n") ? "\n" : "");
}

/** split a text into its lines, without an empty one for its final newline */
export function textLines(content: string): string[] {
  return content === "" ? [] : (content.endsWith("\n") ? content.slice(0, -1) : content).split("\n");
}
