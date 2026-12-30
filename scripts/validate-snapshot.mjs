import { readFile } from 'node:fs/promises';
import { canonicalJson, parseAndVerifySnapshot } from '../packages/shared/src/index.ts';
import { buildFixtureSnapshot, FIXTURE_SNAPSHOT_PATH, loadFixtures } from './lib/fixtures.mjs';

const raw = await readFile(FIXTURE_SNAPSHOT_PATH, 'utf8');
const snapshot = await parseAndVerifySnapshot(JSON.parse(raw));

const fixtures = await loadFixtures();
const expected = await buildFixtureSnapshot(fixtures);
if (canonicalJson(snapshot) !== canonicalJson(expected)) {
  console.error(
    'data/fixtures/snapshot.json is out of date with data/fixtures/fixtures.json. Run: node scripts/fixture-snapshot.mjs',
  );
  process.exit(1);
}

console.log(
  `Fixture snapshot valid: ${snapshot.products.length} products, ${snapshot.categories.length} categories, revision ${snapshot.revision}.`,
);
