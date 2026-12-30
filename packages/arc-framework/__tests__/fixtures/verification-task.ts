/** A singleton task list with one terminal verification parent. */
export function verificationTaskList(marker: " " | "x" | "~"): string {
  return `# Task List: Example\n\n${verificationPhase(1, marker)}`;
}

/** append a terminal verification phase while retaining existing tasks and cursor positions */
export function withClosedVerificationPhase(taskList: string, phase: number): string {
  return `${taskList.trimEnd()}\n\n${verificationPhase(phase, "x")}`;
}

function verificationPhase(phase: number, marker: " " | "x" | "~"): string {
  return `## **Phase ${phase}:** Verification\n\n### \`[${marker}]\` **${phase}.1 Verify the result**\n`;
}
