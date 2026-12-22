// Decodes a server-action body with React's own decoder. Run with `--conditions=react-server`, which the server
// half requires; vitest can't load it in-process. Reads the encoded body on stdin, prints JSON with every key it kept.
import { createRequire } from 'node:module';
import { join } from 'node:path';

const load = createRequire(import.meta.url);
const { decodeReply } = load(
  join(process.cwd(), 'node_modules/next/dist/compiled/react-server-dom-webpack/server.edge.js'),
);
let body = '';
process.stdin.on('data', (chunk) => (body += chunk));
process.stdin.on('end', async () => {
  const decoded = await decodeReply(body, {});
  process.stdout.write(
    JSON.stringify(decoded, (_key, value) => (value === undefined ? '__undefined__' : value)),
  );
});
