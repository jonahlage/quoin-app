import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { TRAY_STORAGE, trayOpen, trayValue } from "../src/builder-tray.ts";

const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const script = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");

/**
 * The pieces tray stays open unless this browser stored it as closed. An unknown stored value still opens it.
 */
test("the pieces tray stays open unless it was closed", () => {
  assert.equal(trayOpen(null), true);
  assert.equal(trayOpen("open"), true);
  assert.equal(trayOpen("closed"), false);
  assert.equal(trayOpen("shut"), true);
  assert.equal(trayValue(true), "open");
  assert.equal(trayValue(false), "closed");
  assert.equal(TRAY_STORAGE, "quoin-builder-tray");
});

/**
 * Hiding the tray is labeled, slides the panel shut, and is remembered for the next visit.
 */
test("hiding the pieces tray is labeled, slides shut, and is remembered", () => {
  assert.match(page, /id="builder-tray-toggle"[^>]*>Hide pieces</);
  assert.match(page, /aria-controls="builder-tray-body"/);
  assert.match(page, /id="builder-tray-body"/);
  // The slide is a short grid change; a drag to resize turns that slide off.
  assert.match(css, /\.builder\s*\{[^}]*transition:\s*grid-template-columns\s+220ms\s+ease/);
  assert.match(css, /\.builder\.is-tray-hidden\s*\{[^}]*grid-template-columns:\s*168px\s+minmax\(0,\s*1fr\)/);
  assert.match(css, /\.builder\.is-tray-resizing\s*\{[^}]*transition:\s*none/);
  assert.match(script, /TRAY_STORAGE/);
  assert.match(script, /trayOpen/);
  assert.match(script, /trayValue/);
  assert.match(script, /Hide pieces/);
  assert.match(script, /Show pieces/);
  assert.match(script, /is-tray-resizing/);
});
