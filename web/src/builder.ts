import { BUILDER_KEY_BINDINGS } from "./builder-keys.ts";
import { builderOpen } from "./builder-gate";
import { PIECES, PIECE_PACKS, clearChoices, filterTray, piecePack, pushRecent, trayGroups } from "./builder-pieces";
import { paintTrayThumbs } from "./builder-thumbs.ts";
import { mountBuilderScene, type BuilderView } from "./builder-scene";
import { GROUND_TOOLS, mountainRing } from "./terrain.ts";
import { prepareBlank, readBook, withAutosave, writeSlot, type SlotBook } from "./builder-slots.ts";
import { decodeLayout, encodeLayout } from "./yard-layout";

/**
 * Builds the piece buttons under category headings, so choosing one can arm that
 * piece.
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
 * Loads the recent piece ids kept in this browser. A missing or broken value becomes
 * an empty list, and only the first eight strings are kept.
 */
function readRecent(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === "string").slice(0, 8);
  } catch {
    return [];
  }
}

let recent = readRecent();

/**
 * Draws a button for each recent piece that is still in the catalog. The button clicks
 * the matching tray entry, so arming a piece has one path.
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
      document.querySelector<HTMLButtonElement>(`#builder-pieces button[data-piece="${id}"]`)?.click();
    });
    row.append(button);
  }
}

/**
 * Adds a button for every pack, with All pressed, and filters the tray when one is
 * chosen.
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
 * Recent uses the remembered ids. A heading hides when every button under it is
 * hidden.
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
    while (next && next.tagName !== "H2") {
      if (next instanceof HTMLButtonElement && !next.hidden) {
        any = true;
      }
      next = next.nextElementSibling;
    }
    heading.hidden = !any;
  }
}

/** Fills the clear menu with trees, walls, each category, and each pack. */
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

/** Lists each key binding in the keys sheet, in the order the sheet is written. */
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
 * can read. The snap button is cycled by the scene, which also shows the size.
 */
function wireSnap(): void {
  const fine = document.querySelector<HTMLButtonElement>("#builder-turn-15");
  const coarse = document.querySelector<HTMLButtonElement>("#builder-turn-90");
  /** Presses the fine turn step or the coarse one, and releases the other. */
  const choose = (fineOn: boolean): void => {
    fine?.setAttribute("aria-pressed", fineOn ? "true" : "false");
    coarse?.setAttribute("aria-pressed", fineOn ? "false" : "true");
    fine?.classList.toggle("is-on", fineOn);
    coarse?.classList.toggle("is-on", !fineOn);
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
  });
}

/**
 * Lets the tray hide, and lets its edge be dragged. The width stays between 280 and
 * 960 pixels.
 */
function wireTray(): void {
  const shell = document.querySelector<HTMLElement>(".builder");
  const toggle = document.querySelector<HTMLButtonElement>("#builder-tray-toggle");
  const handle = document.querySelector<HTMLElement>("#builder-tray-resize");
  if (!shell || !toggle || !handle) {
    return;
  }
  toggle.addEventListener("click", () => {
    const hidden = shell.classList.toggle("is-tray-hidden");
    toggle.textContent = hidden ? "Show" : "Hide";
    toggle.setAttribute("aria-expanded", hidden ? "false" : "true");
  });
  let resizing = false;
  let startX = 0;
  let startWidth = 640;
  handle.addEventListener("pointerdown", (event) => {
    if (shell.classList.contains("is-tray-hidden") || event.button !== 0) {
      return;
    }
    resizing = true;
    startX = event.clientX;
    startWidth = shell.querySelector(".builder-tray")?.getBoundingClientRect().width ?? 640;
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", (event) => {
    if (!resizing) {
      return;
    }
    const width = Math.min(960, Math.max(280, Math.round(startWidth + event.clientX - startX)));
    shell.style.setProperty("--tray-width", `${width}px`);
  });
  /** Ends a tray drag so later pointer moves leave the width alone. */
  const stopResize = (): void => {
    resizing = false;
  };
  handle.addEventListener("pointerup", stopResize);
  handle.addEventListener("pointercancel", stopResize);
}

/** Puts a status line in the builder note. */
function say(text: string): void {
  const note = document.querySelector("#builder-note");
  if (note) {
    note.textContent = text;
  }
}

/**
 * Reads the dev yard into the view. The visitor only hears about it when they asked to
 * load, so opening the page stays quiet.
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
    view.load(decoded.pieces, announce, decoded.terrain, decoded.cabin);
    if (announce) {
      say(decoded.pieces.length === 0 ? "The yard is empty." : "Loaded the yard.");
    }
  } catch {
    if (announce) {
      say("The layout could not be read.");
    }
  }
}

/** Sends the current yard to the dev layout endpoint and says whether it was saved. */
async function writeLayout(view: BuilderView): Promise<void> {
  try {
    const response = await fetch("/dev/yard-layout", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: encodeLayout(view.pieces(), view.terrain(), view.cabin()),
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
  void readLayout(view, false);
  document.querySelector("#builder-save")?.addEventListener("click", () => {
    void writeLayout(view);
  });
  document.querySelector("#builder-load")?.addEventListener("click", () => {
    void readLayout(view, true);
  });
  const SLOT_KEY = "quoin-builder-slots";
  let book: SlotBook = readBook(localStorage.getItem(SLOT_KEY));
  /** Writes the slot book into this browser, and says so when storage refuses. */
  const storeBook = (): void => {
    try {
      localStorage.setItem(SLOT_KEY, JSON.stringify(book));
    } catch {
      say("The slots could not be stored in this browser.");
    }
  };
  /**
   * Encodes the pieces, ground, and cabin into the layout text the slots and the save
   * button share.
   */
  const layoutText = (): string => encodeLayout(view.pieces(), view.terrain(), view.cabin());
  /**
   * Loads a layout string into the view. A missing, unreadable, or invalid layout is
   * explained instead of applied.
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
    view.load(decoded.pieces, true, decoded.terrain, decoded.cabin);
    say(done);
  };
  for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-save-slot]"))) {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.saveSlot);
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
  });
  document.querySelector("#builder-blank-no")?.addEventListener("click", () => {
    if (ask) {
      ask.hidden = true;
    }
    say("Kept this yard.");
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
    }
  });

  /**
   * Backs the current yard up under a new name, then clears it. Pass mountains to raise
   * a ring of mountains on the empty ground.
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

  /** Rebuilds the buttons that reopen each named backup. */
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
    autosaveTimer = window.setTimeout(() => {
      book = withAutosave(book, layoutText());
      storeBook();
    }, 800);
  });
}
