import type { APIRoute } from 'astro';
import { getBuildManifest } from '../lib/snapshot.ts';

export const prerender = true;

export const GET: APIRoute = async () => {
  const manifest = await getBuildManifest();
  return new Response(JSON.stringify(manifest), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
};
