import { createServer } from 'node:net';

export function isPortFree(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const server = createServer();
    server.unref();
    server.once('error', (error) => {
      resolve(error?.code !== 'EADDRINUSE');
    });
    server.listen({ port, host, exclusive: true }, () => {
      server.close(() => resolve(true));
    });
  });
}

export async function findBusyPorts(ports, host = '127.0.0.1') {
  const checks = await Promise.all(
    ports.map(async (port) => ((await isPortFree(port, host)) ? null : port)),
  );
  return checks.filter((port) => port !== null);
}
