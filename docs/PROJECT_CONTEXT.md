# Projektkontext (levande dokument)

> Alla agenter: läs först, uppdatera sist. Håll kort och aktuellt. Datum i format ÅÅÅÅ-MM-DD.

## Vision
En app där tränare bygger upp sin trupp och laguppställning, definierar roller och skapar/presenterar fasta situationer visuellt, så att spelare förstår sina uppgifter.

## Nuläge (2026-11-26)
- Publicerat på Vercel + Supabase. Fungerar: Dashboard, Trupp (med import från CSV/Excel/inklistrat), Laguppställningar, Roller, Bibliotek, Editor (verktyg Flytta/Pil/Zon, boll, motståndarmarkörer, steg med OBS-text, autospar av instruktioner, rullgardin "Vem spelar rollen?" från vald laguppställning), TV-genomgång (`/genomgang`), PDF (liggande A4, en sida per steg), "Föreslå spelare" (baserat på duell-/huvudspelsbetyg).
- Exempeldata (hörna/frispark offensiv, hörna defensiv, vänster+höger) bygger på `facit fasta/`. Seeden är bara för lokal databas.
- Stub: `Matches`. Schemat har `Match`, `Opponent`, `SetPieceOverride`, `SetPieceVariantVersion` utan gränssnitt.
- **Inloggning (Supabase, Google/e-post), lagisolering och adminkonto** (se [INLOGGNING.md](./INLOGGNING.md)). Admin = e-post i `ADMIN_EMAILS`; kan stänga av/aktivera/ta bort användare och flytta lag eller kopiera varianter mellan tränare på `/admin`. Supabase-projektet delas med ölpriser-appen (schema `fotbollsdoktorn`).
- Automatiska tester finns bara för åtkomstkontrollen (`npm test --workspace=@fotbollsdoktorn/api`, kräver lokal databas).

## Backlog (prioriterad, högst först)
1. Mallsituationer för nya lag, bjuda in tränare i gränssnittet, lagroller – *backend + frontend*
3. Delningslänk för spelare (mobilvänlig läsvy) – *backend + set-piece-editor*
4. Staging-miljö, CI (build/lint), backup, Sentry – *lead + backend*
5. PWA (manifest, ikoner, lazy-loading) och mobilanpassad läsvy – *frontend*
6. Matcher, overrides, versionshistorik, taggar/sök – *backend + frontend*
7. Betyg (duell/huvudspel) i truppimporten – *backend + frontend*

## Beslut (med motivering)
- 2026-12: Skriv aldrig många rader i en loop i en Prisma-transaktion mot produktion (pooler + Vercel är långsamt, 5 s-gräns); använd `createMany` och sätt `timeout`.
- 2026-12: Vercel typkollar API:t utan `strict` och skriver ut TS-varningar i bygget (blockerar inte). Kan städas genom att ge Vercel samma tsconfig som lokalt.
- 2026-08: Monorepo med npm workspaces och delad `shared` så API och UI delar typer.
- 2026-08: Normaliserade koordinater (0..1) så uppställningar är oberoende av skärmstorlek och PDF-format.
- 2026-08: Express återanvänds som Vercel serverless function (`api/index.ts`) istället för separat server.
- 2026-08: Supabase Postgres via pooler (runtime) och direkt anslutning (migrationer).

- 2026-11: En roll får spelare bara via `SetPieceRole.assignedPositionId` + vald laguppställning (positionella roller fyller inte längre sig själva).
- 2026-11: TV-läget är huvudsättet att presentera; delningslänk för mobil och PDF kommer efter. Inga spelarnamn på planen, bara nummer; namn står i listan bredvid.
- 2026-11: Ändringar som kräver migrering: kör `prisma migrate deploy` mot Supabase **före** deploy (additiva ändringar). Seeden får aldrig köras mot produktion.

## Öppna frågor till användaren
- Ska en tränare kunna ha flera lag? Ska klubbar vara en nivå över lag? Gratis eller betalt? (se SKALA_UPP.md, avsnitt 9)
- Ska frisparkens slutpunkt ligga närmare mål (som hörnan)?

## Handoff (senaste överlämning)
Mål: göra appen redo för fler tränare. Gjort: inloggning, lagisolering, adminkonto med avstängning och överföring av lag/varianter, mobilanpassning. Kvar: ägaren testar Google-inloggningen i produktion (Google testing mode kräver testanvändare eller publicering, egen domän + integritetspolicy på sikt), sedan resten av backloggen.

## Changelog (kort, senaste överst)
- 2026-12-10: Truppimport sparar nu nya spelare med bulk-insert (tidigare timeout på Vercel/pooler med ~25 spelare, bekräftat fixat av ägaren). Byt namn på situationer/varianter i biblioteket. Dialogen visar felkod vid misslyckad import.
- 2026-12-08: Adminkonto (`ADMIN_EMAILS`): sida `/admin`, avstängning (`User.disabled`, migration `add_user_disabled`), borttagning, flytta lag, kopiera varianter med förhandsgranskning. 79 tester. Inloggning släpps i produktion.
- 2026-11-27: Gren `feature/mobile` (ovanpå `feature/auth`): mobilanpassning (hamburgarmeny, genomgång med swipe, editor med fast plan och sidscrollbara verktyg, trupplista), manifest + appikon så den kan läggas på hemskärmen.
- 2026-11-26: Gren `feature/auth`: Supabase-inloggning, lagisolering på alla routes (61 tester), skapa-lag-flöde med standardinnehåll, `team:assign`-skript.
- 2026-11-26: Skrev guiden SKALA_UPP.md och uppdaterade kontext och backlog.
- 2026-11-16: Ombyggd editor, TV-genomgång, PDF, truppimport, spelartilldelning via rullgardin; facit-baserad exempeldata publicerad.
- 2026-11-16: Satte upp Copilot-instruktioner, agentteam och detta kontextdokument.
