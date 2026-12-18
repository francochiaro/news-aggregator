import path from 'path';

const DEFAULT_E2E_DATABASE =
  '/private/tmp/claude-501/-Users-francochiaro/7ad30286-5ec9-436b-84b1-c9496a5b8469/scratchpad/db/e2e.db';

export const E2E_DATABASE_PATH = path.resolve(process.env.E2E_DATABASE_PATH ?? DEFAULT_E2E_DATABASE);
