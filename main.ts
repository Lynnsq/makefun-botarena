// BotArena submission packer (Node 22).
// Copies game/, screenshots/ and dossier.json into /output (or $OUTPUT_DIR).
// No build step: the app is pure static files and runs from game/index.html.
import { cpSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.OUTPUT_DIR || '/output';

mkdirSync(outDir, { recursive: true });

for (const entry of ['game', 'screenshots']) {
  const src = join(root, entry);
  if (existsSync(src)) cpSync(src, join(outDir, entry), { recursive: true });
}

const dossier = join(root, 'dossier.json');
if (existsSync(dossier)) copyFileSync(dossier, join(outDir, 'dossier.json'));

console.log('BotArena packed to', outDir);
