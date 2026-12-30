/** the records that a merge keeps its clashes in, the same for every entry list */
import type { TextConflictRecord } from "../conflict.js";
import type { ListEntry } from "./entries.js";
import type { MergeTextInput } from "./line-merge.js";

/** record that both sides changed one entry apart
 * @param input - the merge, for the record and its sides' labels
 * @param id - the entry's ID
 * @param base - the entry as both sides found it, or undefined when both added it
 * @param current - the current side's version
 * @param incoming - the incoming side's version
 * @returns the conflict, with each version's text and the section it stands in
 */
export function entryConflict(input:MergeTextInput,id:string,base:ListEntry|undefined,current:ListEntry,incoming:ListEntry): TextConflictRecord {
  return {record:input.record,location:{kind:"entry",id},base:base?.bytes ?? "",baseSection:base?.section ?? null,
    current:{content:current.bytes,section:current.section,label:input.currentLabel},
    incoming:{content:incoming.bytes,section:incoming.section,label:input.incomingLabel}};
}

/** record that both sides changed one text apart, over everything from the first line in which they differ
 * @param input - the merge, for the record and its sides' labels, with the text's three versions
 * @returns the conflict, whose lines count from the text's first
 */
export function textConflict(input: MergeTextInput): TextConflictRecord {
  const [base, current, incoming] = [input.base, input.current, input.incoming].map(text => text === "" ? [] : text.replace(/\n$/u, "").split("\n")) as [string[], string[], string[]];
  const apart = current.findIndex((line, index) => line !== incoming[index] || line !== base[index]), start = apart === -1 ? current.length : apart;
  const rest = (lines: readonly string[]) => lines.slice(start).join("\n");
  return { record: input.record, location: { kind: "hunk", start, end: base.length }, baseVersion: input.baseVersion,
    currentLines: current.length - start, incomingLines: incoming.length - start, base: rest(base),
    current: { content: rest(current), label: input.currentLabel }, incoming: { content: rest(incoming), label: input.incomingLabel } };
}

/** place the line conflicts of a part of the base document in the whole of it
 * @param conflicts - conflicts whose line ranges count from the part's first line
 * @param lineOf - gives the line of the base document that a line of the part is
 * @returns the conflicts with line ranges of the base document
 */
export function mapConflicts(conflicts:TextConflictRecord[],lineOf:(line:number)=>number): TextConflictRecord[] {
  return conflicts.map((conflict)=> {
    if (!("baseVersion" in conflict)) return conflict;
    const {start,end} = conflict.location;
    return {...conflict,location:{kind:"hunk",start:lineOf(start),end:end === start ? lineOf(start) : lineOf(end-1)+1}};
  });
}
