/** the ARC commands that a text tells its reader to run, and the CLI's own parser to try each of them on */
import type { Command } from "commander";
import ts from "typescript";
import { vi } from "vitest";
import { dispatchRegisteredCli } from "./registered-cli.js";

/** a command as a text names it, with a stand-in for each value that is filled in later. `isMention` marks one that is named
 * without anything after it, as a sentence about it does. */
export interface NamedCommand { readonly text: string; readonly argv: readonly string[]; readonly isMention: boolean }

/** what stands for a value: `<id>` in a text, and whatever a template fills in */
const VALUE = "value", FILLED = "<filled>";
const WORD = /^[a-z][a-z-]*$/u;

/** the CLI as it is registered, with every action taken out */
export interface CliParser {
  /** parse one command as the CLI would. a subcommand that a template fills in stands for each one that its group has, and one
   * of them has to take the rest.
   * @returns the parser's error code, or null when it accepts the command
   */
  readonly refuse: (argv: readonly string[]) => Promise<string | null>;
  /** find the commands that a text names. one in backticks is taken to the closing one; any other ends where its options do. */
  readonly namedIn: (text: string) => NamedCommand[];
}

/** load the registered CLI once for many commands */
export async function loadCliParser(): Promise<CliParser> {
  let loaded: Command | undefined;
  await dispatchRegisteredCli(["direction"], program => {
    loaded = program;
    for (const command of everyCommand(program)) command.exitOverride().configureOutput({ writeOut: () => undefined, writeErr: () => undefined }).action(() => undefined);
  }, async () => {
    // a hook prepares a real run, which parsing alone never starts
    const { Command: Registered } = await import("commander");
    vi.spyOn(Registered.prototype, "hook").mockReturnThis();
  });
  const program = loaded;
  if (program === undefined) throw new Error("The CLI registered no program");
  const parse = async (argv: readonly string[]): Promise<string | null> => {
    try { await program.parseAsync([...argv], { from: "user" }); return null; } catch (error) {
      if (error instanceof Error && "code" in error) return String(error.code);
      throw error;
    }
  };
  return {
    namedIn: text => readCommands(text, program),
    refuse: async argv => {
      const { words, command } = pathOf(argv, program), codes: (string | null)[] = [];
      if (command.commands.length === 0 || argv[words.length] !== VALUE) return parse(argv);
      for (const sub of command.commands) codes.push(await parse([...words, sub.name(), ...argv.slice(words.length + 1)]));
      return codes.includes(null) ? null : codes[0] ?? null;
    },
  };
}

function everyCommand(command: Command): Command[] { return [command, ...command.commands.flatMap(everyCommand)]; }

function readCommands(text: string, program: Command): NamedCommand[] {
  return [...text.matchAll(/(?<before>^|[^\w./-])arc (?=[a-z])/gmu)].flatMap(match => {
    const start = match.index + match[0].length, isQuoted = match.groups?.before === "`", close = text.indexOf("`", start);
    const tokens = (isQuoted && close > 0 ? text.slice(start, close) : text.slice(start).split("\n")[0] ?? "").match(/"[^"]*"|\S+/gu) ?? [];
    const taken = isQuoted ? tokens : tokensOfCommand(tokens, program), path = pathOf(taken, program).words;
    return taken.length === 0 ? [] : [{ text: `arc ${taken.join(" ")}`, argv: taken.map(standIn), isMention: taken.length === path.length }];
  });
}

/** the registered command that the tokens begin with */
function pathOf(tokens: readonly string[], program: Command): { words: readonly string[]; command: Command } {
  let command = program;
  const words: string[] = [];
  for (const token of tokens) {
    const next = command.commands.find(each => each.name() === token);
    if (next === undefined) break;
    command = next;
    words.push(token);
  }
  return { words, command };
}

/** take the tokens of a command that stands in a sentence without backticks. a word behind it is the sentence going on, unless
 * the command ends with that word or takes an option or a value after it: then it is a subcommand, known or not. */
function tokensOfCommand(tokens: readonly string[], program: Command): string[] {
  const bare = tokens.map(token => token.replace(/[.,;:)'"]+$/u, "")), { words, command } = pathOf(bare, program), taken: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = bare[index] ?? "", isLast = token !== tokens[index] || index === tokens.length - 1, before = bare[index - 1];
    const takesValue = before !== undefined && command.options.some(option => option.long === before && (option.required || option.optional));
    const goesOn = /^(?:--|<)/u.test(tokens[index + 1] ?? "");
    if (index >= words.length && !/^(?:--|<)/u.test(token) && !takesValue && !(index === words.length && WORD.test(token) && (isLast || goesOn))) break;
    taken.push(token);
    if (isLast) break;
  }
  return taken;
}

function standIn(token: string): string { return token.replace(/<[^>]*>/gu, VALUE).replace(/^"(.*)"$/u, "$1"); }

/** every text that a source file can print, a template's filled-in parts as `<filled>`, and each command it holds as an array */
export function textsIn(source: string): { texts: string[]; argvs: string[][] } {
  const texts: string[] = [], argvs: string[][] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node)) texts.push(node.text);
    if (ts.isTemplateExpression(node)) texts.push(node.head.text + node.templateSpans.map(({ literal }) => `${FILLED}${literal.text}`).join(""));
    if (ts.isArrayLiteralExpression(node) && node.elements[0] !== undefined && ts.isStringLiteralLike(node.elements[0]) && node.elements[0].text === "arc") {
      argvs.push(node.elements.slice(1).map(element => ts.isStringLiteralLike(element) ? element.text : VALUE));
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("messages.ts", source, ts.ScriptTarget.Latest, true));
  return { texts, argvs };
}
