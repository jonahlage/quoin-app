import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type ProxyOptions } from "vite";
import { readYardLayout, writeYardLayout, YARD_BODY_LIMIT } from "./dev/yard-file.ts";
import { encodeLayout } from "./src/yard-layout.ts";

const webRoot = path.dirname(fileURLToPath(import.meta.url));

// The page imports this file as JSON. Vite's ?import transform would send
// JavaScript, and the browser refuses that for a JSON module.
function yardJsonModule(): Plugin {
  return {
    name: "yard-json-module",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathOnly = req.url?.split("?")[0] ?? "";
        if (pathOnly !== "/layouts/yard.json") {
          next();
          return;
        }

        const file = path.join(server.config.root, "layouts", "yard.json");
        let body: Buffer;
        try {
          body = fs.readFileSync(file);
        } catch {
          next();
          return;
        }

        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        res.end(body);
      });
    },
  };
}

// Dev-only rewrite. The production build input stays index.html.
function yardLayoutDev(): Plugin {
  const layoutPath = "/dev/yard-layout";
  return {
    name: "yard-layout-dev",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathOnly = req.url?.split("?")[0] ?? "";
        if (pathOnly !== layoutPath) {
          next();
          return;
        }
        const root = server.config.root;
        if (req.method === "GET") {
          const read = readYardLayout(root);
          res.statusCode = read.ok ? 200 : 400;
          res.setHeader("content-type", "application/json");
          res.setHeader("cache-control", "no-store");
          res.end(read.ok ? encodeLayout(read.pieces, read.terrain, read.cabin) : JSON.stringify({ error: read.error }));
          return;
        }
        if (req.method !== "PUT") {
          res.statusCode = 405;
          res.end();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        let tooBig = false;
        req.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > YARD_BODY_LIMIT) {
            tooBig = true;
            return;
          }
          chunks.push(Buffer.from(chunk));
        });
        req.on("end", () => {
          if (tooBig) {
            res.statusCode = 400;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: "That layout is too big." }));
            return;
          }
          const written = writeYardLayout(root, Buffer.concat(chunks).toString("utf8"));
          res.statusCode = written.ok ? 200 : 400;
          res.setHeader("content-type", "application/json");
          res.setHeader("cache-control", "no-store");
          res.end(written.ok ? encodeLayout(written.pieces, written.terrain, written.cabin) : JSON.stringify({ error: written.error }));
        });
      });
    },
  };
}

function cabinBuilderDev(): Plugin {
  const hiddenPath = "/builder";
  return {
    name: "cabin-builder-dev",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const pathOnly = req.url?.split("?")[0] ?? "";
        if (pathOnly === hiddenPath || pathOnly === `${hiddenPath}/`) {
          req.url = "/builder.html";
        }
        next();
      });
    },
  };
}

const securityHeaders = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

// Kestrel closes idle keep-alive sockets. Reusing one then fails with ECONNRESET, so the proxy turns keep-alive off.
const keepAliveOff = new http.Agent({ keepAlive: false });

function apiProxy(extra: ProxyOptions = {}): ProxyOptions {
  return {
    target: process.env.QUOIN_API_ORIGIN ?? "http://127.0.0.1:5080",
    agent: keepAliveOff,
    ...extra,
  };
}

export default defineConfig({
  plugins: [yardJsonModule(), yardLayoutDev(), cabinBuilderDev()],
  build: {
    rollupOptions: {
      input: path.resolve(webRoot, "index.html"),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    headers: securityHeaders,
    // web/test/proxy.test.ts fails if an API route's first segment is missing here.
    proxy: {
      "/health": apiProxy(),
      "/drafts": apiProxy(),
      "/editions": apiProxy(),
      "/proofs": apiProxy(),
      "/desk": apiProxy(),
      "/credentials": apiProxy(),
      "/sessions": apiProxy(),
      "/identity": apiProxy(),
      "/keys": apiProxy(),
      "/friends": apiProxy(),
      "/letters": apiProxy(),
      "/test-friend": apiProxy(),
      // HTML navigations stay here so /p/<token> can load the proof page. Other /p calls go to the API.
      "/p": apiProxy({
        bypass(req) {
          const header = req.headers.accept;
          const accept = Array.isArray(header) ? header.join(",") : header ?? "";
          if (accept.includes("text/html")) {
            return "/index.html";
          }
        },
      }),
    },
  },
  preview: {
    headers: securityHeaders,
  },
});
