// Room sound. Fireplace, river, wind, frogs, crickets, owl, rustles, and the
// drink are CC0 field recordings (see web/audio/CREDITS.md). Nothing plays
// until the first gesture, because browsers block audio until then. The hearth
// and the night outside are panners, so they sit in the room rather than in
// the middle of the listener's head.

import fireUrl from "../audio/fire.ogg";
import frogsUrl from "../audio/frogs.ogg";
import cricketsUrl from "../audio/crickets.ogg";
import windUrl from "../audio/wind.ogg";
import gulpUrl from "../audio/gulp.ogg";
import quillUrl from "../audio/quill.ogg";
import coinUrl from "../audio/coin.ogg";
import wingUrl from "../audio/wing.ogg";
import stepUrl from "../audio/step.ogg";
import stampUrl from "../audio/stamp.ogg";
import clinkUrl from "../audio/clink.ogg";
import owlAUrl from "../audio/owl-a.ogg";
import owlBUrl from "../audio/owl-b.ogg";
import owlCUrl from "../audio/owl-c.ogg";
import riverUrl from "../audio/river.ogg";
import leavesUrl from "../audio/rustle-leaves.ogg";
import twigUrl from "../audio/rustle-twig.ogg";
import brushUrl from "../audio/rustle-brush.ogg";
import { ROOM, WINDOW_Z } from "./hall-frame";
import { bedGains, oneShotGap, stanceMix, type StanceMix } from "./ambience-mix";

/**
 * The listener in the room: where they stand, which way they face, and how far
 * they are outdoors, at the front door, or on the porch.
 */
export type Ear = {
  x: number;
  y: number;
  z: number;
  fx: number;
  fy: number;
  fz: number;
  outdoors: number;
  front?: number;
  porch?: number;
};

const HEARTH = { x: 0.05, y: 0.55, z: ROOM.back + 0.75 };
const NIGHT = { x: ROOM.east + 2.6, y: 1.7, z: WINDOW_Z };

let ctx: AudioContext | null = null;
let nightPanner: PannerNode | null = null;
let muted = false;
let outdoors = 0;
let mix: StanceMix = stanceMix(0);
let started = false;
let fireGain: GainNode | null = null;
let riverGain: GainNode | null = null;
let frogGain: GainNode | null = null;
let windGain: GainNode | null = null;
let cricketGain: GainNode | null = null;
let owlBuffers: AudioBuffer[] = [];
let gulpBuffer: AudioBuffer | null = null;
const foley: Record<string, AudioBuffer> = {};
let rustleBuffers: AudioBuffer[] = [];
let owlTimer = 0;
let rustleTimer = 0;
let appliedKey = "";

/**
 * Whether the room is muted.
 *
 * Takes no parameters. Returns true when mute is on. Mute is absolute: the
 * beds and the one-shots all stay quiet. Does not change mute.
 */
export function soundMuted(): boolean {
  return muted;
}

/**
 * Set mute and push the new levels into the beds immediately.
 *
 * `next` is the new mute flag. Returns nothing. Writes `muted` and retunes
 * every bed gain so a mute takes effect on the current frame.
 */
export function setSoundMuted(next: boolean): void {
  muted = next;
  applyGains();
}

/**
 * Write the current stance and mute into each bed's gain node.
 *
 * Takes no parameters. Returns nothing. Reads the stored outdoors, mute, and
 * mix, then ramps each bed toward the matching gain. Does nothing useful
 * until the beds exist.
 */
function applyGains(): void {
  const gains = bedGains(outdoors, muted, mix);
  setGain(fireGain, gains.fire);
  setGain(riverGain, gains.river);
  setGain(frogGain, gains.frogs);
  setGain(windGain, gains.wind);
  setGain(cricketGain, gains.crickets);
}

/**
 * Ramp one bed toward a new loudness.
 *
 * `node` is the bed's gain, or null before the beds start. `value` is the
 * target loudness. Returns nothing. A muted bed falls on a shorter ramp, and
 * the value settles just above zero so the parameter does not click. Cancels
 * any ramp already scheduled on that node.
 */
function setGain(node: GainNode | null, value: number): void {
  if (!node || !ctx) {
    return;
  }

  const now = ctx.currentTime;
  node.gain.cancelScheduledValues(now);
  // 0.0001 is the quiet floor. A true zero on an AudioParam can click when
  // the next non-zero sample arrives.
  node.gain.setTargetAtTime(Math.max(0.0001, value), now, 0.15);
  if (value === 0) {
    node.gain.setTargetAtTime(0.0001, now, 0.05);
  }
}

/**
 * Put a sound at a point in the room with an HRTF panner, so the hearth and the
 * night sit in the space around the listener.
 *
 * `at` is the world point of the source. `ref` is the distance at which the
 * sound is still full. Returns the panner. Throws when there is no audio
 * context. Does not connect the panner to the destination.
 */
function pannerAt(at: { x: number; y: number; z: number }, ref: number): PannerNode {
  if (!ctx) {
    throw new Error("no audio");
  }

  const node = ctx.createPanner();
  node.panningModel = "HRTF";
  node.distanceModel = "inverse";
  node.refDistance = ref;
  node.maxDistance = 20;
  node.rolloffFactor = 1.2;
  node.positionX.value = at.x;
  node.positionY.value = at.y;
  node.positionZ.value = at.z;
  return node;
}

/**
 * Fetch a recording and decode it on the current audio context.
 *
 * `url` is the bundled recording. Returns the decoded buffer. Throws when
 * there is no audio context, or when the fetch or decode fails. The bytes
 * are copied first, because decoding consumes the buffer it is given.
 */
async function buffer(url: string): Promise<AudioBuffer> {
  if (!ctx) {
    throw new Error("no audio");
  }

  const response = await fetch(url);
  const bytes = await response.arrayBuffer();
  return ctx.decodeAudioData(bytes.slice(0));
}

/**
 * Play a clip in a loop through a gain node. That node is what later gets louder
 * or quieter as the listener moves.
 *
 * `audio` is the decoded loop. `gain` is the bed's gain node. Returns nothing.
 * Starts the source at once. Does nothing when there is no audio context.
 */
function loopBed(audio: AudioBuffer, gain: GainNode): void {
  if (!ctx) {
    return;
  }

  const source = ctx.createBufferSource();
  source.buffer = audio;
  source.loop = true;
  source.connect(gain);
  source.start();
}

/**
 * Play a one-shot when sound is on.
 *
 * `audio` is the clip. `level` is the base loudness before the random nudge.
 * Returns nothing. Pitch, loudness, and stereo position are nudged a little
 * so two calls do not come out identical. Stays quiet when muted or when the
 * level is near zero. Starts a source on the destination.
 */
function playOne(audio: AudioBuffer, level: number): void {
  if (!ctx || muted || level <= 0.001) {
    return;
  }

  const source = ctx.createBufferSource();
  source.buffer = audio;
  source.playbackRate.value = 0.92 + Math.random() * 0.16;
  const gain = ctx.createGain();
  gain.gain.value = level * (0.65 + Math.random() * 0.7);
  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.random() * 1.4 - 0.7;
  source.connect(gain);
  gain.connect(pan);
  pan.connect(ctx.destination);
  source.start();
}

/**
 * Schedule the next owl, then schedule another after it.
 *
 * Takes no parameters. Returns nothing. Clears any owl timer already waiting,
 * then arms a new one. The call is louder outdoors and only a faint one
 * inside, and the gap stays irregular. Writes `owlTimer`.
 */
function armOwl(): void {
  window.clearTimeout(owlTimer);
  owlTimer = window.setTimeout(() => {
    const clip = owlBuffers[Math.floor(Math.random() * owlBuffers.length)];
    if (clip) {
      // Inside, the owl is a quarter as loud, so a call still reads as
      // coming from outside rather than sitting in the room.
      playOne(clip, (0.04 + outdoors * 0.12) * (outdoors > 0.2 ? 1 : 0.25));
    }

    armOwl();
  }, oneShotGap("owl", Math.random()));
}

/**
 * Schedule the next rustle of leaves or twigs.
 *
 * Takes no parameters. Returns nothing. Clears any rustle timer already
 * waiting, then arms a new one. It only plays once the listener is far
 * enough outside to be among them. Writes `rustleTimer`.
 */
function armRustle(): void {
  window.clearTimeout(rustleTimer);
  rustleTimer = window.setTimeout(() => {
    const clip = rustleBuffers[Math.floor(Math.random() * rustleBuffers.length)];
    if (clip && outdoors > 0.12) {
      playOne(clip, 0.03 + outdoors * 0.08);
    }

    armRustle();
  }, oneShotGap("critter", Math.random()));
}

/**
 * Load the beds and the foley and start the loops.
 *
 * `context` is the running audio context from the first gesture. Returns when
 * every clip is decoded and the loops are playing. This runs once, and only
 * after the audio context is already running, because browsers block sound
 * until the first gesture. Stores the context, the buffers, the gain nodes,
 * and the night panner, then starts the owl and rustle timers.
 */
export async function startAmbience(context: AudioContext): Promise<void> {
  if (started || context.state !== "running") {
    return;
  }

  started = true;
  ctx = context;
  const [fire, river, frogs, wind, crickets, owlA, owlB, owlC, leaves, twig, brush, gulp, quill, coin, wing, step, stamp, clink] = await Promise.all([
    buffer(fireUrl),
    buffer(riverUrl),
    buffer(frogsUrl),
    buffer(windUrl),
    buffer(cricketsUrl),
    buffer(owlAUrl),
    buffer(owlBUrl),
    buffer(owlCUrl),
    buffer(leavesUrl),
    buffer(twigUrl),
    buffer(brushUrl),
    buffer(gulpUrl),
    buffer(quillUrl),
    buffer(coinUrl),
    buffer(wingUrl),
    buffer(stepUrl),
    buffer(stampUrl),
    buffer(clinkUrl),
  ]);
  gulpBuffer = gulp;
  foley.quill = quill;
  foley.coin = coin;
  foley.wing = wing;
  foley.step = step;
  foley.stamp = stamp;
  foley.clink = clink;
  owlBuffers = [owlA, owlB, owlC];
  rustleBuffers = [leaves, twig, brush];

  // The hearth panner sits just in front of the firebox, so the crackle
  // comes from the north wall rather than from the listener's head.
  const hearth = pannerAt(HEARTH, 1.4);
  fireGain = context.createGain();
  fireGain.connect(hearth);
  hearth.connect(context.destination);
  loopBed(fire, fireGain);

  // The night beds share one panner on the lake side of the glass doors.
  const night = pannerAt(NIGHT, 2.2);
  nightPanner = night;
  const nightBus = context.createGain();
  nightBus.gain.value = 1;
  nightBus.connect(night);
  night.connect(context.destination);

  riverGain = context.createGain();
  riverGain.connect(nightBus);
  loopBed(river, riverGain);

  frogGain = context.createGain();
  frogGain.connect(nightBus);
  loopBed(frogs, frogGain);

  windGain = context.createGain();
  windGain.connect(nightBus);
  loopBed(wind, windGain);

  cricketGain = context.createGain();
  cricketGain.connect(nightBus);
  loopBed(crickets, cricketGain);

  applyGains();
  armOwl();
  armRustle();
}

/**
 * Play a short handling sound: quill, coin, wing, step, stamp, rustle, or clink.
 *
 * `kind` names the clip. Returns false when that clip is missing or the room
 * is muted, so the animation can go on without it. Returns true after the
 * source has started. Does not change mute or the beds.
 */
export function playFoley(kind: "quill" | "coin" | "wing" | "step" | "stamp" | "rustle" | "clink"): boolean {
  const audio = kind === "rustle" ? rustleBuffers[0] : kind === "clink" ? foley.clink : foley[kind];
  if (!ctx || !audio || muted) {
    return false;
  }

  const source = ctx.createBufferSource();
  source.buffer = audio;
  const gain = ctx.createGain();
  // Quill and rustle stay quieter than a stamp, so writing does not cover
  // the hearth.
  gain.gain.value = kind === "quill" || kind === "rustle" ? 0.35 : kind === "step" || kind === "clink" || kind === "coin" ? 0.4 : 0.55;
  source.connect(gain);
  gain.connect(ctx.destination);
  source.start();
  return true;
}

/**
 * Play the gulp that goes with the mug.
 *
 * Takes no parameters. Returns false when the clip is not loaded or the room
 * is muted. Returns true after the source has started. Does not change mute.
 */
export function playSip(): boolean {
  if (!ctx || !gulpBuffer || muted) {
    return false;
  }

  const source = ctx.createBufferSource();
  source.buffer = gulpBuffer;
  const gain = ctx.createGain();
  gain.gain.value = 0.7;
  source.connect(gain);
  gain.connect(ctx.destination);
  source.start();
  return true;
}

/**
 * Move the listener to this spot and retune the beds when the stance has
 * changed.
 *
 * `ear` is the listener's place, facing, and stance. Returns nothing. Stores
 * the outdoor amount and the stance mix. Bed gains change only when the mix
 * rounded to two decimals has changed, so a small walk does not retune every
 * frame. The night bed comes along to the front door so the lake stays
 * audible there. Writes the audio listener and the night panner when they
 * exist.
 */
export function placeEar(ear: Ear): void {
  outdoors = ear.outdoors;
  mix = stanceMix(ear.outdoors, ear.front ?? 0, ear.porch ?? 0);
  const key = `${mix.outdoors.toFixed(2)}:${mix.front.toFixed(2)}:${mix.porch.toFixed(2)}`;
  if (key !== appliedKey) {
    appliedKey = key;
    applyGains();
  }

  if (!ctx || !nightPanner) {
    return;
  }

  // At the front door the lake is off to the east. Park the night bed there, close
  // enough to match the porch, instead of leaving it quiet on the far shore.
  const atDoor = ear.z > ROOM.front - 0.2 && ear.x < ROOM.east + 0.4;
  const at = atDoor ? { x: ear.x + 2.2, y: ear.y, z: ear.z } : NIGHT;
  nightPanner.positionX.value = at.x;
  nightPanner.positionY.value = at.y;
  nightPanner.positionZ.value = at.z;

  const listener = ctx.listener;
  listener.positionX.value = ear.x;
  listener.positionY.value = ear.y;
  listener.positionZ.value = ear.z;
  const len = Math.hypot(ear.fx, ear.fy, ear.fz) || 1;
  listener.forwardX.value = ear.fx / len;
  listener.forwardY.value = ear.fy / len;
  listener.forwardZ.value = ear.fz / len;
  listener.upX.value = 0;
  listener.upY.value = 1;
  listener.upZ.value = 0;
}
