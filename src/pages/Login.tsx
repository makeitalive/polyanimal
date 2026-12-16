import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Shield, Sparkles, User, UserPlus } from 'lucide-react';
import { api } from '@/api';
import { ANIMALS } from '@/config/animals';
import { useAuth } from '@/hooks/useAuth';
import { AnimalImage } from '@/components/animals/AnimalImage';
import { PolyBackdrop } from '@/components/animals/PolyBackdrop';
import { Logo } from '@/components/layout/Logo';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { useToast } from '@/components/ui/Toast';

/** Google's four-colour "G" (brand mark, drawn as given in Google's sign-in branding guidelines). */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

const SHOWCASE = ['lion', 'giant-panda', 'elephant', 'flamingo'].map((id) => ANIMALS.find((a) => a.id === id)!);

export default function Login() {
  const { session, mode, loading } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ email: '', password: '', name: '', signUp: false });

  // Google sends the player back with ?error_description=… when they cancel or something is misconfigured.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search + '&' + window.location.hash.replace(/^#/, ''));
    const problem = q.get('error_description');
    if (problem) {
      toast.error(problem);
      window.history.replaceState(null, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!loading && session) return <Navigate to={session.role === 'admin' ? '/admin' : '/'} replace />;

  const enterDemo = async (as: 'player' | 'admin' | 'new') => {
    setBusy(as);
    try {
      await api.signInDemo(as);
      await qc.invalidateQueries();
      nav(as === 'admin' ? '/admin' : '/');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not sign in.');
    } finally {
      setBusy(null);
    }
  };

  const google = async () => {
    setBusy('google');
    try {
      await api.signInWithGoogle(); // the browser leaves for Google; we only get here if that did not happen
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start Google sign-in.');
      setBusy(null);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('password');
    try {
      if (form.signUp) {
        const s = await api.signUp(form.email, form.password, form.name || 'New Keeper');
        if (!s) toast.info('Check your email to confirm your account, then sign in.');
      } else {
        await api.signInWithPassword(form.email, form.password);
      }
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-leaf-100">
      <PolyBackdrop theme="meadow" seed="login-hero" cols={14} rows={10} className="absolute inset-0 h-full w-full" />
      <div className="relative mx-auto flex min-h-dvh max-w-5xl flex-col items-center justify-center gap-8 px-4 py-10 lg:flex-row lg:gap-14">
        <section className="flex w-full max-w-md flex-col items-center text-center lg:items-start lg:text-left">
          <Logo />
          <h1 className="mt-6 font-display text-4xl font-bold leading-tight sm:text-5xl">Collect, care and explore.</h1>
          <p className="mt-3 text-lg text-ink-soft">A cosy low-poly zoo where every animal has its own personality. Play daily, level up your friends and decorate their habitats.</p>
          <div className="mt-6 grid w-full max-w-sm grid-cols-4 gap-2" aria-hidden="true">
            {SHOWCASE.map((a, i) => (
              <div key={a.id} className="rounded-2xl bg-white/70 p-1.5 shadow-card backdrop-blur-sm" style={{ animation: `var(--animate-float)`, animationDelay: `${i * 0.5}s` }}>
                <AnimalImage def={a} />
              </div>
            ))}
          </div>
        </section>

        <section className="w-full max-w-md rounded-[2rem] bg-white/95 p-6 shadow-pop backdrop-blur sm:p-8">
          {mode === 'demo' ? (
            <>
              <h2 className="font-display text-2xl font-semibold">Try the demo</h2>
              <p className="mt-1 text-sm text-ink-soft">Everything runs in your browser with sample data. Nothing is charged and nothing is paid out.</p>
              <div className="mt-5 space-y-3">
                <Button block size="lg" icon={<User className="h-5 w-5" />} loading={busy === 'player'} disabled={!!busy} onClick={() => enterDemo('player')}>Play as Sunny Keeper</Button>
                <Button block variant="sun" icon={<UserPlus className="h-5 w-5" />} loading={busy === 'new'} disabled={!!busy} onClick={() => enterDemo('new')}>Start fresh as a new player</Button>
                <Button block variant="outline" icon={<Shield className="h-5 w-5" />} loading={busy === 'admin'} disabled={!!busy} onClick={() => enterDemo('admin')}>Open the admin dashboard</Button>
              </div>
              <Notice kind="demo" className="mt-5" />
            </>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <h2 className="font-display text-2xl font-semibold">{form.signUp ? 'Create your account' : 'Welcome back'}</h2>
              <Button type="button" block size="lg" variant="outline" icon={<GoogleMark />} loading={busy === 'google'} disabled={!!busy} onClick={google}>Continue with Google</Button>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wide text-ink-soft" aria-hidden="true">
                <span className="h-px flex-1 bg-ink/10" />or use email<span className="h-px flex-1 bg-ink/10" />
              </div>
              {form.signUp && <Field label="Display name">{(id) => <Input id={id} value={form.name} maxLength={20} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sunny Keeper" />}</Field>}
              <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
              <Field label="Password" hint={form.signUp ? 'At least 8 characters.' : undefined}>{(id) => <Input id={id} type="password" autoComplete={form.signUp ? 'new-password' : 'current-password'} minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}</Field>
              <Button type="submit" block size="lg" loading={busy === 'password'} icon={<Sparkles className="h-5 w-5" />}>{form.signUp ? 'Create account' : 'Sign in'}</Button>
              <button type="button" className="w-full text-center text-sm font-bold text-leaf-700 hover:underline" onClick={() => setForm({ ...form, signUp: !form.signUp })}>
                {form.signUp ? 'I already have an account' : 'New here? Create an account'}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
