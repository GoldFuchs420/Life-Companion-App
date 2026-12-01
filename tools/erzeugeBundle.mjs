/**
 * erzeugeBundle.mjs - bettet Migrations-/Seed-SQL als TS-Modul ein
 * (src/core/db/bundle.ts), damit die RN-Laufzeit ohne node:fs auskommt
 * (Bootstrap E2, FA-850..853). Regenerieren: npm run bundle:erzeugen.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quelle = [
  ['MIGRATIONEN_APP_BUNDLE', 'migrations/app'],
  ['MIGRATIONEN_PROFILE_BUNDLE', 'migrations/profile'],
  ['SEED_APP_BUNDLE', 'seed/app'],
  ['SEED_PROFILE_BUNDLE', 'seed/profile'],
];

function stepsVon(ordner) {
  return fs
    .readdirSync(path.join(root, ordner))
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: fs.readFileSync(path.join(root, ordner, name), 'utf-8') }));
}

function tsLiteral(text) {
  return '`' + String(text).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${') + '`';
}

const bloecke = quelle.map(([konstante, ordner]) => {
  const steps = stepsVon(ordner);
  if (steps.length === 0) throw new Error(`Keine SQL-Dateien in ${ordner}`);
  const eintraege = steps
    .map((s) => `  { name: '${s.name}', sql: ${tsLiteral(s.sql)} },`)
    .join('\n');
  return `export const ${konstante}: MigrationStep[] = [\n${eintraege}\n];`;
});

const inhalt = `/**
 * GENERIERTE DATEI - nicht manuell bearbeiten!
 * Erzeugt von tools/erzeugeBundle.mjs (npm run bundle:erzeugen): die SQL-
 * Schritte sind als Strings eingebettet, damit die RN-Laufzeit ohne node:fs
 * migrieren/seeden kann (Bootstrap E2, FA-850..853). source-of-truth bleibt
 * migrations/ bzw. seed/; der Bundle-Test prueft die Paritaet.
 */
import type { MigrationStep } from './migrate';

${bloecke.join('\n\n')}
`;

fs.writeFileSync(path.join(root, 'src/core/db/bundle.ts'), inhalt, 'utf-8');
console.log(`bundle.ts geschrieben (${bloecke.length} Gruppen)`);
