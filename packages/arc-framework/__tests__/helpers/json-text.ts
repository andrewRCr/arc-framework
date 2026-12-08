/** Text as it appears inside a JSON string, so a Windows path matches with its backslashes escaped. */
export function jsonText(text: string): string {
  return JSON.stringify(text).slice(1, -1);
}
