import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type ProxyOptions } from "vite";
import { readYardLayout, writeYardLayout, YARD_BODY_LIMIT } from "./dev/yard-file.ts";
import { encodeLayout } from "./src/yard-layout.ts";

const webRoot = path.dirname(fileURLToPath(import.meta.url));

/**
 * Serve the saved yard file as JSON during dev.
 *
 * Takes no parameters. Returns a Vite plugin. The page imports this file
 * as JSON. Vite's ?import transform would send JavaScript, and the browser
 * refuses that for a JSON module. Side effects: registers a middleware
 * that reads `layouts/yard.json` and writes that body on the response.
 */
function yardJsonModule(): Plugin {
  return {
    name: "yard-json-module",
    apply: "serve",
    /**
     * Attach the yard JSON middleware to the dev server.
     *
     * `server` is the running Vite server. Returns nothing. Side effects:
     * adds a middleware that answers `/layouts/yard.json` with the file
     * bytes, or passes the request on when that file cannot be read.
     */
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

/**
 * Serve the yard layout read and write path during dev.
 *
 * Takes no parameters. Returns a Vite plugin. The production build input
 * stays index.html. Side effects: registers a middleware on `/dev/yard-layout`.
 */
function yardLayoutDev(): Plugin {
  const layoutPath = "/dev/yard-layout";
  return {
    name: "yard-layout-dev",
    // Serve-only: the production cabin build must not expose this read and write path.
    apply: "serve",
    /**
     * Attach the yard layout middleware to the dev server.
     *
     * `server` is the running Vite server. Returns nothing. GET reads the
     * saved layout. PUT writes a posted layout. Other methods get 405.
     * Side effects: reads or writes `layouts/yard.json` through the yard
     * file helpers, and writes the JSON response.
     */
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathOnly = req.url?.split("?")[0] ?? "";
        // Other paths stay with Vite. This middleware only owns the yard layout route.
        if (pathOnly !== layoutPath) {
          next();
          return;
        }
        const root = server.config.root;
        // GET returns the saved layout so the builder can load the yard on this machine.
        if (req.method === "GET") {
          const read = readYardLayout(root);
          res.statusCode = read.ok ? 200 : 400;
          res.setHeader("content-type", "application/json");
          res.setHeader("cache-control", "no-store");
          res.end(read.ok ? encodeLayout(read.pieces, read.terrain, read.cabin, read.lanterns) : JSON.stringify({ error: read.error }));
          return;
        }
        // Only GET and PUT are allowed. Anything else is refused without reading the body.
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
          // Stop keeping chunks once the body is over the limit, so a large post cannot fill memory.
          if (size > YARD_BODY_LIMIT) {
            tooBig = true;
            return;
          }
          chunks.push(Buffer.from(chunk));
        });
        req.on("end", () => {
          // A body over the limit is refused before decode or write, and the saved file stays as it was.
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
          res.end(written.ok ? encodeLayout(written.pieces, written.terrain, written.cabin, written.lanterns) : JSON.stringify({ error: written.error }));
        });
      });
    },
  };
}

/**
 * Rewrite the builder path to builder.html during dev.
 *
 * Takes no parameters. Returns a Vite plugin. The cabin build input stays
 * index.html, so this rewrite exists only while the dev server is running.
 * Side effects: registers a middleware that rewrites `/builder` and
 * `/builder/` to `/builder.html`.
 */
function cabinBuilderDev(): Plugin {
  const hiddenPath = "/builder";
  return {
    name: "cabin-builder-dev",
    // Serve-only: a production visit must not open the builder, even if the file is still on disk.
    apply: "serve",
    /**
     * Attach the builder rewrite to the dev server.
     *
     * `server` is the running Vite server. Returns nothing. Side effects:
     * adds a middleware that points `/builder` and `/builder/` at
     * `/builder.html`, then passes the request on.
     */
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const pathOnly = req.url?.split("?")[0] ?? "";
        // Vite serves builder.html by file name. /builder and /builder/ are
        // rewritten so a dev visit can open the builder without putting that
        // page in the cabin build.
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

/**
 * Build the proxy options that send cabin API calls to the local host.
 *
 * `extra` is optional proxy fields merged on top, such as a bypass.
 * Returns the proxy options. The target is QUOIN_API_ORIGIN, or
 * http://127.0.0.1:5080 when that is unset. Does not start the proxy.
 */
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
        /**
         * Keep an HTML visit to a proof link on this dev server.
         *
         * `req` is the incoming request. Returns `/index.html` when the
         * Accept header asks for HTML, so the proof page can load.
         * Returns nothing for other `/p` calls, and those go to the API.
         * Does not write a response.
         */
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
