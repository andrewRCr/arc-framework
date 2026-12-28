import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const filePath = () => process.env.SHELF_FILE ?? join(homedir(), ".shelf.json");

export function load() {
  if (!existsSync(filePath())) return { nextId: 1, books: [], loans: [] };
  return JSON.parse(readFileSync(filePath(), "utf8"));
}

export function save(data) {
  writeFileSync(filePath(), JSON.stringify(data, null, 2) + "\n");
}
