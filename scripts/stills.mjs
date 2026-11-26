// Usage: node scripts/stills.mjs <CompositionId> <outDir> <frame> [<frame> ...]
// Bundles once and renders a PNG still for each frame (faster than many `remotion still` calls).
import path from "node:path";
import fs from "node:fs";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";

const [id, outDir, ...frames] = process.argv.slice(2);
if (!id || !outDir || !frames.length) {
  console.error("Usage: node scripts/stills.mjs <CompositionId> <outDir> <frame>...");
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const composition = await selectComposition({ serveUrl, id });
for (const [i, f] of frames.entries()) {
  const output = path.join(outDir, `${String(i + 1).padStart(2, "0")}_f${f}.png`);
  await renderStill({ serveUrl, composition, frame: Number(f), output });
  console.log("saved", output);
}
