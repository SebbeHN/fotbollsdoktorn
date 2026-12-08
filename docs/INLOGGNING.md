# Inloggning och lag

Alla tränare loggar in med Supabase Auth och ser bara sitt eget lags data. Det här dokumentet beskriver hur det fungerar och hur du slår på det.

## Hur det fungerar

1. Webben loggar in användaren hos Supabase (e-postlänk eller Google) och skickar inloggningstoken som `Authorization: Bearer …` i varje anrop (`apps/web/src/api/client.ts`).
2. API:t (`apps/api/src/auth.ts`) verifierar token med projektets publika nycklar. Inga hemligheter behövs. Allt under `/api` utom `/api/health` kräver inloggning, och är inloggningen inte konfigurerad svarar API:t 503 i stället för att släppa in alla.
3. Användaren kopplas till tabellen `User` via **e-postadressen**. En ny användare utan lag får skapa ett lag (`POST /api/me/team`). Då skapas lagets roller, kategorier och laguppställning automatiskt (`services/teamSetup.ts`).
4. Varje route är skyddad i `apps/api/src/app.ts` av en `guard(...)` (`access.ts`) som slår upp vilket lag objektet tillhör. Någon annans objekt ser ut som att de inte finns (404). Id:n i anropens innehåll (spelare, roller, laguppställning) kontrolleras också.

## Slå på det (en gång)

### 1. Supabase
- **Authentication → Providers:** *Email* är på som standard. Vill du ha Google, aktivera *Google* och följ Supabases guide.
- **Authentication → URL Configuration:** sätt *Site URL* till hemsidans adress (t.ex. `https://fotbollsdoktorn.vercel.app`) och lägg samma adress, samt `http://localhost:5173`, under *Redirect URLs*. Annars når inloggningslänken inte tillbaka till appen.
- **Project Settings → API:** kopiera *Project URL* och *anon public key*. Nyckeln är publik och får finnas i webbläsaren. Den hemliga *service_role*-nyckeln ska aldrig användas här.

### 2. Vercel (Project → Settings → Environment Variables)
| Variabel | Värde |
|---|---|
| `SUPABASE_URL` | Project URL (till API:t) |
| `VITE_SUPABASE_URL` | samma Project URL (till webben) |
| `VITE_SUPABASE_ANON_KEY` | anon public key |

`VITE_`-variablerna bakas in vid bygget, så gör en ny deploy efter att du lagt in dem. Sätt dem för både *Production* och *Preview* om du vill testa på en förhandsdeploy av grenen.

Använder ditt projekt fortfarande den gamla delade hemligheten (HS256) i stället för nycklar (ES256) behövs även `SUPABASE_JWT_SECRET`. Ditt nuvarande projekt använder ES256 och behöver den inte.

### 3. Ge dig själv det befintliga laget
Utan det får du skapa ett nytt, tomt lag första gången du loggar in. Kör (mot produktionsdatabasen, med dess `DATABASE_URL`):

```
npm run team:assign --workspace=@fotbollsdoktorn/api -- din@epost.se
```

Skriptet kopplar e-postadressen till laget (finns bara ett lag väljs det automatiskt, annars anger du lagets id som sista argument). Samma kommando används för att **bjuda in en annan tränare** till ett lag: kör det med hens e-post och lagets id, så hamnar hen i laget vid första inloggningen.

## Administratör (avstängning, borttagning, flytta varianter)

Sätt `ADMIN_EMAILS` (kommaseparerad lista, i Vercel och lokalt `apps/api/.env`) till de e-postadresser som ska vara plattformsadmin, t.ex. `sebbe_97@outlook.com`. De får menyvalet **Administration** (`/admin`, API under `/api/admin`, alla anrop kräver admin):

- **Stäng av / Aktivera:** den avstängde får skärmen "Kontot är avstängt" (API: 403 `ACCOUNT_DISABLED`). Inget raderas, så kontot kan aktiveras igen när betalningen kommit in.
- **Ta bort:** tar bort inloggningen (User-raden). Laget och dess data finns kvar och kan flyttas till någon annan.
- **Flytta ett helt lag** till en annan e-post (`POST /admin/transfer-team`). Mottagaren får inte ha ett annat lag. Avsändaren förlorar åtkomst om du inte kryssar i att båda ska behålla den.
- **Kopiera varianter** till en annan tränares lag (`POST /admin/copy-variants`). Roller och situationer matchas på namn, inget skrivs över (vid namnkrock får kopian "(kopia)"), spelare kopieras aldrig. Mottagaren måste ha loggat in och skapat sitt lag.
- Båda har förhandsgranskning (`dryRun`) innan du genomför. Admins kan inte stängas av eller tas bort via gränssnittet.

Avstängning slår igenom inom ca 15 sekunder (användarcache i API:t). En migration (`add_user_disabled`) måste köras mot databasen före deploy.

## Lokal utveckling
- `apps/api/.env` har `AUTH_DISABLED=1`: då hoppar API:t över inloggning och använder det första laget. Flaggan **ignoreras när `NODE_ENV=production`** (alltså alltid på Vercel).
- Webben visar ingen inloggning om `VITE_SUPABASE_URL` är tom (se `apps/web/.env.example`).
- Vill du testa riktig inloggning lokalt: ta bort `AUTH_DISABLED`, sätt `SUPABASE_URL` i `apps/api/.env` och `VITE_SUPABASE_*` i `apps/web/.env.local`.

## Tester
```
npm test --workspace=@fotbollsdoktorn/api
```
79 tester (61 isolering, 18 admin). Isoleringstesterna skapar två lag och kontrollerar att ingen tränare kan läsa, ändra eller radera den andras data (varje typ av objekt, 51 olika anrop), att felaktiga/utgångna token avvisas och att nya lag får sitt standardinnehåll. De kräver en **lokal** databas och vägrar köra mot något annat.

## Det som återstår
- Bjuda in tränare via gränssnittet (idag via skriptet ovan).
- Roller i laget: alla i ett lag kan idag redigera allt, `PLAYER` är inte begränsad till läsning.
- Mallsituationer för nya lag (nya lag får tomma situationer).
- Delningslänk för spelare utan inloggning.
