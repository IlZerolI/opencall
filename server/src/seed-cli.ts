import { getDb } from './db.ts';
import { seedIfEmpty } from './seed.ts';

const db = getDb();
await seedIfEmpty(db);
const counts = db
  .prepare(
    `SELECT (SELECT COUNT(*) FROM opportunities) AS opportunities,
            (SELECT COUNT(*) FROM requirements) AS requirements,
            (SELECT COUNT(*) FROM users) AS users`,
  )
  .get() as { opportunities: number; requirements: number; users: number };
console.log(
  `Opportunities: ${counts.opportunities} · Requirements: ${counts.requirements} · Users: ${counts.users}`,
);
db.close();
