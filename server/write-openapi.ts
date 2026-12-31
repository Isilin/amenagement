import { writeFile } from 'node:fs/promises';

import { createApp, openApiDocument, type Deps } from './app.js';

// Only the description of the routes is read: no service is called.
const app = createApp({
  google: null,
  allowedEmails: new Set(),
  origin: undefined,
} as unknown as Deps);

await writeFile(
  'openapi.json',
  `${JSON.stringify(openApiDocument(app), null, 2)}\n`,
);
