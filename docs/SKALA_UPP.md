# Guide: skala upp Fotbollsdoktorn till fler tränare och en riktig webbapp

Skriven utifrån koden som den ser ut nu (november 2026). Läs den tillsammans med [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md).

## 1. Var vi står

| Område | Status |
|---|---|
| Hosting | Vercel (webb + API som serverless-funktion), Supabase Postgres. Kör redan på webben. |
| Data per lag | Allt hänger på `Team`: spelare, laguppställningar, roller, situationer. Databasen är alltså redan **förberedd för flera lag**. |
| Inloggning | **Finns inte.** Hela API:t är öppet och appen väljer automatiskt första laget (`App.tsx`, `useBootstrapTeam`). |
| Behörighet | **Finns inte.** Routes tar `teamId` eller ett id i URL:en och kontrollerar inte vem som frågar. |
| Nytt lag | `POST /api/teams` skapar bara ett tomt lag. Roller, kategorier och laguppställning måste skapas för hand (seeden gör det men vägrar köra mot produktion). |
| Mobil/installation | Ingen manifestfil, ingen service worker. Sidan är byggd för dator/TV. |
| Tester | Inga automatiska tester. |

Slutsats: för **en** tränare fungerar det i dag. Innan fler tränare får använda samma installation **måste** punkt 2 och 3 göras, annars ser alla alla lags data och kan ändra den.

## 2. Måste göras först: inloggning och åtkomst

### Val av inloggning
Använd **Supabase Auth** (ni har redan Supabase). E-post med magisk länk eller Google-inloggning passar tränare bättre än lösenord.

1. Aktivera Auth i Supabase-projektet och lägg till `SUPABASE_URL` och `SUPABASE_ANON_KEY` som miljövariabler i Vercel (webben) samt `SUPABASE_JWT_SECRET` (endast API:t).
2. Webben: logga in med `@supabase/supabase-js`, skicka åtkomsttoken som `Authorization: Bearer …` i `apps/web/src/api/client.ts` (en enda plats, alla anrop går genom den).
3. API:t: en middleware i `apps/api/src/app.ts` som verifierar token och sätter `req.user`. Alla `/api`-routes utom `/api/health` ska kräva den.
4. Koppla inloggningen till tabellen `User` (finns redan med `teamId` och `role`). Vid första inloggning skapas en `User` utan lag och användaren skickas till "Skapa lag" (se punkt 4).

### Behörighet (det viktigaste säkerhetsarbetet)
Varje route måste kontrollera att resursen tillhör användarens lag. Mönstret är redan enkelt eftersom allt leder tillbaka till `Team`:

- `/teams/:teamId/...` → `teamId === req.user.teamId`
- `/variants/:id`, `/stages/:id`, `/roles/:id`, `/zones/:id`, `/movements/:id`, `/stage-positions/:id` → slå upp lag via kedjan (t.ex. `variant.setPiece.category.teamId`, se hur `setPieceVariants.ts` redan gör på rad ~69) och jämför.
- `/players/:id`, `/lineups/:id`, `/tactical-roles/:id` → har egen `teamId`.
- `GET /api/teams` ska bara returnera användarens eget lag.

Gör en liten hjälpfunktion `assertTeamAccess(req, teamId)` och en per resurstyp som hittar `teamId`. Börja med att lägga på kontrollen i **alla** routes och skriv sedan ett test per resurstyp: "användare i lag A får 404 på lag B:s resurs".

Roller (`UserRole`: `HEAD_COACH`, `ASSISTANT_COACH`, `SET_PIECE_COACH`, `PLAYER`) finns i schemat. Börja enkelt: alla i laget kan redigera, `PLAYER` får bara läsa. Förfina senare.

Extra skydd i Supabase: slå på **Row Level Security** på alla tabeller utan policies (blockerar direktåtkomst via Supabases egna API, trafiken går ändå via Prisma med servicenyckel).

## 3. Delning med spelarna (det som gör att fler vill använda det)

Mål: tränaren skickar en länk, spelarna ser situationen på mobilen utan att logga in.

- Lägg till `shareToken` (slumpad, ej gissningsbar) på `SetPieceVariant` eller en egen tabell `ShareLink` med utgångsdatum. Ny migration, additiv.
- Öppet läs-API: `GET /api/public/:token` returnerar bara det som behövs för TV-läget.
- Ny sida `/dela/:token` som återanvänder `PresentDeck` och `PitchCanvas` (båda har redan `readOnly`). Gör layouten mobilanpassad: plan överst, uppgifter under, svep mellan steg.
- Tränaren ska kunna återkalla länken.

## 4. Nytt lag: onboarding

I dag måste en utvecklare köra seed. Det behöver bli en knapp. Lägg en funktion `createTeamWithDefaults(name, season)` i API:t som i en transaktion skapar:

1. `Team`
2. En standardlaguppställning (4-3-3) med tomma positioner. `Position` är **global** (11 rader, delas av alla lag) och ska inte dupliceras.
3. Positionella roller per position (som seeden i `apps/api/prisma/seed.ts` gör).
4. Kategoriträdet Offensiva/Defensiva → Hörnor, Frisparkar, Inkast, Straffar, Avspark, med tomma situationer (hörna vänster/höger m.fl.).
5. Eventuellt en **mall-situation** per typ, så att ett nytt lag inte börjar med tom skärm. Flytta exemplen från seeden till en återanvändbar funktion.

Flöde i webben: inloggad utan lag → "Skapa ditt lag" → "Importera trupp" (finns) → lagets första situation. Ta bort `useBootstrapTeam` och läs i stället lag från den inloggade användaren.

Seeden ska fortsätta vara lokal-only (den truncatar allt, och vägrar redan köra mot icke-lokal databas).

## 5. Göra det till en riktig webbapp (PWA)

Det är redan en webbapp, men för att den ska kännas som en app på telefon/surfplatta:

- `apps/web/public/manifest.webmanifest` (namn, ikoner 192/512, `display: standalone`, `theme_color`), länkad i `index.html`.
- Byt `lang="en"` och `<title>web</title>` i `index.html` till svenska och "Fotbollsdoktorn".
- Service worker via `vite-plugin-pwa` för att cacha appskalet. **Cacha inte `/api`-anrop aggressivt** (data ska vara färsk). Offline-läge för genomgångar är ett senare steg: cacha den valda situationens JSON innan träning.
- Mobilanpassa editorn **sist**. Tränare ritar på dator/surfplatta; spelarna tittar på mobil. Prioritera därför läsvyn (punkt 3).
- Koden är splitad dåligt: bygget varnar för en 1 MB stor JS-fil. Lazy-loada editorn och PDF-exporten med `React.lazy`/dynamisk import så att delningssidan blir snabb på mobilnät.

## 6. Drift och kostnad

- **Miljöer:** skapa ett separat Supabase-projekt för test/staging. Använd Vercels Preview-deploys mot det. I dag finns bara produktion.
- **Migreringar:** kör `npm run prisma:deploy` mot produktion **före** att koden som behöver dem deployas (annars går sidan sönder). Automatisera som ett steg i bygget eller en GitHub Action, och gör alltid bara additiva ändringar (ny kolumn nullable först, rensa senare).
- **Säkerhetskopia:** slå på Supabases dagliga backup (Pro-plan) innan riktiga tränare lägger in data. Tills dess: exportera regelbundet.
- **Anslutningar:** appen använder redan poolern (port 6543, `DATABASE_URL`) för körning och direktanslutning (`DIRECT_URL`) för migreringar. Behåll det; serverless utan pooler tar slut på anslutningar snabbt.
- **Övervakning:** koppla på Sentry (gratisnivå) i både webb och API, och Vercel Analytics.
- **Kostnadsuppskattning:** Vercel Hobby och Supabase Free räcker för att testa med några lag. Räkna med Pro på båda (ungefär 25 USD per månad vardera) när riktiga lag förlitar sig på tjänsten.
- **Domän:** köp en egen domän och koppla den i Vercel innan länkar delas till spelare.

## 7. Kvalitet innan fler användare

- **Tester:** börja med de som skyddar mot dataläckor (åtkomst per lag, punkt 2) och med `roleResolution`, importen av trupp (`/players/import`) och "föreslå spelare". Vitest räcker.
- **CI:** en GitHub Action som kör `npm run build` och lint vid varje pull request. Sluta pusha direkt till `main` när fler jobbar i repot; använd pull requests.
- **Integritet (GDPR):** spelarnas namn och eventuellt foto är personuppgifter, och många spelare är under 18. Behövs: integritetspolicy, möjlighet att radera ett lag/en spelare, samtycke eller vårdnadshavares godkännande för ungdomar, samt att delningslänkar inte visar mer än nödvändigt (förnamn kan räcka).
- **Missbruk:** begränsa hur ofta `/players/import` och skapande av lag får anropas (rate limit), och sätt storleksgräns (finns redan: 2 MB JSON, max 300 spelare per import).

## 8. Föreslagen ordning

1. **Inloggning + åtkomstkontroll + tester** (punkt 2). Utan detta ska ingen ny tränare få komma in.
2. **Skapa lag-flöde med standardinnehåll** (punkt 4).
3. **Delningslänk för spelare** (punkt 3). Det här är det som gör att tränare vill ha appen.
4. **Staging-miljö, CI, backup, Sentry** (punkt 6 och 7).
5. **PWA och mobilanpassning av läsvyn** (punkt 5).
6. Sedan: matcher och motståndarlag (finns i schemat, saknar gränssnitt), versionshistorik, lagbibliotek att kopiera situationer mellan lag.

Uppskattning för en utvecklare som kan koden: punkt 1 ≈ 3–5 arbetsdagar, 2 ≈ 2, 3 ≈ 3, 4 ≈ 2, 5 ≈ 2–3.

## 9. Beslut ni behöver ta

- Ska en tränare kunna ha **flera lag** (t.ex. A-lag och P15)? Då behövs en koppling `User ↔ Team` av typen många-till-många i stället för `User.teamId`.
- Ska **klubbar** vara en nivå ovanför lag (delade situationer för hela klubben)?
- Ska situationer kunna **delas mellan lag** eller säljas som mallar?
- Gratis eller betalt? Det påverkar hur mycket ni behöver bygga kring konton och fakturering (Stripe).
