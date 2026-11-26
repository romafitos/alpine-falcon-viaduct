// main.ts — packs Alpine Falcon for make.fun.
//
// Run with Node 22.18+ (type stripping, standard library only):   node main.ts
//
// It writes a self-contained copy of the playable game and its four screenshots into the
// output folder (/output, or $MAKEFUN_OUTPUT_DIR when set), then asks the kit's dossier
// builder to summarise that folder for the judge. Nothing is downloaded, generated or
// timestamped, so two runs over the same checkout produce byte-identical output.

import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outRoot = process.env.MAKEFUN_OUTPUT_DIR || '/output';

/** Every file below `dir`, as sorted repo-relative paths (sorted so copy order never varies). */
function listFiles(dir: string): string[] {
  const found: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else found.push(relative(here, full).split(sep).join('/'));
    }
  };
  walk(dir);
  return found;
}

/** Copies `from` (a folder at the repo root) into the output folder, file by file. */
function copyFolder(from: string): number {
  const files = listFiles(join(here, from));
  for (const rel of files) {
    const target = join(outRoot, rel);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(here, rel), target);
  }
  return files.length;
}

function main(): void {
  for (const folder of ['game', 'screenshots']) {
    if (!existsSync(join(here, folder))) throw new Error(`main.ts: ${folder}/ is missing from the repository`);
  }
  mkdirSync(outRoot, { recursive: true });
  // start from a clean slate so stale files from an earlier run never leak into the hand-in
  for (const name of ['game', 'screenshots', 'dossier.json']) rmSync(join(outRoot, name), { recursive: true, force: true });

  const gameFiles = copyFolder('game');
  const shotFiles = copyFolder('screenshots');

  const dossier = buildDossier(outRoot, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outRoot, 'dossier.json'), dossier);
  console.log(`Alpine Falcon packed: ${gameFiles} game files, ${shotFiles} screenshots, dossier ${dossier.byteLength} bytes → ${outRoot}`);
}

main();
