/** merges a save into the stored text for the checkout's own file, drawing what clashes where a person settles it */
import { mergeEntryText } from "../concurrency/entry-merge.js";
import { BLANK_END, outcomeBlocks, type EntryListConfig, type OutcomeListConfig } from "../concurrency/entries.js";
import { mergeLineText, type MergeTextInput } from "../concurrency/line-merge.js";
import { drawLineDifferences, textLines } from "./checkout-differences.js";
import { createMarkerRenderer } from "./marker-render.js";

/** the merged text, which keeps the stored side of a clash, and the text to show instead where there is one */
export interface CheckoutText { readonly content: string; readonly clash?: { readonly content: string; readonly length: number } }

/**
 * merge by entries, and again by lines where entries clash. A list whose headings are its items is never merged again:
 * lines of two versions of one item can merge into a text that nobody wrote, and the clash would pass unseen.
 * @param input - the save's base, the stored text and the edited one
 * @param grammar - the kind's entry grammar, if it has one
 * @returns the merged text, with a drawing where a clash is left
 */
export function mergeCheckoutText(input: MergeTextInput, grammar: EntryListConfig | undefined): CheckoutText {
  const entry = grammar === undefined ? mergeLineText(input) : mergeEntryText(input, grammar);
  if (entry.wholeRecord !== undefined) return { content: entry.content, clash: drawWholeClash(input) };
  if (entry.conflicts.length === 0) return { content: entry.content };
  if (grammar?.shape === "outcomes") return { content: entry.content, clash: drawItemClashes(input, grammar) };
  const merged = mergeLineText(input);
  if (merged.conflicts.length === 0) return { content: merged.content };
  const renderer = createMarkerRenderer([merged.content, ...merged.conflicts.flatMap(conflict => [conflict.current.content, conflict.incoming.content])]);
  const drawn = mergeLineText({ ...input, conflictMarkers: { length: renderer.length,
    render: set => renderer.renderLines(set, { shows: "checkout" }) } });
  return { content: merged.content, clash: { content: drawn.content, length: renderer.length } };
}

function drawWholeClash(input: MergeTextInput): { content: string; length: number } {
  const renderer = createMarkerRenderer([input.current, input.incoming]);
  const drawn = renderer.renderLines({ length: renderer.length,
    current: { lines: textLines(input.current), label: input.currentLabel },
    incoming: { lines: textLines(input.incoming), label: input.incomingLabel },
  }, { shows: "checkout" });
  return { content: drawn.join("\n") + (input.incoming.endsWith("\n") ? "\n" : ""), length: renderer.length };
}

/** draw both whole versions of each item that clashes, and the lines that differ in a text around the items. merging the other
 * way round gives the same document with the edit's version of each clash, so the texts around the items are compared there. */
function drawItemClashes(input: MergeTextInput, config: OutcomeListConfig): { content: string; length: number } {
  const ours = mergeEntryText(input, config), theirs = mergeEntryText({ ...input, current: input.incoming, incoming: input.current }, config).content;
  const renderer = createMarkerRenderer([ours.content, theirs]), blocks = outcomeBlocks(theirs, config);
  const draw = (current: readonly string[], incoming: readonly string[]) => renderer.renderLines({ length: renderer.length,
    current: { lines: current, label: input.currentLabel }, incoming: { lines: incoming, label: input.incomingLabel } }, { shows: "checkout" });
  const content = outcomeBlocks(ours.content, config).map(({ kind, start, end }) => {
    const text = ours.content.slice(start, end);
    if (kind === "top" || kind === "last-list") {
      const other = blocks.find(block => block.kind === kind);
      return other === undefined ? text : drawLineDifferences(text, theirs.slice(other.start, other.end), draw);
    }
    const blank = BLANK_END.exec(text)?.[0] ?? "", item = text.slice(0, text.length - blank.length);
    const clash = ours.conflicts.find(({ location, current }) => location.kind === "entry" && current.content === item);
    if (clash === undefined) return text;
    // the carriage return of an item's last line stays with each version, since a marker's own line has none
    const ending = blank.startsWith("\r") ? "\r" : "";
    return draw(textLines(item + ending), textLines(clash.incoming.content + ending)).join("\n") + blank.slice(ending.length);
  }).join("");
  return { content, length: renderer.length };
}
