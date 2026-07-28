import { loadAccounts, saveAccounts } from "./storage.js";
import { normalizeSecret } from "./otpauth.js";

let accounts = [];
const listeners = new Set();

function createId() {
  return crypto.randomUUID?.() ?? `acc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function hydrate(entry) {
  return {
    id: typeof entry?.id === "string" && entry.id ? entry.id : createId(),
    issuer: String(entry?.issuer ?? ""),
    account: String(entry?.account ?? ""),
    secret: normalizeSecret(entry?.secret)
  };
}

function notify() {
  for (const listener of listeners) listener(accounts);
}

async function commit(next) {
  accounts = next;
  await saveAccounts(accounts);
  notify();
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getAccounts() {
  return accounts;
}

export function hasSecret(secret) {
  const normalized = normalizeSecret(secret);
  return accounts.some(entry => entry.secret === normalized);
}

export async function initAccountStore() {
  const stored = await loadAccounts();
  const hydrated = stored.map(hydrate);
  const needsMigration =
    hydrated.length !== stored.length ||
    stored.some((entry, index) => entry?.id !== hydrated[index].id);

  accounts = hydrated;
  if (needsMigration) await saveAccounts(accounts);
  notify();
  return accounts;
}

export async function addAccounts(entries) {
  if (!entries.length) return;
  await commit([...accounts, ...entries.map(hydrate)]);
}

export async function removeAccount(id) {
  const next = accounts.filter(entry => entry.id !== id);
  if (next.length !== accounts.length) await commit(next);
}
