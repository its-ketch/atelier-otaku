import { writeFile } from 'node:fs/promises';
import { buildFixtureSnapshot, FIXTURE_SNAPSHOT_PATH, loadFixtures } from './lib/fixtures.mjs';

const fixtures = await loadFixtures();
const snapshot = await buildFixtureSnapshot(fixtures);
await writeFile(FIXTURE_SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
console.log(`Fixture snapshot written (revision ${snapshot.revision}).`);
