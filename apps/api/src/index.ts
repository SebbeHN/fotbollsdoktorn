// Local development entry point (Vercel uses /api/index.ts). Load apps/api/.env so that AUTH_DISABLED
// and the database URLs apply no matter how the server is started.
try {
  process.loadEnvFile(".env");
} catch {
  /* no .env file: rely on the real environment */
}

async function main() {
  const { app } = await import("./app");
  const port = Number(process.env.PORT ?? 4000);
  app.listen(port, () => {
    console.log(`API listening on http://localhost:${port}`);
  });
}

void main();
