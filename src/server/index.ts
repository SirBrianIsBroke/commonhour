import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { ProposalStore } from './store.js';
import { createApp } from './app.js';
const path = process.env.DB_PATH ?? 'data/commonhour.db';
mkdirSync(dirname(path), { recursive: true });
const store = new ProposalStore(path),
  port = Number(process.env.PORT ?? 5183),
  app = await createApp(store, process.env.PUBLIC_ORIGIN ?? `http://127.0.0.1:${port}`);
await app.listen({ port, host: '127.0.0.1' });
process.stdout.write(`Commonhour is open at http://127.0.0.1:${port}\n`);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    await app.close();
    store.close();
    process.exit(0);
  });
