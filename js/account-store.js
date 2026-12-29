import { loadAccounts, saveAccounts } from "./vault.js";
import { createAccount, normalizeSecret } from "./otpauth.js";
import { TOTP_DIGITS, defaultTotpOptions, readTotpOptions } from "./totp.js";

let accounts = [];
let pendingWrite = Promise.resolve();
let storeEpoch = 0;
const listeners = new Set();

function createId() {
  return crypto.randomUUID?.() ?? `acc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function accountId(entry) {
  return typeof entry?.id === "string" && entry.id ? entry.id : createId();
}

function hydrate(entry) {
  const created = createAccount(entry ?? {});
  if (created) return { id: accountId(entry), ...created };

  const fallback = defaultTotpOptions();
  const options = readTotpOptions({
    algorithm: entry?.algorithm,
    digits: fallback.digits,
    period: entry?.period
  }) ?? fallback;

  return {
    id: accountId(entry),
    issuer: String(entry?.issuer ?? ""),
    account: String(entry?.account ?? ""),
    secret: normalizeSecret(entry?.secret),
    algorithm: options.algorithm,
    digits: TOTP_DIGITS,
    period: options.period
  };
}

function storedAccountNeedsMigration(entry, hydrated) {
  return (
    entry?.id !== hydrated.id ||
    entry?.issuer !== hydrated.issuer ||
    entry?.account !== hydrated.account ||
    entry?.secret !== hydrated.secret ||
    entry?.algorithm !== hydrated.algorithm ||
    entry?.digits !== hydrated.digits ||
    entry?.period !== hydrated.period
  );
}

function notify() {
  for (const listener of listeners) listener(accounts);
}

function withStoreLock(task) {
  if (navigator.locks?.request) {
    return navigator.locks.request("2fa-account-store", task);
  }
  return task();
}

function commit(update) {
  const write = pendingWrite.then(() => withStoreLock(async () => {
    const epoch = storeEpoch;
    const stored = await loadAccounts();
    if (epoch !== storeEpoch) return;
    const current = stored.map(hydrate);
    const next = update(current);
    await saveAccounts(next);
    if (epoch !== storeEpoch) {
      accounts = [];
      notify();
      return;
    }
    accounts = next;
    notify();
  }));
  pendingWrite = write.catch(() => {});
  return write;
}

export function watchStoredAccounts(onChange) {
  const storage = globalThis.chrome?.storage;
  if (!storage?.onChanged) return () => {};

  const listener = (changes, area) => {
    if (area !== "local" || (!changes.vault && !changes.vaultBackup)) return;
    onChange?.(accounts);
  };

  storage.onChanged.addListener(listener);
  return () => storage.onChanged.removeListener(listener);
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getAccounts() {
  return accounts;
}

export function clearAccountStore() {
  storeEpoch++;
  accounts = [];
  notify();
}

export function hasSecret(secret) {
  const normalized = normalizeSecret(secret);
  return accounts.some(entry => entry.secret === normalized);
}

export async function initAccountStore() {
  return withStoreLock(async () => {
    const epoch = storeEpoch;
    const stored = await loadAccounts();
    if (epoch !== storeEpoch) return accounts;
    const hydrated = stored.map(hydrate);
    const needsMigration = stored.some((entry, index) =>
      storedAccountNeedsMigration(entry, hydrated[index])
    );

    accounts = hydrated;
    if (needsMigration) await saveAccounts(accounts);
    if (epoch !== storeEpoch) {
      accounts = [];
      notify();
      return accounts;
    }
    notify();
    return accounts;
  });
}

export async function addAccounts(entries) {
  if (!entries.length) return;
  await commit(current => {
    const seen = new Set(current.map(entry => entry.secret));
    const next = [...current];
    for (const entry of entries) {
      const account = createAccount(entry);
      if (!account || seen.has(account.secret)) continue;
      seen.add(account.secret);
      next.push({ id: accountId(entry), ...account });
    }
    return next;
  });
}

export async function removeAccount(id) {
  await commit(current => current.filter(entry => entry.id !== id));
}
