import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, {type Request, type Response} from 'express';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const ADMIN_COOKIE_NAME = 'adiapp_admin_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const DEFAULT_ADMIN_MOBILE = process.env.ADMIN_MOBILE || '9369250645';
const DEFAULT_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '2024mcb1285@iitrpr.ac.in').toLowerCase();
const ADMIN_SCRYPT_SALT = 'adiapp-iitrpr-admin-salt';
const DEFAULT_ADMIN_SCRYPT_HEX =
  '4b947e647d65b24885bc4e762c4a9face2f90c0c36c854064bd5854cb3b77d37';

const ALLOWED_RTDB_ROOTS = new Set([
  'users',
  'captains',
  'laundry',
  'rides',
  'ambulances',
]);

const PREVIEW_DB_FILE = '/tmp/adiapp-preview-rtdb.json';

type JsonTree = Record<string, unknown>;

function loadPreviewDb(): JsonTree {
  try {
    if (fs.existsSync(PREVIEW_DB_FILE)) {
      const raw = fs.readFileSync(PREVIEW_DB_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as JsonTree;
      }
    }
  } catch {
    // Start with clean store if temp file is unreadable
  }
  return {
    users: {},
    captains: {},
    laundry: {services: {}, orders: {}},
    rides: {},
    ambulances: {requests: {}},
  };
}

let previewDb: JsonTree = loadPreviewDb();
const sseClients = new Set<Response>();

function persistPreviewDb() {
  try {
    fs.writeFileSync(PREVIEW_DB_FILE, JSON.stringify(previewDb), 'utf8');
  } catch {
    // Ignore ephemeral filesystem write issues
  }
}

function broadcastPathChange(changedPath: string) {
  const payload = JSON.stringify({path: changedPath, ts: Date.now()});
  for (const client of sseClients) {
    try {
      client.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

function parseSafeSegments(rawPath: string): string[] | null {
  const cleaned = rawPath.replace(/^\/+|\/+$/g, '');
  if (!cleaned) return [];
  const segments = cleaned.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  if (!ALLOWED_RTDB_ROOTS.has(segments[0])) return null;
  for (const seg of segments) {
    if (
      seg === '__proto__' ||
      seg === 'constructor' ||
      seg === 'prototype' ||
      seg.includes('..')
    ) {
      return null;
    }
  }
  return segments;
}

function getAtPath(root: JsonTree, segments: string[]): unknown {
  let cursor: unknown = root;
  for (const seg of segments) {
    if (cursor === null || typeof cursor !== 'object') return null;
    cursor = (cursor as Record<string, unknown>)[seg];
    if (cursor === undefined) return null;
  }
  return cursor;
}

function setAtPath(root: JsonTree, segments: string[], value: unknown) {
  if (segments.length === 0) return;
  let cursor: Record<string, unknown> = root;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (
      cursor[seg] === null ||
      typeof cursor[seg] !== 'object' ||
      Array.isArray(cursor[seg])
    ) {
      cursor[seg] = {};
    }
    cursor = cursor[seg] as Record<string, unknown>;
  }
  const leaf = segments[segments.length - 1];
  if (value === null || value === undefined) {
    delete cursor[leaf];
  } else {
    cursor[leaf] = value;
  }
}

function updateAtPath(
  root: JsonTree,
  segments: string[],
  updates: Record<string, unknown>
) {
  const existing = getAtPath(root, segments);
  const targetObj: Record<string, unknown> =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? {...(existing as Record<string, unknown>)}
      : {};
  for (const [k, v] of Object.entries(updates)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (v === null || v === undefined) {
      delete targetObj[k];
    } else {
      targetObj[k] = v;
    }
  }
  setAtPath(root, segments, targetObj);
}

function constantTimeMatch(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function verifyAdminCredentials(mobile: string, email: string, password: string): boolean {
  const normalizedMobile = mobile.trim();
  const normalizedEmail = email.trim().toLowerCase();
  if (!constantTimeMatch(normalizedMobile, DEFAULT_ADMIN_MOBILE)) return false;
  if (!constantTimeMatch(normalizedEmail, DEFAULT_ADMIN_EMAIL)) return false;

  if (process.env.ADMIN_PASSWORD) {
    return constantTimeMatch(password, process.env.ADMIN_PASSWORD);
  }

  const derived = crypto.scryptSync(password, ADMIN_SCRYPT_SALT, 32).toString('hex');
  return constantTimeMatch(derived, DEFAULT_ADMIN_SCRYPT_HEX);
}

interface AdminTokenPayload {
  uid: string;
  email: string;
  phone: string;
  role: 'admin';
  exp: number;
}

function signAdminToken(payload: AdminTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminToken(token: string): AdminTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!constantTimeMatch(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as AdminTokenPayload;
    if (parsed.role !== 'admin' || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function setAdminSessionCookie(res: Response, token: string) {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearAdminSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '1mb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({status: 'ok', service: 'adiapp'});
  });

  app.post('/api/auth/admin-login', (req: Request, res: Response) => {
    const {mobile, email, password} = req.body as {
      mobile?: unknown;
      email?: unknown;
      password?: unknown;
    };
    if (
      typeof mobile !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string'
    ) {
      res.status(400).json({error: 'Mobile, email, and password are required.'});
      return;
    }

    if (!verifyAdminCredentials(mobile, email, password)) {
      res.status(401).json({error: 'Invalid administrator credentials.'});
      return;
    }

    const payload: AdminTokenPayload = {
      uid: `admin-${DEFAULT_ADMIN_MOBILE}`,
      email: DEFAULT_ADMIN_EMAIL,
      phone: DEFAULT_ADMIN_MOBILE,
      role: 'admin',
      exp: Date.now() + SESSION_TTL_MS,
    };

    const token = signAdminToken(payload);
    setAdminSessionCookie(res, token);

    res.json({
      authenticated: true,
      user: {
        uid: payload.uid,
        name: 'IIT Ropar Campus Admin',
        email: payload.email,
        phone: payload.phone,
        role: 'admin',
        createdAt: Date.now(),
        pendingCommission: 0,
        canAcceptRides: true,
      },
    });
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    const cookies = parseCookies(req);
    const rawToken = cookies[ADMIN_COOKIE_NAME];
    if (!rawToken) {
      res.json({authenticated: false});
      return;
    }
    const payload = verifyAdminToken(rawToken);
    if (!payload) {
      clearAdminSessionCookie(res);
      res.json({authenticated: false});
      return;
    }
    res.json({
      authenticated: true,
      user: {
        uid: payload.uid,
        name: 'IIT Ropar Campus Admin',
        email: payload.email,
        phone: payload.phone,
        role: 'admin',
        createdAt: Date.now(),
        pendingCommission: 0,
        canAcceptRides: true,
      },
    });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearAdminSessionCookie(res);
    res.json({ok: true});
  });

  // Preview Realtime Database Fallback (only active when Firebase RTDB env vars are unset)
  app.get('/api/rtdb/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`data: ${JSON.stringify({connected: true})}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  app.get('/api/rtdb', (req: Request, res: Response) => {
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const segments = parseSafeSegments(rawPath);
    if (!segments) {
      res.status(400).json({error: 'Invalid database path.'});
      return;
    }
    const data = getAtPath(previewDb, segments);
    res.json({data: data ?? null});
  });

  app.put('/api/rtdb', (req: Request, res: Response) => {
    const {path: rawPath, value} = req.body as {path?: unknown; value?: unknown};
    if (typeof rawPath !== 'string') {
      res.status(400).json({error: 'Path is required.'});
      return;
    }
    const segments = parseSafeSegments(rawPath);
    if (!segments || segments.length === 0) {
      res.status(400).json({error: 'Invalid database path.'});
      return;
    }
    setAtPath(previewDb, segments, value);
    persistPreviewDb();
    broadcastPathChange(segments.join('/'));
    res.json({ok: true});
  });

  app.post('/api/rtdb', (req: Request, res: Response) => {
    const {path: rawPath, value} = req.body as {path?: unknown; value?: unknown};
    if (typeof rawPath !== 'string') {
      res.status(400).json({error: 'Path is required.'});
      return;
    }
    const segments = parseSafeSegments(rawPath);
    if (!segments || segments.length === 0) {
      res.status(400).json({error: 'Invalid database path.'});
      return;
    }
    const key = `-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
    const valueWithId =
      value && typeof value === 'object' && !Array.isArray(value)
        ? {...(value as Record<string, unknown>), id: (value as Record<string, unknown>).id || key}
        : value;
    setAtPath(previewDb, [...segments, key], valueWithId);
    persistPreviewDb();
    broadcastPathChange([...segments, key].join('/'));
    res.json({key, data: valueWithId});
  });

  app.patch('/api/rtdb', (req: Request, res: Response) => {
    const {path: rawPath, updates} = req.body as {
      path?: unknown;
      updates?: unknown;
    };
    if (
      typeof rawPath !== 'string' ||
      !updates ||
      typeof updates !== 'object' ||
      Array.isArray(updates)
    ) {
      res.status(400).json({error: 'Valid path and updates object required.'});
      return;
    }
    const segments = parseSafeSegments(rawPath);
    if (!segments || segments.length === 0) {
      res.status(400).json({error: 'Invalid database path.'});
      return;
    }
    updateAtPath(previewDb, segments, updates as Record<string, unknown>);
    persistPreviewDb();
    broadcastPathChange(segments.join('/'));
    res.json({ok: true});
  });

  app.delete('/api/rtdb', (req: Request, res: Response) => {
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const segments = parseSafeSegments(rawPath);
    if (!segments || segments.length === 0) {
      res.status(400).json({error: 'Invalid database path.'});
      return;
    }
    setAtPath(previewDb, segments, null);
    persistPreviewDb();
    broadcastPathChange(segments.join('/'));
    res.json({ok: true});
  });

  if (!IS_PRODUCTION) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AdiAPP server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AdiAPP server:', err);
  process.exit(1);
});
