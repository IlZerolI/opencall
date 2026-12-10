import fs from 'node:fs';
import { config } from './config.ts';
import { getDb } from './db.ts';

const reset = process.argv.includes('--reset');

if (reset) {
  if (config.isProd) {
    console.error('Refusing to reset the database when NODE_ENV=production.');
    process.exit(1);
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${config.databasePath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.rmSync(file);
      console.log(`removed ${file}`);
    }
  }
}

const db = getDb();
const migrations = db.prepare('SELECT name, applied_at FROM _migrations ORDER BY name').all() as {
  name: string;
  applied_at: string;
}[];
console.log(`Database: ${config.databasePath}`);
for (const m of migrations) console.log(`  ✓ ${m.name}  (${m.applied_at})`);
const counts = db
  .prepare(
    `SELECT
       (SELECT COUNT(*) FROM users) AS users,
       (SELECT COUNT(*) FROM opportunities) AS opportunities,
       (SELECT COUNT(*) FROM requirements) AS requirements`,
  )
  .get() as { users: number; opportunities: number; requirements: number };
console.log(`Users: ${counts.users}  Opportunities: ${counts.opportunities}  Requirements: ${counts.requirements}`);
db.close();
