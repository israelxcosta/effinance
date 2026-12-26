// /esqueci-senha in the installed app: confirm who you are, then choose a new password.

import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { KeyRound, LogIn } from 'lucide-react';
import { toast } from 'sonner';
import { getDemoServer } from '@/demo/server';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { AuthLayout } from '@/features/auth/pages/auth-layout';
import { PasswordInput } from '@/features/auth/pages/login';
import { desktopBridge, errorText } from './bridge';
import { resetTokenFor } from './recovery';

export default function RecoverPage() {
  const navigate = useNavigate();
  const [google, setGoogle] = useState(false);
  const [hasBackupPassword, setHasBackupPassword] = useState(false);
  const [busy, setBusy] = useState<'google' | 'backup' | null>(null);
  const [byBackup, setByBackup] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const bridge = desktopBridge();
    void bridge.drive.status().then((s) => setGoogle(s.configured));
    void bridge.backup.status().then((s) => setHasBackupPassword(s.hasPassword));
  }, []);

  async function recover(kind: 'google' | 'backup', prove: () => Promise<string>) {
    setBusy(kind);
    setError(null);
    try {
      const { db } = await getDemoServer();
      const resetToken = await resetTokenFor(db, await prove());
      navigate('/redefinir-senha', { replace: true, state: { resetToken } });
    } catch (e) {
      if (kind === 'backup') setError(errorText(e));
      else toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  const submitBackup = (e: FormEvent) => {
    e.preventDefault();
    void recover('backup', async () => {
      if (!(await desktopBridge().recovery.withBackupPassword(password))) throw new Error('Senha do backup incorreta.');
      return email;
    });
  };

  return (
    <AuthLayout
      title="Esqueci minha senha"
      subtitle="Confirme que a conta é sua para criar uma nova senha."
      footer={
        <>
          Lembrou a senha?{' '}
          <Link to="/login" className="font-semibold text-brand-text hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {google ? (
          <div className="flex flex-col gap-2">
            <Button size="lg" className="w-full" loading={busy === 'google'} disabled={busy !== null} onClick={() => void recover('google', () => desktopBridge().recovery.withGoogle())}>
              <LogIn /> Confirmar com Google
            </Button>
            <p className="text-center text-xs text-muted">
              {busy === 'google' ? 'Conclua o login no navegador e volte aqui.' : 'Use a conta Google do mesmo e-mail do seu cadastro.'}
            </p>
          </div>
        ) : null}
        {hasBackupPassword && !byBackup ? (
          <Button variant="outline" size="lg" className="w-full" onClick={() => setByBackup(true)}>
            <KeyRound /> Usar a senha do backup
          </Button>
        ) : null}
        {byBackup ? (
          <form onSubmit={submitBackup} className="flex flex-col gap-4 border-t border-border pt-4" noValidate>
            <Field label="E-mail da conta">
              <Input type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" />
            </Field>
            <Field label="Senha do backup" error={error ?? undefined}>
              <PasswordInput show={show} onToggle={() => setShow((s) => !s)} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Button type="submit" size="lg" className="w-full" loading={busy === 'backup'} disabled={busy === 'backup' || !email || !password}>
              Continuar
            </Button>
          </form>
        ) : null}
        {!google && !hasBackupPassword ? (
          <p className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-label text-fg">
            Este computador não tem a senha do backup nem o login do Google configurados, então não há como confirmar a conta.
          </p>
        ) : null}
      </div>
    </AuthLayout>
  );
}
