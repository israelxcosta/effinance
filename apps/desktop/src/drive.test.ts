import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BACKUP_FOLDER_NAME, buildAuthUrl, DRIVE_ROOT_FOLDER, DRIVE_SCOPES, emailFromIdToken, GoogleDrive, LEGACY_BACKUP_FOLDER, verifiedEmail } from './drive';
import { Store, type Encryptor } from './store';

const enc: Encryptor = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s).reverse(),
  decryptString: (b) => Buffer.from(b).reverse().toString(),
};
const CLIENT_ID = '123-abc.apps.googleusercontent.com';
const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.y`;

/** A tiny Google: token endpoint + Drive files API kept in memory. */
function fakeGoogle() {
  const calls: { method: string; url: string; body?: string }[] = [];
  const files = new Map<string, { name: string; parents?: string[]; mimeType?: string; text?: string }>();
  let seq = 0;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fakeFetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    // Binary uploads (receipts) arrive as bytes: latin1 keeps every byte as one character.
    const body = typeof init.body === 'string' ? init.body : init.body instanceof Uint8Array ? Buffer.from(init.body).toString('latin1') : undefined;
    calls.push({ method, url: url.toString(), body });
    if (url.href === 'https://oauth2.googleapis.com/token') {
      const form = new URLSearchParams(body);
      if (form.get('grant_type') === 'authorization_code') {
        expect(form.get('code')).toBe('the-code');
        expect(form.get('code_verifier')).toHaveLength(43);
        return json({ access_token: 'at-1', expires_in: 3600, refresh_token: 'rt-1', id_token: idToken('eu@gmail.com') });
      }
      return json({ access_token: 'at-2', expires_in: 3600 });
    }
    if (url.href.startsWith('https://oauth2.googleapis.com/revoke')) return new Response(null, { status: 200 });
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer at-/);
    const fileId = url.pathname.split('/files/')[1];
    const isUpload = url.pathname.startsWith('/upload/');
    if (url.pathname.endsWith('/drive/v3/files') && method === 'GET') {
      const q = url.searchParams.get('q')!;
      const parent = /'([^']+)' in parents/.exec(q)?.[1];
      const list = [...files.entries()]
        .filter(([, f]) => {
          const named = /name = '([^']+)'/.exec(q)?.[1];
          if (named && f.name !== named) return false;
          if (parent === 'root') return !f.parents || f.parents.includes('root');
          return parent ? Boolean(f.parents?.includes(parent)) : Boolean(f.mimeType?.includes('folder'));
        })
        .map(([id, f]) => ({ id, name: f.name, size: String(f.text?.length ?? 0), parents: f.parents ?? ['root'] }));
      return json({ files: list });
    }
    if (!isUpload && url.pathname.endsWith('/drive/v3/files') && method === 'POST') {
      const id = `f${++seq}`;
      files.set(id, JSON.parse(body!));
      return json({ id });
    }
    if (url.pathname.endsWith('/upload/drive/v3/files') && method === 'POST') {
      const [, meta, , text] = /\r\n\r\n(\{.*?\})\r\n--[^\r]+\r\nContent-Type: ([^\r]+)\r\n\r\n([\s\S]*)\r\n--/.exec(body!)!;
      const id = `f${++seq}`;
      // Binary bodies were read as latin1: the JSON metadata is UTF-8.
      const metaText = init.body instanceof Uint8Array ? Buffer.from(meta!, 'latin1').toString('utf8') : meta!;
      files.set(id, { ...JSON.parse(metaText), text });
      return json({ id });
    }
    if (fileId && method === 'PATCH' && !isUpload) {
      // Metadata update: rename and move (addParents/removeParents).
      const f = files.get(fileId)!;
      if (body) Object.assign(f, JSON.parse(body));
      const add = url.searchParams.get('addParents');
      const remove = url.searchParams.get('removeParents')?.split(',') ?? [];
      f.parents = [...(f.parents ?? ['root']).filter((p) => !remove.includes(p)), ...(add ? [add] : [])];
      return json({ id: fileId });
    }
    if (fileId && method === 'PATCH') {
      files.get(fileId)!.text = body;
      return json({ id: fileId });
    }
    if (fileId && method === 'GET') return new Response(files.get(fileId)?.text ?? '', { status: files.has(fileId) ? 200 : 404 });
    if (fileId && method === 'DELETE') return new Response(null, { status: files.delete(fileId) ? 204 : 404 });
    return json({ error: 'unexpected' }, 500);
  }) as typeof globalThis.fetch;
  return { fetch: fakeFetch, calls, files };
}

describe('Google Drive', () => {
  it('builds a PKCE consent URL with the narrow drive.file scope', () => {
    const url = new URL(buildAuthUrl(CLIENT_ID, 'http://127.0.0.1:5000', 'chal', 'st'));
    expect(url.searchParams.get('scope')).toBe(DRIVE_SCOPES);
    expect(DRIVE_SCOPES).toContain('/auth/drive.file');
    expect(DRIVE_SCOPES).not.toMatch(/auth\/drive( |$)/);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(emailFromIdToken(idToken('a@b.com'))).toBe('a@b.com');
    expect(emailFromIdToken('lixo')).toBeNull();
  });

  it('signs in through the browser, then backs up into its own folder and revokes on disconnect', async () => {
    const google = fakeGoogle();
    const store = new Store(mkdtempSync(join(tmpdir(), 'effinance-drive-')), enc);
    const drive = new GoogleDrive({
      store,
      fetch: google.fetch,
      // The "browser": Google redirects back to the local port with the code and the same state.
      openExternal: async (consent) => {
        const u = new URL(consent);
        const back = new URL(u.searchParams.get('redirect_uri')!);
        expect(back.hostname).toBe('127.0.0.1');
        back.searchParams.set('code', 'the-code');
        back.searchParams.set('state', u.searchParams.get('state')!);
        const page = await fetch(back);
        expect(await page.text()).toContain('Google Drive conectado');
      },
    });
    expect(drive.status()).toEqual({ configured: false, connected: false, email: null });
    expect(() => drive.configure('nao-e-um-id', 'segredo-123456')).toThrow('apps.googleusercontent.com');
    drive.configure(CLIENT_ID, 'GOCSPX-segredo');

    expect(await drive.connect()).toEqual({ configured: true, connected: true, email: 'eu@gmail.com' });
    expect(store.secrets().driveRefreshToken).toBe('rt-1');

    expect(await drive.list()).toEqual([]);
    // Effinance > Backups (next to Effinance > Comprovantes).
    const folders = [...google.files.entries()].filter(([, f]) => f.mimeType === 'application/vnd.google-apps.folder');
    const root = folders.find(([, f]) => f.name === DRIVE_ROOT_FOLDER)!;
    expect(folders.find(([, f]) => f.name === BACKUP_FOLDER_NAME)?.[1].parents).toEqual([root[0]]);

    const id = await drive.upload('effinance-backup-2026-11-25.txt', 'EFFINANCE-BACKUP 1\nabc', []);
    const listed = await drive.list();
    expect(listed).toEqual([{ id, name: 'effinance-backup-2026-11-25.txt', day: '2026-11-25', size: 22 }]);
    // Same day again: the file is updated in place, not duplicated.
    expect(await drive.upload('effinance-backup-2026-11-25.txt', 'novo', listed)).toBe(id);
    expect(await drive.download(id)).toBe('novo');
    await drive.remove(id);
    expect(await drive.list()).toEqual([]);

    expect(await drive.disconnect()).toEqual({ configured: true, connected: false, email: null });
    expect(google.calls.some((c) => c.url.startsWith('https://oauth2.googleapis.com/revoke?token=rt-1'))).toBe(true);
  });

  it('confirms an e-mail with a Google sign-in without touching the Drive connection', async () => {
    const store = new Store(mkdtempSync(join(tmpdir(), 'effinance-drive-')), enc);
    store.updateSecrets({ driveRefreshToken: 'rt-drive', driveEmail: 'eu@gmail.com' });
    const claims = { iss: 'https://accounts.google.com', aud: CLIENT_ID, exp: Date.now() / 1000 + 600, email: 'Eu@Gmail.com', email_verified: true };
    const token = (over = {}) => `x.${Buffer.from(JSON.stringify({ ...claims, ...over })).toString('base64url')}.y`;
    let answer = token();
    let deny = false;
    const drive = new GoogleDrive({
      store,
      defaultClient: { id: CLIENT_ID, secret: 'GOCSPX-segredo' },
      fetch: (async () => new Response(JSON.stringify({ access_token: 'at', refresh_token: 'nao-guardar', id_token: answer }))) as typeof fetch,
      openExternal: async (consent) => {
        const u = new URL(consent);
        // Identity only: no Drive scope, no lasting access.
        expect(u.searchParams.get('scope')).toBe('openid email');
        expect(u.searchParams.get('access_type')).toBe('online');
        const back = new URL(u.searchParams.get('redirect_uri')!);
        back.searchParams.set(deny ? 'error' : 'code', deny ? 'access_denied' : 'the-code');
        // A request without the right state is ignored.
        expect((await fetch(`${back.origin}/?code=forjado&state=outro`)).status).toBe(400);
        back.searchParams.set('state', u.searchParams.get('state')!);
        await fetch(back);
      },
    });
    expect(await drive.verifyIdentity()).toBe('eu@gmail.com');
    expect(store.secrets()).toEqual({ driveRefreshToken: 'rt-drive', driveEmail: 'eu@gmail.com' });

    answer = token({ email_verified: false });
    await expect(drive.verifyIdentity()).rejects.toThrow('não confirmou o seu e-mail');
    deny = true;
    await expect(drive.verifyIdentity()).rejects.toThrow('não autorizou');

    for (const bad of [{ aud: 'outro-app' }, { iss: 'https://evil.example' }, { exp: 1 }, { email: '' }, { email_verified: 'true' }]) {
      expect(() => verifiedEmail(token(bad), CLIENT_ID)).toThrow('não confirmou');
    }
    expect(() => verifiedEmail(undefined, CLIENT_ID)).toThrow('não confirmou');
  });

  it('moves the old "Effinance Backups" folder (with its backups) into Effinance > Backups', async () => {
    const google = fakeGoogle();
    google.files.set('old', { name: LEGACY_BACKUP_FOLDER, mimeType: 'application/vnd.google-apps.folder', parents: ['root'] });
    google.files.set('b1', { name: 'effinance-backup-2026-12-01.txt', parents: ['old'], text: 'EFFINANCE-BACKUP 1' });
    const store = new Store(mkdtempSync(join(tmpdir(), 'effinance-drive-')), enc);
    store.updateSecrets({ driveRefreshToken: 'rt-1' });
    store.updateSettings({ driveFolderId: 'old' });
    const drive = new GoogleDrive({ store, fetch: google.fetch, openExternal: async () => undefined, defaultClient: { id: CLIENT_ID, secret: 's' } });

    expect((await drive.list()).map((f) => f.name)).toEqual(['effinance-backup-2026-12-01.txt']);
    const root = [...google.files.entries()].find(([, f]) => f.name === DRIVE_ROOT_FOLDER)!;
    expect(google.files.get('old')).toMatchObject({ name: BACKUP_FOLDER_NAME, parents: [root[0]] });
    // The receipts land in the same Effinance folder.
    await drive.uploadFile(['Effinance', 'Comprovantes', '12-2026'], 'x.pdf', 'application/pdf', new Uint8Array([1]));
    expect([...google.files.values()].filter((f) => f.name === DRIVE_ROOT_FOLDER)).toHaveLength(1);
    expect(store.settings().driveBackupFolderId).toBe('old');
  });

  it('uploads a receipt into Effinance/Comprovantes/MM-AAAA, creating each folder once', async () => {
    const google = fakeGoogle();
    const store = new Store(mkdtempSync(join(tmpdir(), 'effinance-drive-')), enc);
    store.updateSecrets({ driveRefreshToken: 'rt-1' });
    const drive = new GoogleDrive({ store, fetch: google.fetch, openExternal: async () => undefined, defaultClient: { id: CLIENT_ID, secret: 's' } });
    // The backup folder already exists at the root: it must not be mistaken for "Effinance".
    await drive.list();
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x0d, 0x0a, 0x80]);
    const a = await drive.uploadFile(['Effinance', 'Comprovantes', '12-2026'], '2026-12-10 Conta de Gás.pdf', 'application/pdf', pdf);
    await drive.uploadFile(['Effinance', 'Comprovantes', '12-2026'], '2026-12-15 Internet.pdf', 'application/pdf', pdf);
    await drive.uploadFile(['Effinance', 'Comprovantes', '01-2027'], '2027-01-05 Água.pdf', 'application/pdf', pdf);

    const folders = [...google.files.entries()].filter(([, f]) => f.mimeType === 'application/vnd.google-apps.folder');
    const byName = (n: string) => folders.filter(([, f]) => f.name === n);
    expect(byName('Effinance')).toHaveLength(1);
    expect(byName('Comprovantes')).toHaveLength(1);
    expect(byName('12-2026')).toHaveLength(1);
    expect(byName('01-2027')).toHaveLength(1);
    const [effinanceId] = byName('Effinance')[0]!;
    const [receiptsId, receipts] = byName('Comprovantes')[0]!;
    expect(receipts.parents).toEqual([effinanceId]);
    expect(byName('12-2026')[0]![1].parents).toEqual([receiptsId]);
    const file = google.files.get(a)!;
    expect(file).toMatchObject({ name: '2026-12-10 Conta de Gás.pdf', parents: [byName('12-2026')[0]![0]] });
    // Every byte arrives (no text re-encoding of the PDF).
    expect(Buffer.from(file.text!, 'latin1')).toEqual(Buffer.from(pdf));
  });

  it('uses the OAuth client built into the installer when none was typed', () => {
    const store = new Store(mkdtempSync(join(tmpdir(), 'effinance-drive-')), enc);
    const drive = new GoogleDrive({ store, openExternal: async () => undefined, defaultClient: { id: CLIENT_ID, secret: 's' } });
    expect(drive.status()).toEqual({ configured: true, connected: false, email: null });
  });
});
