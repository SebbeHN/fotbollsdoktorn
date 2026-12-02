# Projektkontext (levande dokument)

> Alla agenter: läs först, uppdatera sist. Håll kort och aktuellt. Datum i format ÅÅÅÅ-MM-DD.

## Vision
En app där tränare bygger upp sin trupp och laguppställning, definierar roller och skapar/presenterar fasta situationer visuellt, så att spelare förstår sina uppgifter.

## Nuläge (2026-11-26)
- Publicerat på Vercel + Supabase. Fungerar: Dashboard, Trupp (med import från CSV/Excel/inklistrat), Laguppställningar, Roller, Bibliotek, Editor (verktyg Flytta/Pil/Zon, boll, motståndarmarkörer, steg med OBS-text, autospar av instruktioner, rullgardin "Vem spelar rollen?" från vald laguppställning), TV-genomgång (`/genomgang`), PDF (liggande A4, en sida per steg), "Föreslå spelare" (baserat på duell-/huvudspelsbetyg).
- Exempeldata (hörna/frispark offensiv, hörna defensiv, vänster+höger) bygger på `facit fasta/`. Seeden är bara för lokal databas.
- Stub: `Matches`. Schemat har `Match`, `Opponent`, `SetPieceOverride`, `SetPieceVariantVersion` utan gränssnitt.
- **Ingen inloggning och ingen åtkomstkontroll.** Får inte öppnas för fler lag förrän det är gjort, se [SKALA_UPP.md](./SKALA_UPP.md).
- Inga automatiska tester.

## Backlog (prioriterad, högst först)
1. Inloggning (Supabase Auth) + åtkomstkontroll per lag + tester – *backend + frontend + qa-reviewer*
2. Skapa-lag-flöde med standardinnehåll och mallar – *backend + frontend*
3. Delningslänk för spelare (mobilvänlig läsvy) – *backend + set-piece-editor*
4. Staging-miljö, CI (build/lint), backup, Sentry – *lead + backend*
5. PWA (manifest, ikoner, lazy-loading) och mobilanpassad läsvy – *frontend*
6. Matcher, overrides, versionshistorik, taggar/sök – *backend + frontend*
7. Betyg (duell/huvudspel) i truppimporten – *backend + frontend*

## Beslut (med motivering)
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
Mål: göra appen redo för fler tränare. Gjort: skrev `docs/SKALA_UPP.md`. Kvar: allt i backloggen ovan, börja med punkt 1.

## Changelog (kort, senaste överst)
- 2026-12-02: Mobilanpassning (hamburgarmeny, genomgång med swipe, editor med fast plan och sidscrollbara verktyg, trupplista) samt manifest och appikon. Inloggningen ligger kvar på `feature/auth` (kommer efter demon).
- 2026-11-26: Skrev guiden SKALA_UPP.md och uppdaterade kontext och backlog.
- 2026-11-16: Ombyggd editor, TV-genomgång, PDF, truppimport, spelartilldelning via rullgardin; facit-baserad exempeldata publicerad.
- 2026-11-16: Satte upp Copilot-instruktioner, agentteam och detta kontextdokument.
