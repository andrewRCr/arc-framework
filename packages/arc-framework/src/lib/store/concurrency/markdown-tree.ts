/** the Markdown parser the entry grammar reads an entry's structure with, the one Markdown dependency of this layer
 * apart from table padding */
import { fromMarkdown } from "mdast-util-from-markdown";

/** a parsed Markdown document's root */
export type MarkdownRoot = ReturnType<typeof fromMarkdown>;

/** one node of a parsed Markdown tree */
export type MarkdownNode = MarkdownRoot | MarkdownRoot["children"][number];

/** parse Markdown text into its syntax tree, every node carrying its source offsets
 * @param text - Markdown text
 * @returns the tree's root
 */
export function parseMarkdown(text: string): MarkdownRoot {
  return fromMarkdown(text);
}
