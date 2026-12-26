// "Esqueci minha senha" of the installed app over the real local database.
import { beforeAll, describe, expect, it } from 'vitest';
import { demoFetch } from '@/demo/fetch';
import { DEMO_EMAIL, DEMO_PARTNER_EMAIL, DEMO_PASSWORD, getDemoServer } from '@/demo/server';
import { resetTokenFor } from './recovery';

const post = async (path: string, body: unknown) => (await demoFetch(`/api${path}`, { method: 'POST', body: JSON.stringify(body) })).status;
const login = (email: string, password: string) => post('/auth/login', { email, password });

describe('desktop password recovery', () => {
  beforeAll(async () => void (await getDemoServer()), 120_000);

  it('sets a new password only for the proven e-mail, once, even after a lockout', async () => {
    const { db } = await getDemoServer();
    for (let i = 0; i < 10; i++) expect(await login(DEMO_EMAIL, 'errada-123')).toBe(401);
    expect(await login(DEMO_EMAIL, DEMO_PASSWORD)).toBe(429);

    const token = await resetTokenFor(db, ` ${DEMO_EMAIL.toUpperCase()} `);
    const password = 'Nova-senha-2026';
    expect(await post('/auth/password/reset', { token, password })).toBe(204);
    expect(await login(DEMO_EMAIL, password)).toBe(200);
    expect(await login(DEMO_EMAIL, DEMO_PASSWORD)).toBe(401);
    expect(await login(DEMO_PARTNER_EMAIL, DEMO_PASSWORD)).toBe(200);
    // Single use.
    expect(await post('/auth/password/reset', { token, password: 'Outra-senha-2026' })).toBe(422);

    await expect(resetTokenFor(db, 'ninguem@example.com')).rejects.toThrow('Não há conta com o e-mail ninguem@example.com');
  });
});
