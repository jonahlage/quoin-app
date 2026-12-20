import { BUILDER_KEY_BINDINGS } from "./builder-keys.ts";
import { blankAskLine, keptYardLine, turnStepLine } from "./builder-notes.ts";
import { scatterArmLine } from "./builder-scatter.ts";
import { TRAY_STORAGE, trayLine, trayOpen, trayValue } from "./builder-tray.ts";
import { builderOpen } from "./builder-gate";
import { PIECES, PIECE_PACKS, clearChoices, filterTray, piecePack, pushRecent, trayGroups, trayMissed } from "./builder-pieces";
import { paintTrayThumbs } from "./builder-thumbs.ts";
import { mountBuilderScene, type BuilderView } from "./builder-scene";
import { GROUND_TOOLS, brushSizeLine, brushStrengthLine, mountainRing, waterLevelLine } from "./terrain.ts";
import { keepStep, replaceAsk, slotFilled } from "./builder-keep.ts";
import { prepareBlank, readBook, slotKept, withAutosave, writeSlot, type SlotBook } from "./builder-slots.ts";
import { placeAutoLanterns } from "./auto-lanterns.ts";
import { decodeLayout, encodeLayout, layoutFileLine } from "./yard-layout";
import type { PlacedPiece } from "./builder-place.ts";

/**
 * Builds the piece buttons under category headings, so choosing one can arm that
 * piece.
 *
 * Takes no parameters. Returns nothing. Writes the tray in the page. A missing
 * tray is left alone.
 */
function fillTray(): void {
  const tray = document.querySelector("#builder-pieces");
  if (!tray) {
    return;
  }
  for (const group of trayGroups(PIECES)) {
    const heading = document.createElement("h2");
    heading.textContent = group.category;
    tray.append(heading);
    for (const piece of group.pieces) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.piece = piece.id;
      const thumb = document.createElement("img");
      thumb.className = "builder-thumb";
      thumb.alt = "";
      thumb.width = 160;
      thumb.height = 160;
      const name = document.createElement("span");
      name.textContent = piece.label;
      button.append(thumb, name);
      tray.append(button);
    }
  }
}

const RECENT_KEY = "quoin-builder-recent";

/**
 * Loads the recent piece ids kept in this browser.
 *
 * Takes no parameters. Returns up to eight strings. A missing or broken value
 * becomes an empty list, and only the first eight strings are kept. Reads
 * localStorage. Does not write it.
 */
function readRecent(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    // Drop anything that is not a piece id, then keep the newest eight.
    return parsed.filter((item): item is string => typeof item === "string").slice(0, 8);
  } catch {
    return [];
  }
}

let recent = readRecent();

/**
 * Draws a button for each recent piece that is still in the catalog.
 *
 * Takes no parameters. Returns nothing. The button clicks the matching tray
 * entry, so arming a piece has one path. Rebuilds the recent row. A missing
 * row is left alone.
 */
function renderRecent(): void {
  const row = document.querySelector("#builder-recent");
  if (!row) {
    return;
  }
  row.replaceChildren();
  for (const id of recent) {
    const piece = PIECES.find((item) => item.id === id);
    if (!piece) {
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = piece.label;
    button.addEventListener("click", () => {
      // Click the tray button so pick, recent, and filter stay on one path.
      document.querySelector<HTMLButtonElement>(`#builder-pieces button[data-piece="${id}"]`)?.click();
    });
    row.append(button);
  }
}

/**
 * Adds a button for every pack, with All pressed, and filters the tray when one is
 * chosen.
 *
 * Takes no parameters. Returns nothing. Writes the pack row. A missing row is
 * left alone.
 */
function fillPacks(): void {
  const row = document.querySelector("#builder-packs");
  if (!row) {
    return;
  }
  for (const name of ["All", ...PIECE_PACKS]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    if (name === "All") {
      button.classList.add("is-on");
    }
    button.addEventListener("click", () => {
      for (const other of Array.from(row.querySelectorAll("button"))) {
        other.classList.toggle("is-on", other === button);
      }
      applyFilter();
    });
    row.append(button);
  }
}

/**
 * Adds a button for All, Recent, and each category, and filters the tray when one is
 * chosen.
 *
 * Takes no parameters. Returns nothing. Writes the filter row. A missing row
 * is left alone.
 */
function fillFilters(): void {
  const row = document.querySelector("#builder-filters");
  if (!row) {
    return;
  }
  for (const name of ["All", "Recent", ...trayGroups(PIECES).map((group) => group.category)]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    if (name === "All") {
      button.classList.add("is-on");
    }
    button.addEventListener("click", () => {
      for (const other of Array.from(row.querySelectorAll("button"))) {
        other.classList.toggle("is-on", other === button);
      }
      applyFilter();
    });
    row.append(button);
  }
}

/**
 * Hides pieces that miss the search words, the chosen pack, or the chosen category.
 *
 * Takes no parameters. Returns nothing. Recent uses the remembered ids. A
 * heading hides when every button under it is hidden. When nothing is left,
 * the tray says so. Writes hidden flags on the tray. Missing tray, search, or
 * filter controls leave the page alone.
 */
function applyFilter(): void {
  const tray = document.querySelector("#builder-pieces");
  const input = document.querySelector<HTMLInputElement>("#builder-find");
  const row = document.querySelector("#builder-filters");
  if (!tray || !input || !row) {
    return;
  }
  const category = row.querySelector("button.is-on")?.textContent ?? "All";
  const pack = document.querySelector("#builder-packs button.is-on")?.textContent ?? "All";
  const words = input.value.trim().toLowerCase().split(/\s+/).filter((word) => word.length > 0);
  const shown = new Set<string>(
    category === "Recent"
      ? recent.filter((id) => {
          const piece = PIECES.find((item) => item.id === id);
          if (!piece) {
            return false;
          }
          if (pack !== "All" && piecePack(piece.id) !== pack) {
            return false;
          }
          return words.every((word) => piece.label.toLowerCase().includes(word));
        })
      : filterTray(PIECES, input.value, category, pack).map((piece) => piece.id),
  );
  for (const button of Array.from(tray.querySelectorAll<HTMLButtonElement>("button"))) {
    button.hidden = !shown.has(button.dataset.piece ?? "");
  }
  for (const heading of Array.from(tray.querySelectorAll("h2"))) {
    let next = heading.nextElementSibling;
    let any = false;
    // A heading owns the buttons until the next heading. Hide it when none of those show.
    while (next && next.tagName !== "H2") {
      if (next instanceof HTMLButtonElement && !next.hidden) {
        any = true;
      }
      next = next.nextElementSibling;
    }
    heading.hidden = !any;
  }
  const empty = document.querySelector<HTMLElement>("#builder-empty");
  if (empty) {
    empty.hidden = !trayMissed(shown.size);
  }
}

/**
 * Fills the clear menu with trees, walls, each category, and each pack.
 *
 * Takes no parameters. Returns nothing. Writes the clear select. A missing
 * select is left alone.
 */
function fillClearChoices(): void {
  const select = document.querySelector<HTMLSelectElement>("#builder-clear-choice");
  if (!select) {
    return;
  }
  for (const choice of clearChoices()) {
    const option = document.createElement("option");
    option.value = choice.id;
    option.textContent = choice.label;
    select.append(option);
  }
}

/**
 * Lists each key binding in the keys sheet, in the order the sheet is written.
 *
 * Takes no parameters. Returns nothing. Writes the keys list. A missing list
 * is left alone.
 */
function fillKeys(): void {
  const list = document.querySelector("#builder-keys-list");
  if (!list) {
    return;
  }
  for (const binding of BUILDER_KEY_BINDINGS) {
    const item = document.createElement("li");
    item.textContent = `${binding.keys} — ${binding.does}`;
    list.append(item);
  }
}

/**
 * Adds a button for each ground brush, tagged so the scene can tell which one was
 * chosen.
 *
 * Takes no parameters. Returns nothing. Writes the ground tray. A missing tray
 * is left alone.
 */
function fillGround(): void {
  const tray = document.querySelector("#builder-ground");
  if (!tray) {
    return;
  }
  for (const tool of GROUND_TOOLS) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = tool.label;
    button.dataset.brush = tool.id;
    tray.append(button);
  }
}

/**
 * Wires the two turn steps and scatter so each button keeps a pressed state the scene
 * can read.
 *
 * Takes no parameters. Returns nothing. The snap button is cycled by the scene,
 * which also shows the size. Missing buttons are left alone.
 */
function wireSnap(): void {
  const fine = document.querySelector<HTMLButtonElement>("#builder-turn-15");
  const coarse = document.querySelector<HTMLButtonElement>("#builder-turn-90");
  /**
   * Presses the fine turn step or the coarse one, and releases the other.
   *
   * `fineOn` is true for the fifteen-degree step. Returns nothing. Writes the
   * pressed state and says which step is on.
   */
  const choose = (fineOn: boolean): void => {
    fine?.setAttribute("aria-pressed", fineOn ? "true" : "false");
    coarse?.setAttribute("aria-pressed", fineOn ? "false" : "true");
    fine?.classList.toggle("is-on", fineOn);
    coarse?.classList.toggle("is-on", !fineOn);
    say(turnStepLine(fineOn));
  };
  fine?.addEventListener("click", () => {
    choose(true);
  });
  coarse?.addEventListener("click", () => {
    choose(false);
  });
  const scatter = document.querySelector<HTMLButtonElement>("#builder-scatter");
  scatter?.addEventListener("click", () => {
    const on = scatter.getAttribute("aria-pressed") === "true";
    scatter.setAttribute("aria-pressed", on ? "false" : "true");
    scatter.classList.toggle("is-on", !on);
    say(scatterArmLine(!on));
  });
}

/**
 * Shows or hides the piece list and labels the toggle for that state.
 *
 * `shell` is the builder frame, `toggle` is the tray button, `open` is whether
 * the list should show, and `announce` is whether to speak the change. Returns
 * nothing. The note is spoken only when the visitor asked, so opening the page
 * stays quiet. Writes classes and aria on the tray.
 */
function paintTray(shell: HTMLElement, toggle: HTMLButtonElement, open: boolean, announce: boolean): void {
  shell.classList.toggle("is-tray-hidden", !open);
  toggle.textContent = open ? "Hide pieces" : "Show pieces";
  toggle.setAttribute("aria-expanded", open ? "true" : "false");
  const body = document.querySelector<HTMLElement>("#builder-tray-body");
  if (body) {
    body.toggleAttribute("inert", !open);
    body.setAttribute("aria-hidden", open ? "false" : "true");
  }
  if (announce) {
    say(trayLine(!open));
  }
}

/**
 * Lets the tray hide, remembers that choice, and lets its edge be dragged.
 *
 * Takes no parameters. Returns nothing. The width stays between 280 and 960
 * pixels. Reads and writes localStorage. Missing shell, toggle, or handle
 * leaves the page alone.
 */
function wireTray(): void {
  const shell = document.querySelector<HTMLElement>(".builder");
  const toggle = document.querySelector<HTMLButtonElement>("#builder-tray-toggle");
  const handle = document.querySelector<HTMLElement>("#builder-tray-resize");
  if (!shell || !toggle || !handle) {
    return;
  }
  let open = true;
  try {
    open = trayOpen(localStorage.getItem(TRAY_STORAGE));
  } catch {
    open = true;
  }
  paintTray(shell, toggle, open, false);
  toggle.addEventListener("click", () => {
    const next = shell.classList.contains("is-tray-hidden");
    paintTray(shell, toggle, next, true);
    try {
      localStorage.setItem(TRAY_STORAGE, trayValue(next));
    } catch {
      // The list still changes for this visit.
    }
  });
  let resizing = false;
  let startX = 0;
  let startWidth = 640;
  handle.addEventListener("pointerdown", (event) => {
    if (shell.classList.contains("is-tray-hidden") || event.button !== 0) {
      return;
    }
    resizing = true;
    shell.classList.add("is-tray-resizing");
    startX = event.clientX;
    startWidth = shell.querySelector(".builder-tray")?.getBoundingClientRect().width ?? 640;
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", (event) => {
    if (!resizing) {
      return;
    }
    // Keep the tray wide enough to read a piece name, and short of covering the yard.
    const width = Math.min(960, Math.max(280, Math.round(startWidth + event.clientX - startX)));
    shell.style.setProperty("--tray-width", `${width}px`);
  });
  /**
   * Ends a tray drag so later pointer moves leave the width alone.
   *
   * Takes no parameters. Returns nothing. Clears the resizing flag and the
   * resizing class.
   */
  const stopResize = (): void => {
    resizing = false;
    shell.classList.remove("is-tray-resizing");
  };
  handle.addEventListener("pointerup", stopResize);
  handle.addEventListener("pointercancel", stopResize);
}

/**
 * Puts a status line in the builder note.
 *
 * `text` is the line to show. Returns nothing. A missing note is left alone.
 */
function say(text: string): void {
  const note = document.querySelector("#builder-note");
  if (note) {
    note.textContent = text;
  }
}

/**
 * Reads the dev yard into the view.
 *
 * `view` is the live builder scene and `announce` is whether to speak the
 * result. Returns a promise that settles when the fetch finishes. The visitor
 * only hears about it when they asked to load, so opening the page stays
 * quiet. Loads pieces, ground, and cabin into the view on success.
 */
async function readLayout(view: BuilderView, announce: boolean): Promise<void> {
  try {
    const response = await fetch("/dev/yard-layout");
    const decoded = decodeLayout(await response.json());
    if (!response.ok || !decoded.ok) {
      if (announce) {
        say(decoded.ok ? "The layout could not be read." : decoded.error);
      }
      return;
    }
    const pieces = piecesToShow(decoded);
    view.load(pieces, announce, decoded.terrain, decoded.cabin);
    if (announce) {
      say(pieces.length === 0 ? "The yard is empty." : "Loaded the yard.");
    }
  } catch {
    if (announce) {
      say("The layout could not be read.");
    }
  }
}

let lanternsKept = false;

/**
 * Remembers whether the automatic lanterns are already in this yard, and returns
 * the pieces the builder should show.
 *
 * `layout` is the decoded yard, with its pieces and whether lanterns were
 * already kept. Returns the pieces to load, including lanterns placed when the
 * yard still needs them. Writes `lanternsKept` so a later save keeps that
 * choice.
 */
function piecesToShow(layout: { pieces: readonly PlacedPiece[]; lanterns: boolean }): PlacedPiece[] {
  const placed = placeAutoLanterns(layout);
  lanternsKept = placed.lanterns;
  return placed.pieces;
}

/**
 * Sends the current yard to the dev layout endpoint and says whether it was saved.
 *
 * `view` is the live builder scene. Returns a promise that settles when the
 * put finishes. Writes the note. Does not change the yard.
 */
async function writeLayout(view: BuilderView): Promise<void> {
  try {
    const response = await fetch("/dev/yard-layout", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: encodeLayout(view.pieces(), view.terrain(), view.cabin(), lanternsKept),
    });
    if (!response.ok) {
      say("The yard could not be saved.");
      return;
    }
    say("Saved the yard.");
  } catch {
    say("The yard could not be saved.");
  }
}

if (!builderOpen({ dev: import.meta.env.DEV, pathname: window.location.pathname })) {
  window.location.replace("/");
} else {
  const canvas = document.querySelector<HTMLCanvasElement>("#builder-view");
  if (!canvas) {
    throw new Error("Missing builder view.");
  }
  fillKeys();
  fillGround();
  fillClearChoices();
  wireSnap();
  fillPacks();
  fillFilters();
  fillTray();
  renderRecent();
  document.querySelector("#builder-pieces")?.addEventListener("click", (event) => {
    const target = event.target;
    const button = target instanceof Element ? target.closest("button") : null;
    const id = button instanceof HTMLButtonElement ? button.dataset.piece : undefined;
    if (!id) {
      return;
    }
    recent = pushRecent(recent, id);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    } catch {
      // The tray still remembers the piece for this visit.
    }
    renderRecent();
    applyFilter();
  });
  wireTray();
  const pieces = document.querySelector("#builder-pieces");
  if (pieces) {
    paintTrayThumbs(pieces);
  }
  const view = mountBuilderScene(canvas);
  document.querySelector("#builder-find")?.addEventListener("input", () => {
    applyFilter();
  });
  // Speaks once when the slider is released, so dragging does not flood the note.
  document.querySelector("#builder-size")?.addEventListener("change", (event) => {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }
    const size = Number(input.value);
    if (!Number.isFinite(size)) {
      return;
    }
    say(brushSizeLine(size));
  });
  document.querySelector("#builder-strength")?.addEventListener("change", (event) => {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }
    const strength = Number(input.value);
    if (!Number.isFinite(strength)) {
      return;
    }
    say(brushStrengthLine(strength));
  });
  document.querySelector("#builder-water-level")?.addEventListener("change", (event) => {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }
    const level = Number(input.value);
    if (!Number.isFinite(level)) {
      return;
    }
    say(waterLevelLine(level));
  });
  void readLayout(view, false);
  document.querySelector("#builder-save")?.addEventListener("click", () => {
    void writeLayout(view);
  });
  document.querySelector("#builder-load")?.addEventListener("click", () => {
    void readLayout(view, true);
  });
  const SLOT_KEY = "quoin-builder-slots";
  let book: SlotBook = readBook(localStorage.getItem(SLOT_KEY));
  /**
   * Marks each Open button that already holds a yard, so a full slot is visible before
   * it is opened.
   *
   * Takes no parameters. Returns nothing. Writes the pressed class and title on
   * each open-slot button.
   */
  const paintSlots = (): void => {
    for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-open-slot]"))) {
      const kept = slotKept(book, Number(button.dataset.openSlot));
      button.classList.toggle("is-on", kept);
      button.title = kept ? "Open the yard kept in this slot" : "This slot is empty";
    }
  };
  /**
   * Writes the slot book into this browser, and says so when storage refuses.
   *
   * Takes no parameters. Returns nothing. Writes localStorage, then paints the
   * slot buttons.
   */
  const storeBook = (): void => {
    try {
      localStorage.setItem(SLOT_KEY, JSON.stringify(book));
    } catch {
      say("The slots could not be stored in this browser.");
    }
    paintSlots();
  };
  paintSlots();
  /**
   * Encodes the pieces, ground, and cabin into the layout text the slots and the save
   * button share.
   *
   * Takes no parameters. Returns the layout JSON. Reads the live view. Does not
   * write storage.
   */
  const layoutText = (): string => encodeLayout(view.pieces(), view.terrain(), view.cabin(), lanternsKept);
  /**
   * Loads a layout string into the view.
   *
   * `text` is the stored or imported layout, `empty` is the line when there is
   * no text, and `done` is the line after a successful load. Returns nothing.
   * A missing, unreadable, or invalid layout is explained instead of applied.
   */
  const openJson = (text: string | null, empty: string, done: string): void => {
    if (!text) {
      say(empty);
      return;
    }
    let decoded: ReturnType<typeof decodeLayout>;
    try {
      decoded = decodeLayout(JSON.parse(text));
    } catch {
      say("The layout file is not a layout.");
      return;
    }
    if (!decoded.ok) {
      say(decoded.error);
      return;
    }
    view.load(piecesToShow(decoded), true, decoded.terrain, decoded.cabin);
    say(done);
  };
  for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-save-slot]"))) {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.saveSlot);
      const note = document.querySelector("#builder-note")?.textContent ?? "";
      // A filled slot asks once. The second press, after that ask is showing, writes.
      if (keepStep(slotFilled(book.slots[index]), note, index) === "ask") {
        say(replaceAsk(index));
        return;
      }
      book = writeSlot(book, index, layoutText());
      storeBook();
      say(`Kept slot ${index + 1}.`);
    });
  }
  for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-open-slot]"))) {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.openSlot);
      openJson(book.slots[index] ?? null, "That slot is empty.", `Opened slot ${index + 1}.`);
    });
  }
  document.querySelector("#builder-autosave")?.addEventListener("click", () => {
    book = readBook(localStorage.getItem(SLOT_KEY));
    openJson(book.autosave, "There is no autosave yet.", "Opened the autosave.");
  });
  document.querySelector("#builder-export")?.addEventListener("click", () => {
    const blob = new Blob([layoutText()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "yard.json";
    link.click();
    URL.revokeObjectURL(url);
    say("Exported the yard.");
  });
  const file = document.querySelector<HTMLInputElement>("#builder-import");
  document.querySelector("#builder-import-open")?.addEventListener("click", () => {
    say(layoutFileLine());
    file?.click();
  });
  file?.addEventListener("change", () => {
    const chosen = file.files?.[0];
    file.value = "";
    if (!chosen) {
      return;
    }
    void chosen.text().then((text) => {
      openJson(text, "The layout file is not a layout.", "Imported the yard.");
    });
  });
  document.querySelector("#builder-clear")?.addEventListener("click", () => {
    const choice = document.querySelector<HTMLSelectElement>("#builder-clear-choice")?.value ?? "";
    const removed = view.clearMatching(choice);
    say(removed === 0 ? "None of those are placed." : `Cleared ${removed}.`);
  });
  document.querySelector("#builder-remove-cabin")?.addEventListener("click", () => {
    if (!view.removeCabin()) {
      say("The cabin is already gone.");
    }
  });
  document.querySelector("#builder-restore-cabin")?.addEventListener("click", () => {
    if (!view.restoreCabin()) {
      say("The cabin is already here.");
    }
  });
  const ask = document.querySelector<HTMLElement>("#builder-blank-ask");
  document.querySelector("#builder-blank")?.addEventListener("click", () => {
    if (ask) {
      ask.hidden = false;
    }
    say(blankAskLine());
  });
  document.querySelector("#builder-blank-no")?.addEventListener("click", () => {
    if (ask) {
      ask.hidden = true;
    }
    say(keptYardLine());
  });
  document.querySelector("#builder-blank-yes")?.addEventListener("click", () => {
    if (ask) {
      ask.hidden = true;
    }
    clearToBlank(false);
  });
  document.querySelector("#builder-blank-mountains")?.addEventListener("click", () => {
    if (ask) {
      ask.hidden = true;
    }
    clearToBlank(true);
  });
  window.addEventListener("keydown", (event) => {
    if (event.code === "Escape" && ask && !ask.hidden) {
      ask.hidden = true;
      say(keptYardLine());
    }
  });

  /**
   * Backs the current yard up under a new name, then clears it.
   *
   * `mountains` is whether to raise a ring of mountains on the empty ground,
   * defaulting to false. Returns nothing. Stores the named backup, then blanks
   * the view.
   */
  function clearToBlank(mountains = false): void {
    const prepared = prepareBlank(book, layoutText(), new Date());
    book = prepared.book;
    storeBook();
    renderNamed();
    if (mountains) {
      view.blank({ pieces: [], terrain: mountainRing(), cabin: false });
      say(`Backed up as ${prepared.name}, then raised mountains.`);
      return;
    }
    view.blank();
    say(`Backed up as ${prepared.name}, then cleared the yard.`);
  }

  /**
   * Rebuilds the buttons that reopen each named backup.
   *
   * Takes no parameters. Returns nothing. Writes the named-backup row. A
   * missing row is left alone.
   */
  function renderNamed(): void {
    const row = document.querySelector("#builder-named");
    if (!row) {
      return;
    }
    row.replaceChildren();
    for (const slot of book.named) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `Open ${slot.name}`;
      button.addEventListener("click", () => {
        openJson(slot.json, "That backup is empty.", `Opened ${slot.name}.`);
      });
      row.append(button);
    }
  }

  renderNamed();
  let autosaveTimer = 0;
  view.onChange(() => {
    window.clearTimeout(autosaveTimer);
    // Wait until edits pause, so a drag does not write the slot book on every frame.
    autosaveTimer = window.setTimeout(() => {
      book = withAutosave(book, layoutText());
      storeBook();
    }, 800);
  });
}
