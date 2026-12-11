// Dashboard login: one owner password (argon2id hash), session cookies, a recovery code for "forgot password".
// Stored in D:\AI Video\.dashboard-auth.json (outside the git backup). Nothing here is ever sent to the browser
// except the session cookie and, once, the recovery code.
//
// Forgot the password AND lost the recovery code? On this computer run:  bun factory/dashboard/reset-password.ts
// (that removes the password, and the dashboard asks to create a new one).
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dir, '..', '..');
export const AUTH_FILE = process.env.REEL_DASHBOARD_AUTH || path.join(ROOT, '.dashboard-auth.json'); // the preview copy uses its own
const COOKIE = 'rf_session';
const SESSION_DAYS = 7;

type AuthDoc = { passwordHash: string; recoveryHash: string; createdAt: string; changedAt?: string; sessions: { id: string; exp: number }[] };
const read = (): AuthDoc | null => { try { return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); } catch { return null; } };
const write = (d: AuthDoc) => { fs.writeFileSync(AUTH_FILE + '.tmp', JSON.stringify(d, null, 2)); fs.renameSync(AUTH_FILE + '.tmp', AUTH_FILE); };
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const newRecovery = () => Array.from({ length: 4 }, () => crypto.randomBytes(3).toString('hex').toUpperCase()).join('-'); // e.g. 3F9A1C-…

// a password file that exists but can't be read (half-written, damaged) still counts as set up: otherwise anyone on this
// PC could open the "choose a password" screen. Recover with factory/dashboard/reset-password.ts.
export const isSetUp = () => !!read()?.passwordHash || fs.existsSync(AUTH_FILE);

// ---- brute-force brake: 5 wrong tries → wait 5 minutes
const fails: number[] = [];
function brake() {
  const now = Date.now();
  while (fails.length && now - fails[0]! > 5 * 60e3) fails.shift();
  if (fails.length >= 5) throw Object.assign(new Error('Too many wrong tries. Wait 5 minutes and try again.'), { status: 429 });
}
const failed = () => fails.push(Date.now());

function checkPassword(p: string) {
  if (typeof p !== 'string' || p.length < 8) throw Object.assign(new Error('Use at least 8 characters.'), { status: 400 });
  if (p.length > 200) throw Object.assign(new Error('That password is too long.'), { status: 400 });
}

function startSession(d: AuthDoc) {
  const token = crypto.randomBytes(32).toString('base64url');
  d.sessions = [...(d.sessions ?? []).filter((s) => s.exp > Date.now()), { id: sha(token), exp: Date.now() + SESSION_DAYS * 864e5 }].slice(-20);
  write(d);
  return token;
}
export function cookieFor(token: string, secure: boolean) {
  return `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
}
export const clearCookie = (secure: boolean) => `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`;
function tokenOf(req: Request) {
  const c = req.headers.get('cookie') ?? '';
  return c.split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? '';
}
/** Is this request from a logged-in owner? */
export function loggedIn(req: Request) {
  const t = tokenOf(req); if (!t) return false;
  const d = read(); if (!d) return false;
  const id = sha(t);
  return (d.sessions ?? []).some((s) => s.id === id && s.exp > Date.now());
}

/** First start: create the password. Returns the session token and the recovery code (shown once). */
export async function setup(password: string) {
  if (isSetUp()) throw Object.assign(new Error('A password already exists. Log in instead.'), { status: 409 });
  checkPassword(password);
  const recovery = newRecovery();
  const d: AuthDoc = { passwordHash: await Bun.password.hash(password), recoveryHash: await Bun.password.hash(recovery), createdAt: new Date().toISOString(), sessions: [] };
  return { token: startSession(d), recovery };
}
export async function login(password: string) {
  brake();
  const d = read();
  if (!d) throw Object.assign(new Error('No password yet: create one first.'), { status: 409 });
  if (typeof password !== 'string' || !(await Bun.password.verify(password, d.passwordHash))) { failed(); throw Object.assign(new Error('Wrong password.'), { status: 401 }); }
  return startSession(d);
}
export function logout(req: Request) {
  const d = read(); if (!d) return;
  const id = sha(tokenOf(req));
  d.sessions = (d.sessions ?? []).filter((s) => s.id !== id && s.exp > Date.now());
  write(d);
}
/** Change the password while logged in. Logs out every other device. */
export async function changePassword(current: string, next: string) {
  brake();
  const d = read(); if (!d) throw Object.assign(new Error('No password yet.'), { status: 409 });
  if (typeof current !== 'string' || !(await Bun.password.verify(current, d.passwordHash))) { failed(); throw Object.assign(new Error('Your current password is wrong.'), { status: 401 }); }
  checkPassword(next);
  d.passwordHash = await Bun.password.hash(next); d.changedAt = new Date().toISOString(); d.sessions = [];
  return startSession(d);
}
/** Forgot password: the recovery code sets a new password and gives a NEW recovery code (the old one stops working). */
export async function resetWithRecovery(code: string, next: string) {
  brake();
  const d = read(); if (!d) throw Object.assign(new Error('No password yet: create one.'), { status: 409 });
  const clean = String(code ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!clean || !(await Bun.password.verify(clean, d.recoveryHash))) { failed(); throw Object.assign(new Error('That recovery code is not right.'), { status: 401 }); }
  checkPassword(next);
  const recovery = newRecovery();
  d.passwordHash = await Bun.password.hash(next); d.recoveryHash = await Bun.password.hash(recovery); d.changedAt = new Date().toISOString(); d.sessions = [];
  return { token: startSession(d), recovery };
}
/** A fresh recovery code (logged in, with the password). */
export async function newRecoveryCode(password: string) {
  brake();
  const d = read(); if (!d) throw Object.assign(new Error('No password yet.'), { status: 409 });
  if (typeof password !== 'string' || !(await Bun.password.verify(password, d.passwordHash))) { failed(); throw Object.assign(new Error('Wrong password.'), { status: 401 }); }
  const recovery = newRecovery();
  d.recoveryHash = await Bun.password.hash(recovery); write(d);
  return recovery;
}
