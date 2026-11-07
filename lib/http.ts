import { DbError } from './db';

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function body<T = any>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { return {} as T; }
}

export function fail(e: unknown) {
  if (e instanceof DbError) return json({ error: e.status === 503 ? 'db_unavailable' : e.status === 403 ? 'forbidden' : 'db_error', detail: e.message }, e.status);
  console.error(e);
  return json({ error: 'server_error' }, 500);
}

export const forbidden = () => json({ error: 'forbidden' }, 403);
export const newId = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
