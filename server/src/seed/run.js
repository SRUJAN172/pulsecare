import { connectDB, disconnectDB } from '../config/db.js';
import { seedDatabase, DEMO_ACCOUNTS } from './seed.js';

try {
  await connectDB();
  await seedDatabase();
  console.table(DEMO_ACCOUNTS.map(({ role, email, password }) => ({ role, email, password })));
} catch (err) {
  console.error('[seed] failed:', err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
