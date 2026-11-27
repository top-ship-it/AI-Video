// One line per call to an outside service (ElevenLabs, Claude), for the dashboard's "Usage & logs" page.
// factory/runs/usage.jsonl:  { at, service, kind, reel?, chars?, ok, error?, ... }
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const USAGE_FILE = path.join(ROOT, "factory", "runs", "usage.jsonl");

export function logUsage(entry) {
  try {
    fs.mkdirSync(path.dirname(USAGE_FILE), { recursive: true });
    fs.appendFileSync(USAGE_FILE, JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
  } catch { /* logging must never break a reel */ }
}
