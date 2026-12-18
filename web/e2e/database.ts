import path from 'path';

if (!process.env.E2E_DATABASE_PATH) {
  throw new Error('Set E2E_DATABASE_PATH to a copy of the database (never web/data/newsletter.db).');
}

export const E2E_DATABASE_PATH = path.resolve(process.env.E2E_DATABASE_PATH);
