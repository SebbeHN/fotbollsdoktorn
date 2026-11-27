import { useState, type FormEvent } from "react";
import { useCreateMyTeam } from "../api/hooks";
import { useAuth } from "../state/auth";

/** First login without a team: create it. Roles, categories and a lineup are created automatically. */
export function Onboarding({ email }: { email: string }) {
  const create = useCreateMyTeam();
  const { enabled, signOut } = useAuth();
  const [name, setName] = useState("");
  const [season, setSeason] = useState(`${new Date().getFullYear()}`);

  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate({ name: name.trim(), season: season.trim() || undefined });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface p-6 text-slate-100">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-surface-border bg-surface-raised p-8 shadow-2xl">
        <div className="text-xs uppercase tracking-[0.25em] text-slate-500">Välkommen</div>
        <h1 className="mt-2 text-2xl font-bold text-white">Skapa ditt lag</h1>
        <p className="mt-1 text-sm text-slate-400">
          Du är inloggad som {email}. Vi förbereder roller, kategorier och en laguppställning åt dig. Sedan kan du
          importera din trupp och börja rita situationer.
        </p>

        <label className="mt-6 block text-xs font-medium uppercase tracking-wide text-slate-500">
          Lagets namn
          <input className="input mt-1" required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="t.ex. IF Elfsborg P15" />
        </label>
        <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-slate-500">
          Säsong
          <input className="input mt-1" value={season} onChange={(e) => setSeason(e.target.value)} />
        </label>

        {create.isError && (
          <div className="mt-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">Kunde inte skapa laget. Försök igen.</div>
        )}

        <button
          disabled={create.isPending || !name.trim()}
          className="mt-6 w-full rounded-lg bg-accent py-2.5 text-sm font-bold text-slate-950 disabled:opacity-40"
        >
          {create.isPending ? "Skapar…" : "Skapa lag"}
        </button>
        {enabled && (
          <button type="button" onClick={() => void signOut()} className="mt-3 w-full text-center text-xs text-slate-500 hover:text-slate-300">
            Logga ut
          </button>
        )}
      </form>
    </div>
  );
}
