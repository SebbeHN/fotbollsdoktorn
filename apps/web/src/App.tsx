import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { useLineups, useMe, useTeams } from "./api/hooks";
import { useAuth } from "./state/auth";
import { Login } from "./pages/Login";
import { Onboarding } from "./pages/Onboarding";
import { Admin } from "./pages/Admin";
import { useAppStore } from "./state/appStore";
import { Dashboard } from "./pages/Dashboard";
import { Squad } from "./pages/Squad";
import { Lineups } from "./pages/Lineups";
import { Roles } from "./pages/Roles";
import { SetPieceLibrary } from "./pages/library/SetPieceLibrary";
import { SetPieceEditor } from "./pages/editor/SetPieceEditor";
import { Matches } from "./pages/Matches";
import { PresentSetup } from "./pages/present/PresentSetup";
import { PresentDeck } from "./pages/present/PresentDeck";

/** Single-team MVP bootstrap: picks the first team and its default lineup so
 * every page has a teamId/lineupId to work with without a login flow. */
function useBootstrapTeam() {
  const { data: teams } = useTeams();
  const currentTeamId = useAppStore((s) => s.currentTeamId);
  const setCurrentTeamId = useAppStore((s) => s.setCurrentTeamId);
  const setCurrentLineupId = useAppStore((s) => s.setCurrentLineupId);
  const { data: lineups } = useLineups(currentTeamId ?? undefined);

  useEffect(() => {
    if (!currentTeamId && teams && teams.length > 0) {
      setCurrentTeamId(teams[0].id);
    }
  }, [teams, currentTeamId, setCurrentTeamId]);

  useEffect(() => {
    if (lineups && lineups.length > 0) {
      const defaultLineup = lineups.find((l) => l.isDefault) ?? lineups[0];
      setCurrentLineupId(defaultLineup.id);
    }
  }, [lineups, setCurrentLineupId]);
}

/** Login → team → app. Without a configured login (local development) it goes straight to the team. */
export default function App() {
  const { enabled, loading, session } = useAuth();
  if (enabled && loading) return <Splash>Laddar…</Splash>;
  if (enabled && !session) return <Login />;
  return <SignedIn />;
}

function Splash({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center bg-surface text-slate-400">{children}</div>;
}

function SignedIn() {
  const me = useMe();
  if (me.isLoading) return <Splash>Laddar…</Splash>;
  if (me.isError && me.error instanceof Error && me.error.message.includes("ACCOUNT_DISABLED")) return <Suspended />;
  if (me.isError) {
    return (
      <Splash>
        <div className="text-center">
          <p>Kunde inte nå servern.</p>
          <button onClick={() => me.refetch()} className="mt-3 rounded-md border border-surface-border px-4 py-2 text-sm text-slate-200">
            Försök igen
          </button>
        </div>
      </Splash>
    );
  }
  if (!me.data?.team) return <Onboarding email={me.data?.user.email ?? ""} />;
  return <TeamApp />;
}

function Suspended() {
  const { signOut } = useAuth();
  return (
    <Splash>
      <div className="max-w-sm px-6 text-center">
        <h1 className="text-xl font-semibold text-white">Kontot är avstängt</h1>
        <p className="mt-2 text-sm">Din åtkomst till Fotbollsdoktorn är pausad. Kontakta administratören om du tror att det är ett misstag. Ditt lag och dina varianter finns kvar.</p>
        <button onClick={() => void signOut()} className="mt-4 rounded-md border border-surface-border px-4 py-2 text-sm text-slate-200">
          Logga ut
        </button>
      </div>
    </Splash>
  );
}

function TeamApp() {
  useBootstrapTeam();
  const { data: me } = useMe();

  return (
    <Routes>
      <Route path="/genomgang/spela" element={<PresentDeck />} />
      <Route element={<AppShell />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/matcher" element={<Matches />} />
        <Route path="/fasta-situationer" element={<SetPieceLibrary />} />
        <Route path="/fasta-situationer/variant/:variantId" element={<SetPieceEditor />} />
        <Route path="/trupp" element={<Squad />} />
        <Route path="/laguppstallningar" element={<Lineups />} />
        <Route path="/roller" element={<Roles />} />
        {me?.user.isAdmin && <Route path="/admin" element={<Admin />} />}
        <Route path="/genomgang" element={<PresentSetup />} />
        <Route path="/presentation" element={<Navigate to="/genomgang" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
