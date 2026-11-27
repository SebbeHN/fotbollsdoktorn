import { useState, type FormEvent } from "react";
import { useAuth } from "../state/auth";

/** Passwordless login: a link by e-mail, or Google. */
export function Login() {
  const { signInWithEmail, signInWithGoogle } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await signInWithEmail(email.trim());
    setBusy(false);
    if (err) setError(err);
    else setSent(true);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface p-6 text-slate-100">
      <div className="w-full max-w-sm rounded-2xl border border-surface-border bg-surface-raised p-8 shadow-2xl">
        <div className="text-xs uppercase tracking-[0.25em] text-slate-500">Fotbollsdoktorn</div>
        <h1 className="mt-2 text-2xl font-bold text-white">Logga in</h1>
        <p className="mt-1 text-sm text-slate-400">Planera och presentera fasta situationer för ditt lag.</p>

        {sent ? (
          <div className="mt-6 rounded-lg bg-emerald-500/10 p-4 text-sm text-emerald-300">
            Vi har skickat en inloggningslänk till <strong>{email}</strong>. Öppna mejlet på den här enheten och
            klicka på länken.
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
              E-postadress
              <input
                type="email"
                required
                autoFocus
                className="input mt-1"
                placeholder="du@klubb.se"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button
              disabled={busy || !email.trim()}
              className="w-full rounded-lg bg-accent py-2.5 text-sm font-bold text-slate-950 disabled:opacity-40"
            >
              {busy ? "Skickar…" : "Skicka inloggningslänk"}
            </button>
            <div className="flex items-center gap-3 py-1 text-xs text-slate-600">
              <span className="h-px flex-1 bg-surface-border" /> eller <span className="h-px flex-1 bg-surface-border" />
            </div>
            <button
              type="button"
              onClick={async () => setError(await signInWithGoogle())}
              className="w-full rounded-lg border border-surface-border py-2.5 text-sm text-slate-200 hover:border-slate-500"
            >
              Fortsätt med Google
            </button>
          </form>
        )}
        {error && <div className="mt-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
      </div>
    </div>
  );
}
