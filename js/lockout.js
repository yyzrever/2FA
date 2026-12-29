import { loadSessionValue, loadValue, saveSessionValue, saveValue } from "./storage.js";

const LOCK_KEY = "vaultLock";
const BEAT_KEY = "vaultLockBeat";
const SHORT_LOCK_EVERY = 5;
const MAX_FAILURES = 1000;
const SHORT_LOCK_MS = 30000;
const LONG_LOCK_MS = 24 * 60 * 60 * 1000;
const SESSION_JUMP_SLACK_MS = 120000;
const MAX_REMAINING_MS = LONG_LOCK_MS;

let monoAnchor = null;
let writeQueue = Promise.resolve();

function emptyState() {
  return {
    failures: 0,
    remainingMs: 0,
    lastWallMs: 0,
    maxWallMs: 0
  };
}

function normalize(state) {
  if (!state || typeof state !== "object") return emptyState();
  return {
    failures: Math.max(0, Number(state.failures) || 0),
    remainingMs: Math.min(MAX_REMAINING_MS, Math.max(0, Number(state.remainingMs) || 0)),
    lastWallMs: Math.max(0, Number(state.lastWallMs) || 0),
    maxWallMs: Math.max(0, Number(state.maxWallMs) || 0)
  };
}

function lockDuration(failures) {
  if (failures >= MAX_FAILURES) return LONG_LOCK_MS;
  if (failures > 0 && failures % SHORT_LOCK_EVERY === 0) return SHORT_LOCK_MS;
  return 0;
}

function enqueue(task) {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => {});
  return run;
}

async function readState() {
  return normalize(await loadValue(LOCK_KEY));
}

async function writeState(state) {
  await saveValue(LOCK_KEY, state);
  await saveSessionValue(BEAT_KEY, {
    wallMs: Date.now(),
    remainingMs: state.remainingMs
  });
  monoAnchor = {
    remainingMs: state.remainingMs,
    monoMs: performance.now()
  };
}

function monotonicRemaining() {
  if (!monoAnchor) return null;
  return Math.max(0, monoAnchor.remainingMs - (performance.now() - monoAnchor.monoMs));
}

async function syncState() {
  const state = await readState();
  const beat = await loadSessionValue(BEAT_KEY);
  const now = Date.now();
  let elapsed = 0;

  if (state.remainingMs > 0) {
    const clockWentBack = (state.lastWallMs && now < state.lastWallMs) || (beat?.wallMs && now < beat.wallMs);
    if (clockWentBack) {
      elapsed = 0;
    } else if (state.lastWallMs) {
      elapsed = now - state.lastWallMs;
      if (beat?.wallMs) {
        const sessionElapsed = now - beat.wallMs;
        if (sessionElapsed < 0) elapsed = 0;
        else if (elapsed > sessionElapsed + SESSION_JUMP_SLACK_MS) {
          elapsed = sessionElapsed;
        }
      }
    }
    state.remainingMs = Math.max(0, state.remainingMs - Math.max(0, elapsed));
  }

  const monoRemaining = monotonicRemaining();
  if (monoRemaining != null) {
    state.remainingMs = Math.max(state.remainingMs, monoRemaining);
  }

  state.lastWallMs = now;
  state.maxWallMs = now;

  await writeState(state);
  return state;
}

export async function readLockoutRemaining() {
  return enqueue(async () => (await syncState()).remainingMs);
}

export async function addLockoutFailure() {
  return enqueue(async () => {
    const state = await syncState();
    if (state.remainingMs > 0) return state.remainingMs;

    state.failures += 1;
    const duration = lockDuration(state.failures);
    if (duration) {
      state.remainingMs = duration;
      state.lastWallMs = Date.now();
      state.maxWallMs = Math.max(state.maxWallMs, state.lastWallMs);
    }
    await writeState(state);
    return state.remainingMs;
  });
}

export async function clearLockout() {
  return enqueue(async () => {
    monoAnchor = null;
    await writeState(emptyState());
  });
}

function inExtensionPage() {
  return Boolean(globalThis.chrome?.runtime?.sendMessage) && typeof document !== "undefined";
}

async function askBackground(type) {
  if (!inExtensionPage()) return null;
  try {
    const response = await chrome.runtime.sendMessage({ type });
    return response ?? null;
  } catch {
    return null;
  }
}

export async function getLockoutRemaining() {
  const remote = await askBackground("lockout:get");
  if (typeof remote?.remainingMs === "number") return remote.remainingMs;
  return readLockoutRemaining();
}

export async function recordLockoutFailure() {
  const remote = await askBackground("lockout:fail");
  if (typeof remote?.remainingMs === "number") return remote.remainingMs;
  return addLockoutFailure();
}

export async function resetLockout() {
  const remote = await askBackground("lockout:reset");
  if (remote?.ok) return;
  await clearLockout();
}

export function formatLockWait(ms, t) {
  const totalSeconds = Math.max(1, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours) return t("lockWaitHours", { hours, minutes });
  if (minutes) return t("lockWaitMinutes", { minutes, seconds });
  if (seconds === 1) return t("lockWaitSecond");
  return t("lockWaitSeconds", { seconds });
}
