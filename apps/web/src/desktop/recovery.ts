// Forgotten account password in the installed app. There is no server to send an e-mail, so the shell
// proves who owns the account (Google sign-in or the backup password) and the usual single-use reset
// token is created here, in the local database.

import type { Database } from '@api/db/client';
import { requestPasswordReset } from '@api/modules/auth/service';

/** Reset token for the account of `email` (already proven by the shell). */
export async function resetTokenFor(db: Database, email: string): Promise<string> {
  const address = email.trim().toLowerCase();
  const reset = await requestPasswordReset(db, address);
  if (!reset) {
    throw new Error(`Não há conta com o e-mail ${address} neste computador, ou houve pedidos demais na última hora.`);
  }
  return reset.token;
}
