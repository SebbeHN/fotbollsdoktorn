import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useMe, useTeams } from "../../api/hooks";
import { useAppStore } from "../../state/appStore";
import { useAuth } from "../../state/auth";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/fasta-situationer", label: "Fasta situationer" },
  { to: "/genomgang", label: "Genomgång på TV" },
  { to: "/trupp", label: "Trupp" },
  { to: "/laguppstallningar", label: "Laguppställningar" },
  { to: "/roller", label: "Roller" },
  { to: "/matcher", label: "Matcher" },
];

/** Sidebar on wide screens; on a phone a top bar with a slide-in menu. */
export function AppShell() {
  const { data: teams } = useTeams();
  const currentTeamId = useAppStore((s) => s.currentTeamId);
  const team = teams?.find((t) => t.id === currentTeamId);
  const { enabled, signOut } = useAuth();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  const menu = (
    <>
      <div className="px-5 py-5">
        <div className="text-sm uppercase tracking-widest text-slate-500">Fotbollsdoktorn</div>
        <div className="mt-1 truncate text-lg font-semibold text-slate-100">{team?.name ?? "Laddar lag..."}</div>
        {team?.season && <div className="text-xs text-slate-500">{team.season}</div>}
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {[...NAV_ITEMS, ...(me?.user.isAdmin ? [{ to: "/admin", label: "Administration", end: false }] : [])].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `block rounded-md px-3 py-3 text-sm font-medium transition-colors md:py-2 ${
                isActive ? "bg-accent/15 text-accent" : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="px-5 py-4 text-xs text-slate-500">
        {enabled && me ? (
          <>
            <div className="truncate" title={me.user.email}>
              {me.user.email}
            </div>
            <button onClick={() => void signOut()} className="mt-1 py-1 text-slate-400 hover:text-white">
              Logga ut
            </button>
          </>
        ) : (
          <span className="text-slate-600">Fotbollsdoktorn</span>
        )}
      </div>
    </>
  );

  return (
    <div className="flex h-dvh flex-col bg-surface text-slate-100 md:flex-row">
      <header className="flex flex-shrink-0 items-center gap-3 border-b border-surface-border bg-surface-raised px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:hidden">
        <button
          onClick={() => setOpen(true)}
          aria-label="Öppna menyn"
          className="flex h-10 w-10 items-center justify-center rounded-md text-xl text-slate-200 active:bg-white/10"
        >
          ☰
        </button>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{team?.name ?? "Fotbollsdoktorn"}</div>
          <div className="text-[10px] uppercase tracking-widest text-slate-500">Fotbollsdoktorn</div>
        </div>
      </header>

      <aside className="hidden w-60 flex-shrink-0 flex-col border-r border-surface-border bg-surface-raised md:flex">
        {menu}
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <aside
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface-raised pt-[env(safe-area-inset-top)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {menu}
          </aside>
        </div>
      )}

      <main className="min-h-0 min-w-0 flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
