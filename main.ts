// Starlight Prospector — the make.fun hand-in program.
//
// It copies this repository's game/ and screenshots/ into an output directory, then asks make.fun's vendored
// library (vendor/makefun-game.ts) to describe that directory as a dossier: the game's sources and the
// screenshot renders, packed into canonical JSON. The bounty's scorer recomputes that dossier from what is
// handed in, so the program writes buildDossier's bytes verbatim to <out>/dossier.json and changes nothing else.
//
// Run it locally from the repository root (Node 22 or newer; no install, no build — TypeScript runs as-is):
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// MAKEFUN_OUTPUT_DIR names the output directory and defaults to /output, where the grader expects the hand-in.
// On a DossierError (a game tree or screenshot set the bounty cannot hold) the message goes to stderr and the
// exit code is 1; any other failure is a bug or a broken environment and is rethrown with its stack.

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

/** The directory this file lives in, so the program behaves the same from any working directory. */
const repoDir = resolve(dirname(fileURLToPath(import.meta.url)));

/** Where the hand-in goes: the caller's MAKEFUN_OUTPUT_DIR, else the grader's conventional /output. */
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

/** The bounty's caps, read from its gate.json. Only text_max_bytes shapes the dossier's bytes. */
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/**
 * Copy one hand-in directory of the repository into the output directory. The old copy, if any, is cleared
 * first so that a file renamed or deleted since the last run cannot linger and be handed in by mistake.
 */
function copyInto(name: 'game' | 'screenshots'): void {
  const from = join(repoDir, name);
  const to = join(outputDir, name);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true, force: true });
}

function handIn(): void {
  mkdirSync(outputDir, { recursive: true });
  copyInto('game');
  copyInto('screenshots');

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outputDir, caps);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(err.message);
    process.exitCode = 1;
    return;
  }
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`Entry handed in: ${dossier.byteLength} bytes`);
}

handIn();
