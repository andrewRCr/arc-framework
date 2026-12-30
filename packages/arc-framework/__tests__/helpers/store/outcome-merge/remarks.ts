/** a few lines of a person's own text with a comment that opens on one line and closes on a later one, and how they change it */
import { below, type Random } from "./seeded.js";

/** the rows of a text, each a choice of words, and which of them stand inside its comment */
export interface Remark {
  readonly rows: readonly number[];
  /** the first and the last row inside the comment, undefined for a text without one */
  readonly hides: { readonly from: number; readonly to: number } | undefined;
  /** whether the comment's marks stand on lines of their own */
  readonly apart: boolean;
}

// a row that would be a heading is one only inside the comment, so no copy lets one out by itself
const ROWS = ["One thought.", "## No goal", "Another thought.", "### No entry", "", "What was left out.", "## No outcome"];

/** draw a text with a comment in it */
export function newRemark(random: Random): Remark {
  const rows = Array.from({ length: 5 + below(random, 6) }, () => below(random, ROWS.length)), from = below(random, rows.length - 1);
  return { rows, hides: { from, to: from + 1 + below(random, rows.length - 1 - from) }, apart: random() < 0.4 };
}

/** write a remark out
 * returns its lines, or an empty text for one that was taken out
 */
export function remarkText(remark: Remark | undefined): string {
  if (remark === undefined) return "";
  const { rows, hides, apart } = remark, [opens, closes] = apart ? ["<!--\n", "\n-->"] : ["<!-- ", " -->"];
  return rows.map((row, index) => {
    const words = ROWS[row] ?? "";
    if (hides === undefined || index < hides.from || index > hides.to) return words === "" ? "And so on." : words.replace(/^#+ /u, "");
    return `${index === hides.from ? opens : ""}${words}${index === hides.to ? closes : ""}`;
  }).join("\n");
}

/** move a comment's edge by one row or more, never past its other edge */
function withEdge(random: Random, remark: Remark, { from, to }: { from: number; to: number }): Remark {
  return random() < 0.5 ? { ...remark, hides: { from: below(random, to + 1), to } } : { ...remark, hides: { from, to: from + below(random, remark.rows.length - from) } };
}

/** change a remark as a person would, leaving its comment whole
 * param random - where the change is drawn from
 * param remark - the text before, undefined where there is none
 * returns the text after, undefined when it was taken out
 */
export function changedRemark(random: Random, remark: Remark | undefined): Remark | undefined {
  if (remark === undefined) return newRemark(random);
  const { rows, hides } = remark, at = below(random, rows.length), draw = random();
  if (draw < 0.15) return { ...remark, rows: rows.map((row, index) => index === at ? (row + 1 + below(random, ROWS.length - 1)) % ROWS.length : row) };
  if (draw < 0.25) {
    const moved = hides === undefined ? undefined : { from: at < hides.from ? hides.from + 1 : hides.from, to: at <= hides.to ? hides.to + 1 : hides.to };
    return { ...remark, rows: [...rows.slice(0, at), below(random, ROWS.length), ...rows.slice(at)], hides: moved };
  }
  if (draw < 0.35) {
    const left = rows.filter((_, index) => index !== at), moved = hides === undefined ? undefined : { from: at < hides.from ? hides.from - 1 : hides.from, to: at <= hides.to ? hides.to - 1 : hides.to };
    return left.length === 0 ? undefined : { ...remark, rows: left, hides: moved === undefined || moved.from > moved.to ? undefined : moved };
  }
  if (draw < 0.85) return hides === undefined ? { ...remark, hides: { from: at, to: rows.length - 1 } } : withEdge(random, remark, hides);
  if (draw < 0.88) return { ...remark, apart: !remark.apart };
  if (draw < 0.97) return { ...remark, hides: undefined };
  return undefined;
}
