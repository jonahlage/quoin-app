import { restPoint, shelfLook, shelfStand, standLook, tableLook, tableStand } from "./hall-frame.ts";
import { RAVEN_XZ, SCROLL_XZ } from "./table-layout.ts";

/**
 * A short tour for a new library: write, seal, the shelf, friends, and the raven.
 * It is shown once. Skip or Done closes it, and this browser remembers that it is done.
 */

/**
 * The part of the cabin a step turns the traveler toward.
 */
export type GuidePlace = "write" | "seal" | "shelf" | "friends" | "raven";

/** One step of the cabin tour, and the place it looks at. */
export type GuideStep = {
  title: string;
  body: string;
  place: GuidePlace;
};

/** The five steps, in the order a new library walks them. */
export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    title: "Write",
    body: "Write the title and the words.",
    place: "write",
  },
  {
    title: "Seal",
    body: "Seal rolls the scroll and stamps the wax.",
    place: "seal",
  },
  {
    title: "Shelf",
    body: "Move to shelf puts it in a cubby. Click the cubby to take it back.",
    place: "shelf",
  },
  {
    title: "Friends",
    body: "Friends keeps your id and the people you write to.",
    place: "friends",
  },
  {
    title: "Send by raven",
    body: "Send by raven carries the sealed scroll to a friend.",
    place: "raven",
  },
];

/** The words painted for one step, and the place it looks at. The last step's button is Done. */
export type GuideView = {
  title: string;
  body: string;
  count: string;
  nextLabel: string;
  last: boolean;
  place: GuidePlace;
};

/** The small store the tour remembers itself in. A private window may throw. */
export type GuideStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

// A step in from the chair, still clear of the table top, looking down at the wax.
const SEAL_STAND = { x: 0.55, z: 1.22 };

// Near the chair, clear of it, turned toward the raven on the far left of the table.
const RAVEN_STAND = { x: 0.15, z: 1.32 };

/**
 * The stand and the look for one guide step. Desk points sit on the writing table.
 */
export type GuideWalk = {
  view: "start" | "shelf" | "table";
  frame: "desk" | "room";
  stand: { x: number; z: number };
  look: { x: number; z: number };
};

const GUIDE_PREFIX = "quoin-guide:";

/**
 * The storage key for one library's tour. Two libraries on one browser do not share it.
 *
 * `publicId` is the library's public id. Returns the key. Does not read storage.
 */
export function guideStorageKey(publicId: string): string {
  return GUIDE_PREFIX + publicId;
}

/**
 * Whether this library has already been shown the tour. A storage failure counts as not
 * shown, so the page still opens.
 *
 * `store` is the browser store. `publicId` is the library's public id. Returns
 * "done" only when that library's key is "done". A missing key or a thrown
 * read returns "new". Does not write storage.
 */
export function readGuide(store: GuideStore, publicId: string): "new" | "done" {
  try {
    return store.getItem(guideStorageKey(publicId)) === "done" ? "done" : "new";
  } catch {
    // A private window can refuse storage. Treat that as not shown so the
    // tour can still run for this visit.
    return "new";
  }
}

/**
 * Remembers that this library has been shown the tour, so a later visit does not show it again.
 *
 * `store` is the browser store. `publicId` is the library's public id. Returns
 * nothing. Writes "done" under that library's key. A thrown write is ignored,
 * so Skip and Done still close the tour for this view.
 */
export function markGuideDone(store: GuideStore, publicId: string): void {
  try {
    store.setItem(guideStorageKey(publicId), "done");
  } catch {
    // A private window can refuse storage. The tour still closes for this view.
  }
}

/**
 * The words and the place for one step. An index past either end stays on the first or last step.
 *
 * `index` is the step, counting from 0. Returns the title, body, count, button
 * label, whether this is the last step, and the place. Does not move the camera.
 */
export function guideView(index: number): GuideView {
  const lastIndex = GUIDE_STEPS.length - 1;
  // An index past either end stays on the first or last step, so Next and a
  // stale index cannot walk off the tour.
  const clamped = Math.min(Math.max(index, 0), lastIndex);
  const step = GUIDE_STEPS[clamped];
  const last = clamped === lastIndex;
  return {
    title: step.title,
    body: step.body,
    count: `${clamped + 1} of ${GUIDE_STEPS.length}`,
    nextLabel: last ? "Done" : "Next",
    last,
    place: step.place,
  };
}

/**
 * Where the traveler stands for one step, and what they turn to face.
 * A desk frame is the writing table's own floor. A room frame is the hall.
 *
 * `place` is the step's cabin place. Returns the view, the frame, the stand,
 * and the look. Write, seal, and the raven use the desk frame so a placed
 * table still gets those stands. The shelf and friends use the room. Does
 * not walk.
 */
export function guideWalk(place: GuidePlace): GuideWalk {
  if (place === "write") {
    // The writing stand looks down the table, the same stance as sitting to write.
    return {
      view: "table",
      frame: "desk",
      stand: { x: tableStand.x, z: tableStand.z },
      look: { x: tableLook.x, z: tableLook.z },
    };
  }

  if (place === "seal") {
    // Stand a step in from the chair, still clear of the table top, looking at the wax.
    return {
      view: "table",
      frame: "desk",
      stand: SEAL_STAND,
      look: { x: SCROLL_XZ.x, z: SCROLL_XZ.z },
    };
  }

  if (place === "shelf") {
    // The shelf stand is in the hall, so the walk uses the room frame.
    return {
      view: "shelf",
      frame: "room",
      stand: { x: shelfStand.x, z: shelfStand.z },
      look: { x: shelfLook.x, z: shelfLook.z },
    };
  }

  if (place === "friends") {
    // Friends is read from the interior stand, looking toward the table and the fire.
    return {
      view: "start",
      frame: "room",
      stand: { x: restPoint.x, z: restPoint.z },
      look: { x: standLook.x, z: standLook.z },
    };
  }

  // The last place is the raven. Stand near the chair, clear of it, facing the bird.
  return {
    view: "table",
    frame: "desk",
    stand: RAVEN_STAND,
    look: { x: RAVEN_XZ.x, z: RAVEN_XZ.z },
  };
}
