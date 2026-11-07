// Tokens are HMAC-signed with SERVER_RPC_KEY.
//   Session token  "<workspace_id>.<sig>"           → may write to that one session only (Authorization: Session …)
//   Dev token      "dev.<expires_ms>.<sig>"         → moderator: list/open/export sessions, edit persona template (X-Dev-Token)
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env, LOCAL_DEV_KEY } from './env';

const secret = () => env.serverKey || LOCAL_DEV_KEY;
const sign = (s: string) => createHmac('sha256', secret()).update(s).digest('base64url');
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export const sessionToken = (workspaceId: string) => `${workspaceId}.${sign('ws:' + workspaceId)}`;

export function readSession(req: Request, raw?: string | null): string | null {
  const t = raw ?? (req.headers.get('authorization') || '').replace(/^Session /, '');
  const m = t.match(/^(w[a-z0-9]{6,40})\.([A-Za-z0-9_-]{43})$/);
  if (!m) return null;
  return same(sign('ws:' + m[1]), m[2]) ? m[1] : null;
}

const DEV_HOURS = 12;
export function devToken() {
  const exp = Date.now() + DEV_HOURS * 3600_000;
  return `dev.${exp}.${sign('dev:' + exp)}`;
}
export function isDev(req: Request): boolean {
  const t = req.headers.get('x-dev-token') || '';
  const m = t.match(/^dev\.(\d+)\.([A-Za-z0-9_-]{43})$/);
  if (!m || Number(m[1]) < Date.now()) return false;
  return same(sign('dev:' + m[1]), m[2]);
}
export function checkPin(pin: string): boolean {
  const want = env.moderatorPin || (process.env.NODE_ENV !== 'production' && env.dbMode === 'pglite' ? '0000' : '');
  return Boolean(want) && same(String(pin || ''), want);
}
