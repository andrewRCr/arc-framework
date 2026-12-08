/** Shell-safe rendering for CLI-owned decomposition workflow and recovery commands. */

/** Quote one opaque decomposition command operand for POSIX-shell display. */
function renderV3DecomposeCommandArgument(value: string): string {
  return /^[A-Za-z0-9_./:@+-]+$/u.test(value)
    ? value
    : `'${value.replaceAll("'", "'\"'\"'")}'`;
}

function renderCommand(argv: readonly string[]): string {
  return argv.map(renderV3DecomposeCommandArgument).join(" ");
}

/** Render one already-structured decomposition argv without reconstructing its operands. */
export function renderV3DecomposeArgv(argv: readonly string[]): string {
  return renderCommand(argv);
}
