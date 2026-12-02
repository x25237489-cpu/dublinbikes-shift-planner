import http from 'node:http';
import { handleRequest } from '../worker/index.js';

const port = Number(process.env.PORT ?? 10000);
const maxBodyBytes = 8192;

const server = http.createServer(async (incoming, outgoing) => {
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of incoming) {
      length += chunk.length;
      if (length > maxBodyBytes) {
        outgoing.writeHead(413, { 'Content-Type': 'application/json' });
        outgoing.end(JSON.stringify({ error: 'Request is too large' }));
        return;
      }
      chunks.push(chunk);
    }
    const host = incoming.headers.host ?? 'localhost';
    const request = new Request(`https://${host}${incoming.url ?? '/'}`, {
      method: incoming.method,
      headers: incoming.headers,
      ...(['GET', 'HEAD'].includes(incoming.method ?? 'GET') ? {} : { body: Buffer.concat(chunks) }),
    });
    const response = await handleRequest(request, process.env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    outgoing.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    outgoing.end(JSON.stringify({ error: 'Internal server error' }));
    console.error(error);
  }
});

server.listen(port, '0.0.0.0', () => console.log(`Dublinbikes API listening on ${port}`));
process.on('SIGTERM', () => server.close());

export { server };
