# Quoin

Quoin is a small cabin you explore in the browser. You sign in with a passkey, write a scroll, and keep it on the shelf. A raven can carry a sealed scroll to a friend. The hall and the yard are 3D.

The server is a .NET API. The page is a Vite app written in TypeScript, using three.js.

## Run the API

Install the .NET SDK listed in `global.json` (10.0.404).

```bash
dotnet run --project api/Quoin.Api.csproj --launch-profile Quoin.Api
```

The API listens on http://127.0.0.1:5080. By default the database file is `api/data/quoin.sqlite`. Set `Quoin__DatabasePath` to use a different sqlite file.

## Run the web app

From `web/`:

```bash
npm install
npm run dev
```

Open http://localhost:5173. The dev server forwards API calls to http://127.0.0.1:5080. Start the API first.

The cabin builder is at http://localhost:5173/builder while the dev server is running.

## Tests

API, from the repo root:

```bash
dotnet test api/Quoin.Api.csproj
```

Web unit tests, from `web/`:

```bash
npm test
```

Browser tests need the API and the Vite dev server already running, and a Playwright Chromium build:

```bash
cd web
npx playwright install chromium
npm run e2e
```

Point the API at an empty sqlite file with `Quoin__DatabasePath` before the browser run if you do not want it to open `api/data/quoin.sqlite`.
