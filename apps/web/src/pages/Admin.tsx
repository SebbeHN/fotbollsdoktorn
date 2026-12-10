import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiDelete, apiGet, apiPost } from "../api/client";

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  disabled: boolean;
  isAdmin: boolean;
  createdAt: string;
  team: { id: string; name: string } | null;
}

interface AdminTeam {
  id: string;
  name: string;
  season: string | null;
  players: number;
  variants: number;
  members: { email: string; disabled: boolean }[];
}

interface CopyResult {
  dryRun: boolean;
  copied: { setPiece: string; name: string; roles: number; stages: number; zones: number; arrows: number }[];
  skipped: { setPiece: string; name: string; reason: string }[];
}

interface TransferResult {
  dryRun: boolean;
  teamName: string;
  fromKept: boolean;
}

const errorText = (e: unknown) => {
  const raw = e instanceof Error ? e.message : String(e);
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "string" ? parsed : raw;
  } catch {
    return raw;
  }
};

/** Platform administration: who uses the app, suspend/remove accounts, hand teams and variants to others. */
export function Admin() {
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => apiGet<AdminUser[]>("/admin/users") });
  const teams = useQuery({ queryKey: ["admin-teams"], queryFn: () => apiGet<AdminTeam[]>("/admin/teams") });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin-users"] });
    void qc.invalidateQueries({ queryKey: ["admin-teams"] });
  };

  const setDisabled = useMutation({
    mutationFn: ({ id, disabled }: { id: string; disabled: boolean }) =>
      apiPost(`/admin/users/${id}/${disabled ? "disable" : "enable"}`),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (id: string) => apiDelete(`/admin/users/${id}`), onSuccess: refresh });

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <h1 className="text-2xl font-semibold text-white">Administration</h1>
      <p className="mt-1 text-sm text-slate-400">Användare och lag. Bara du som administratör ser den här sidan.</p>

      <section className="mt-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Användare ({users.data?.length ?? 0})</h2>
        {users.isError && <p className="mt-2 text-sm text-red-300">Kunde inte hämta användare.</p>}
        <div className="mt-2 overflow-x-auto rounded-lg border border-surface-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-raised text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">E-post</th>
                <th className="hidden px-4 py-3 md:table-cell">Lag</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {users.data?.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-white">{u.email}</div>
                    <div className="text-xs text-slate-500 md:hidden">{u.team?.name ?? "Inget lag"}</div>
                  </td>
                  <td className="hidden px-4 py-3 text-slate-300 md:table-cell">{u.team?.name ?? <span className="text-slate-600">Inget lag</span>}</td>
                  <td className="px-4 py-3">
                    {u.isAdmin ? (
                      <span className="rounded-full bg-accent/15 px-2 py-1 text-xs text-accent">Admin</span>
                    ) : u.disabled ? (
                      <span className="rounded-full bg-red-500/15 px-2 py-1 text-xs text-red-400">Avstängd</span>
                    ) : (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-1 text-xs text-emerald-400">Aktiv</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {!u.isAdmin && (
                      <>
                        <button
                          onClick={() => {
                            if (u.disabled || confirm(`Stänga av ${u.email}? Inget raderas och du kan aktivera kontot igen.`)) {
                              setDisabled.mutate({ id: u.id, disabled: !u.disabled });
                            }
                          }}
                          className="mr-3 py-1 text-xs text-slate-300 hover:text-accent"
                        >
                          {u.disabled ? "Aktivera" : "Stäng av"}
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`Ta bort kontot ${u.email}? Laget och all data finns kvar, bara inloggningen tas bort.`)) {
                              remove.mutate(u.id);
                            }
                          }}
                          className="py-1 text-xs text-slate-500 hover:text-red-400"
                        >
                          Ta bort
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Lag ({teams.data?.length ?? 0})</h2>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          {teams.data?.map((t) => (
            <div key={t.id} className="rounded-lg border border-surface-border bg-surface-raised p-4">
              <div className="font-medium text-white">
                {t.name} {t.season && <span className="text-xs text-slate-500">{t.season}</span>}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {t.players} spelare · {t.variants} varianter
              </div>
              <div className="mt-2 text-xs text-slate-500">
                {t.members.length === 0
                  ? "Ingen användare kopplad"
                  : t.members.map((m) => `${m.email}${m.disabled ? " (avstängd)" : ""}`).join(", ")}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <TransferTeam users={users.data ?? []} onDone={refresh} />
        <CopyVariants users={users.data ?? []} onDone={refresh} />
      </div>
    </div>
  );
}

function EmailField({ label, name, users }: { label: string; name: string; users: AdminUser[] }) {
  const listId = `emails-${name}`;
  return (
    <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
      {label}
      <input
        className="input mt-1 normal-case"
        type="email"
        name={name}
        list={listId}
        autoComplete="off"
        placeholder="namn@exempel.se"
      />
      <datalist id={listId}>
        {users.map((u) => (
          <option key={u.id} value={u.email} />
        ))}
      </datalist>
    </label>
  );
}

// Values are read from the form when a button is clicked: browser autofill and datalist picks can
// fill an input without a change event, which left controlled state empty and the buttons disabled.
function readForm(form: HTMLFormElement | null) {
  const f = new FormData(form ?? undefined);
  return {
    from: String(f.get("from") ?? "").trim(),
    to: String(f.get("to") ?? "").trim(),
    keep: f.get("keep") === "on",
  };
}

function TransferTeam({ users, onDone }: { users: AdminUser[]; onDone: () => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<(TransferResult & { key: string; from: string; to: string; keep: boolean }) | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: (v: { from: string; to: string; keep: boolean; dryRun: boolean }) =>
      apiPost<TransferResult>("/admin/transfer-team", { fromEmail: v.from, toEmail: v.to, keepFrom: v.keep, dryRun: v.dryRun }),
  });

  function go(dryRun: boolean) {
    const v = readForm(formRef.current);
    setError(null);
    setDone(null);
    if (!v.from || !v.to) {
      setError("Fyll i både från- och till-adress.");
      return;
    }
    const key = `${v.from}|${v.to}|${v.keep}`;
    if (!dryRun && preview?.key !== key) {
      setPreview(null);
      setError("Uppgifterna har ändrats sedan förhandsgranskningen. Förhandsgranska igen.");
      return;
    }
    run.mutate(
      { ...v, dryRun },
      {
        onSuccess: (r) => {
          if (dryRun) setPreview({ ...r, ...v, key });
          else {
            setPreview(null);
            setDone(`Klart: "${r.teamName}" tillhör nu ${v.to}${r.fromKept ? ` (och ${v.from})` : `. ${v.from} har inte längre åtkomst.`}`);
            onDone();
          }
        },
        onError: (e) => {
          setPreview(null);
          setError(errorText(e));
        },
      }
    );
  }

  return (
    <section className="rounded-lg border border-surface-border bg-surface-raised p-5">
      <h2 className="text-base font-semibold text-white">Flytta ett helt lag till en annan e-post</h2>
      <p className="mt-1 text-sm text-slate-400">Alla varianter, spelare och uppställningar följer med. Mottagaren får inte ha ett annat lag.</p>
      <form ref={formRef} onSubmit={(e) => e.preventDefault()} onInput={() => setPreview(null)} className="mt-4 space-y-3">
        <EmailField label="Från" name="from" users={users.filter((u) => u.team)} />
        <EmailField label="Till" name="to" users={users} />
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" name="keep" />
          Båda ska ha åtkomst till laget
        </label>
      </form>
      {error && <div className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
      {done && <div className="mt-3 rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-300">{done}</div>}
      {preview && (
        <div className="mt-3 rounded-lg border border-surface-border p-3 text-sm text-slate-200">
          "{preview.teamName}" flyttas från {preview.from} till {preview.to}
          {preview.keep ? " (båda behåller åtkomst)" : `, och ${preview.from} förlorar åtkomsten`}.
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <button type="button" disabled={run.isPending} onClick={() => go(true)} className="rounded-md border border-surface-border px-4 py-2 text-sm text-slate-200 disabled:opacity-40">
          Förhandsgranska
        </button>
        <button type="button" disabled={!preview || run.isPending} onClick={() => go(false)} className="rounded-md bg-accent px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40">
          Genomför
        </button>
      </div>
    </section>
  );
}

function CopyVariants({ users, onDone }: { users: AdminUser[]; onDone: () => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<(CopyResult & { key: string }) | null>(null);
  const [done, setDone] = useState<CopyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: (v: { from: string; to: string; dryRun: boolean }) =>
      apiPost<CopyResult>("/admin/copy-variants", { fromEmail: v.from, toEmail: v.to, dryRun: v.dryRun }),
  });

  function go(dryRun: boolean) {
    const { from, to } = readForm(formRef.current);
    setError(null);
    setDone(null);
    if (!from || !to) {
      setError("Fyll i både från- och till-adress.");
      return;
    }
    const key = `${from}|${to}`;
    if (!dryRun && preview?.key !== key) {
      setPreview(null);
      setError("Uppgifterna har ändrats sedan förhandsgranskningen. Förhandsgranska igen.");
      return;
    }
    run.mutate(
      { from, to, dryRun },
      {
        onSuccess: (r) => {
          if (dryRun) setPreview({ ...r, key });
          else {
            setPreview(null);
            setDone(r);
            onDone();
          }
        },
        onError: (e) => {
          setPreview(null);
          setError(errorText(e));
        },
      }
    );
  }

  const shown = preview ?? done;
  return (
    <section className="rounded-lg border border-surface-border bg-surface-raised p-5">
      <h2 className="text-base font-semibold text-white">Kopiera varianter till en annan tränare</h2>
      <p className="mt-1 text-sm text-slate-400">
        Mottagaren behåller sina egna varianter, inget skrivs över och inga spelare kopieras. Mottagaren måste ha loggat in och skapat sitt lag.
      </p>
      <form ref={formRef} onSubmit={(e) => e.preventDefault()} onInput={() => setPreview(null)} className="mt-4 space-y-3">
        <EmailField label="Från" name="from" users={users.filter((u) => u.team)} />
        <EmailField label="Till" name="to" users={users.filter((u) => u.team)} />
      </form>
      {error && <div className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
      {shown && (
        <div className="mt-3 space-y-1 rounded-lg border border-surface-border p-3 text-sm">
          <div className="text-xs uppercase tracking-wide text-slate-500">{preview ? "Så här skulle det bli" : "Kopierat"}</div>
          {shown.copied.map((c, i) => (
            <div key={i} className="text-slate-200">
              ✓ {c.setPiece} / {c.name} <span className="text-xs text-slate-500">({c.stages} steg, {c.roles} roller, {c.arrows} pilar)</span>
            </div>
          ))}
          {shown.skipped.map((s, i) => (
            <div key={i} className="text-amber-300">
              ✗ {s.setPiece} / {s.name}: {s.reason}
            </div>
          ))}
          {shown.copied.length === 0 && shown.skipped.length === 0 && <div className="text-slate-400">Inga varianter att kopiera.</div>}
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <button type="button" disabled={run.isPending} onClick={() => go(true)} className="rounded-md border border-surface-border px-4 py-2 text-sm text-slate-200 disabled:opacity-40">
          Förhandsgranska
        </button>
        <button type="button" disabled={!preview || preview.copied.length === 0 || run.isPending} onClick={() => go(false)} className="rounded-md bg-accent px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40">
          Kopiera
        </button>
      </div>
    </section>
  );
}
