import { loadValue, saveValues, loadSessionValue, saveSessionValue, removeValue } from "./storage.js";
import { getLockoutRemaining, recordLockoutFailure, resetLockout } from "./lockout.js";

const VAULT_KEY = "vault";
const VAULT_BACKUP_KEY = "vaultBackup";
const SESSION_KEY = "vaultSession";
const LEGACY_ACCOUNTS_KEY = "accounts";
const PIN_PATTERN = /^\d{6}$/;
const PBKDF2_ITERATIONS = 600000;
const LEGACY_PBKDF2_ITERATIONS = 210000;
const MAX_PBKDF2_ITERATIONS = 1000000;
const BACKUP_KDF = "PBKDF2-SHA-256";
const VAULT_CHECK_TEXT = "ok";

let vaultKey = null;
let restoreChain = Promise.resolve();

function withVaultStoreLock(task) {
  if (navigator.locks?.request) {
    return navigator.locks.request("2fa-account-store", task);
  }
  return task();
}

function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

function encodeText(value) {
  return new TextEncoder().encode(value);
}

function decodeText(bytes) {
  return new TextDecoder().decode(bytes);
}

export function isValidPin(pin) {
  return PIN_PATTERN.test(String(pin ?? ""));
}

function vaultIterations(vault) {
  const iterations = Number(vault?.iterations);
  if (!Number.isFinite(iterations) || iterations <= 0) return LEGACY_PBKDF2_ITERATIONS;
  return Math.min(Math.floor(iterations), MAX_PBKDF2_ITERATIONS);
}

function backupIterations(backup) {
  const iterations = Number(backup?.iterations);
  if (!Number.isFinite(iterations) || iterations <= 0) return PBKDF2_ITERATIONS;
  return Math.min(Math.floor(iterations), MAX_PBKDF2_ITERATIONS);
}

function isReadyVault(vault) {
  return Boolean(
    vault &&
    typeof vault === "object" &&
    vault.salt &&
    vault.iv &&
    vault.data
  );
}

function isWrongPasscodeError(error) {
  return error?.name === "OperationError";
}

async function deriveKey(pin, salt, iterations) {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encodeText(pin),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256"
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
}

async function exportKey(key) {
  return bytesToBase64(new Uint8Array(await crypto.subtle.exportKey("raw", key)));
}

async function importKey(raw) {
  return crypto.subtle.importKey(
    "raw",
    base64ToBytes(raw),
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
}

async function encryptBytes(bytes, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    bytes
  );

  return {
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(cipher))
  };
}

async function decryptBytes(iv, data, key) {
  return crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(iv) },
    key,
    base64ToBytes(data)
  );
}

async function encryptAccounts(accounts, key) {
  return encryptBytes(encodeText(JSON.stringify(accounts)), key);
}

async function encryptVaultCheck(key) {
  return encryptBytes(encodeText(VAULT_CHECK_TEXT), key);
}

async function vaultCheckOpens(vault, key) {
  if (!vault?.checkIv || !vault?.checkData) return false;
  try {
    return decodeText(await decryptBytes(vault.checkIv, vault.checkData, key)) === VAULT_CHECK_TEXT;
  } catch {
    return false;
  }
}

async function decryptVaultAccounts(vault, pin) {
  const key = await deriveKey(pin, base64ToBytes(vault.salt), vaultIterations(vault));
  try {
    return { key, accounts: await decryptAccounts(vault, key) };
  } catch (error) {
    if (await vaultCheckOpens(vault, key)) {
      await resetLockout();
      throw new Error("vaultDamaged");
    }
    throw error;
  }
}

async function decryptAccounts(vault, key) {
  const plain = await decryptBytes(vault.iv, vault.data, key);
  const parsed = JSON.parse(decodeText(plain));
  if (!Array.isArray(parsed)) throw new Error("vaultDamaged");
  return parsed;
}

async function vaultKeyMatches(key, vault) {
  try {
    await decryptAccounts(vault, key);
    return true;
  } catch {
    return false;
  }
}

async function readStoredVault() {
  return loadValue(VAULT_KEY);
}

async function readStoredBackup() {
  return loadValue(VAULT_BACKUP_KEY);
}

async function readVault() {
  const vault = await readStoredVault();
  if (isReadyVault(vault)) return vault;
  const backup = await readStoredBackup();
  return isReadyVault(backup) ? backup : null;
}

async function readyVaultCopies() {
  const copies = [];
  const vault = await readStoredVault();
  const backup = await readStoredBackup();
  if (isReadyVault(vault)) copies.push(vault);
  if (isReadyVault(backup)) copies.push(backup);
  return copies;
}

async function persistVaultCopies(vault) {
  await saveValues({
    [VAULT_BACKUP_KEY]: vault,
    [VAULT_KEY]: vault
  });
}

async function healVaultCopies(key) {
  const vault = await readStoredVault();
  const backup = await readStoredBackup();
  const vaultOk = isReadyVault(vault) && await vaultKeyMatches(key, vault);
  const backupOk = isReadyVault(backup) && await vaultKeyMatches(key, backup);
  return vaultOk || backupOk;
}

async function adoptSessionKey(sessionKey) {
  if (!sessionKey) return false;

  try {
    const key = await importKey(sessionKey);
    if (!(await healVaultCopies(key))) return false;
    vaultKey = key;
    await purgeLegacyAccounts();
    return true;
  } catch {
    return false;
  }
}

async function writeVault(pin, accounts) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(pin, salt, PBKDF2_ITERATIONS);
  const encrypted = await encryptAccounts(accounts, key);
  const check = await encryptVaultCheck(key);
  await saveSessionValue(SESSION_KEY, { key: await exportKey(key) });
  await persistVaultCopies({
    version: 2,
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: encrypted.iv,
    data: encrypted.data,
    checkIv: check.iv,
    checkData: check.data
  });
  vaultKey = key;
  await resetLockout();
}

async function rememberSession(key) {
  vaultKey = key;
  await saveSessionValue(SESSION_KEY, { key: await exportKey(key) });
}

async function purgeLegacyAccounts() {
  await removeValue(LEGACY_ACCOUNTS_KEY);
}

async function upgradeVaultIfNeeded(pin, accounts, vault) {
  if (vaultIterations(vault) >= PBKDF2_ITERATIONS && vault.checkIv && vault.checkData) return;
  await writeVault(pin, accounts);
}

async function unlockWithPin(pin) {
  const copies = await readyVaultCopies();
  if (!copies.length) {
    throw new Error((await getVaultState()) === "damaged" ? "vaultDamaged" : "pinWrong");
  }

  let key;
  let accounts;
  let openedVault = null;
  let sawDamaged = false;
  let lastError = null;

  for (const vault of copies) {
    try {
      ({ key, accounts } = await decryptVaultAccounts(vault, pin));
      openedVault = vault;
      break;
    } catch (error) {
      lastError = error;
      if (error?.message === "vaultDamaged") sawDamaged = true;
    }
  }

  if (!openedVault) {
    if (sawDamaged) throw new Error("vaultDamaged");
    if (lastError?.message === "vaultDamaged" || isWrongPasscodeError(lastError)) throw lastError;
    throw new Error("vaultDamaged");
  }

  await persistVaultCopies(openedVault);
  await rememberSession(key);
  await resetLockout();
  await purgeLegacyAccounts();
  await upgradeVaultIfNeeded(pin, accounts, openedVault);
  return accounts;
}

export async function getVaultState() {
  const vault = await readStoredVault();
  const backup = await readStoredBackup();
  if (vault == null && backup == null) return "missing";
  return isReadyVault(vault) || isReadyVault(backup) ? "ready" : "damaged";
}

export async function loadLegacyAccounts() {
  if ((await getVaultState()) !== "missing") return [];
  const stored = await loadValue(LEGACY_ACCOUNTS_KEY);
  return Array.isArray(stored) ? stored : [];
}

export async function purgeOrphanLegacyAccounts() {
  if ((await getVaultState()) !== "missing") await purgeLegacyAccounts();
}

async function restoreSessionNow() {
  const state = await getVaultState();
  if (state !== "ready") {
    vaultKey = null;
    return false;
  }

  if (vaultKey && await healVaultCopies(vaultKey)) {
    await purgeLegacyAccounts();
    return true;
  }

  vaultKey = null;
  const sessionKey = (await loadSessionValue(SESSION_KEY))?.key;
  if (await adoptSessionKey(sessionKey)) return true;

  const latestKey = (await loadSessionValue(SESSION_KEY))?.key;
  if (latestKey && latestKey !== sessionKey && await adoptSessionKey(latestKey)) {
    return true;
  }

  vaultKey = null;
  return false;
}

export function restoreSession() {
  const run = restoreChain.then(restoreSessionNow, restoreSessionNow);
  restoreChain = run.then(() => {}, () => {});
  return run;
}

export { getLockoutRemaining };

export async function createVault(pin, accounts = []) {
  if (!isValidPin(pin)) throw new Error("pinInvalid");

  const create = async () => {
    if ((await getVaultState()) !== "missing") throw new Error("vaultExists");
    await writeVault(pin, accounts);
    await purgeLegacyAccounts();
  };

  if (navigator.locks?.request) {
    return navigator.locks.request("2fa-create-vault", create);
  }
  return create();
}

export async function unlockVault(pin) {
  if (!isValidPin(pin)) throw new Error("pinInvalid");

  const remaining = await getLockoutRemaining();
  if (remaining) throw new Error("pinLocked");

  try {
    return await unlockWithPin(pin);
  } catch (error) {
    if (error?.message === "pinLocked" || error?.message === "pinWrong" || error?.message === "vaultDamaged") {
      throw error;
    }
    if (isWrongPasscodeError(error)) {
      const lockedFor = await recordLockoutFailure();
      throw new Error(lockedFor ? "pinLocked" : "pinWrong");
    }
    throw error;
  }
}

export async function verifyPasscode(pin) {
  if (!isValidPin(pin)) throw new Error("pinInvalid");

  const remaining = await getLockoutRemaining();
  if (remaining) throw new Error("pinLocked");

  try {
    const copies = await readyVaultCopies();
    if (!copies.length) {
      throw new Error((await getVaultState()) === "damaged" ? "vaultDamaged" : "pinWrong");
    }
    let opened = false;
    let sawDamaged = false;
    let lastError = null;
    for (const vault of copies) {
      try {
        await decryptVaultAccounts(vault, pin);
        opened = true;
        break;
      } catch (error) {
        lastError = error;
        if (error?.message === "vaultDamaged") sawDamaged = true;
      }
    }
    if (!opened) {
      if (sawDamaged) throw new Error("vaultDamaged");
      if (lastError?.message === "vaultDamaged" || isWrongPasscodeError(lastError)) throw lastError;
      throw new Error("vaultDamaged");
    }
    await resetLockout();
    return true;
  } catch (error) {
    if (error?.message === "pinLocked" || error?.message === "pinWrong" || error?.message === "vaultDamaged") {
      throw error;
    }
    if (isWrongPasscodeError(error)) {
      const lockedFor = await recordLockoutFailure();
      throw new Error(lockedFor ? "pinLocked" : "pinWrong");
    }
    throw error;
  }
}

export async function changePasscode(currentPin, newPin) {
  if (!isValidPin(currentPin) || !isValidPin(newPin)) throw new Error("pinInvalid");
  if (currentPin === newPin) throw new Error("pinSame");
  if (!vaultKey) throw new Error("vaultLocked");

  return withVaultStoreLock(async () => {
    if (!vaultKey) throw new Error("vaultLocked");
    const accounts = await unlockVault(currentPin);
    await writeVault(newPin, accounts);
    return accounts;
  });
}

export async function loadAccounts() {
  if (!(await restoreSession())) return [];
  const vault = await readVault();
  if (!vault || !vaultKey) return [];
  return decryptAccounts(vault, vaultKey);
}

export async function saveAccounts(accounts) {
  if (!(await restoreSession())) throw new Error("vaultLocked");
  const vault = await readVault();
  if (!vault || !vaultKey) throw new Error("vaultLocked");
  const encrypted = await encryptAccounts(accounts, vaultKey);
  const nextVault = {
    ...vault,
    iv: encrypted.iv,
    data: encrypted.data
  };
  if (!nextVault.checkIv || !nextVault.checkData) {
    const check = await encryptVaultCheck(vaultKey);
    nextVault.checkIv = check.iv;
    nextVault.checkData = check.data;
  }
  await persistVaultCopies(nextVault);
}

export async function lockVault() {
  vaultKey = null;
  await saveSessionValue(SESSION_KEY, null);
}

export function watchVaultLock(onLocked) {
  const storage = globalThis.chrome?.storage;
  if (!storage?.onChanged) return () => {};

  const listener = (changes, area) => {
    if (area === "session" && changes.vaultSession) {
      if (!changes.vaultSession.newValue?.key) vaultKey = null;
      onLocked();
      return;
    }
    if (area === "local" && (changes.vault || changes.vaultBackup)) {
      onLocked();
    }
  };

  storage.onChanged.addListener(listener);
  return () => storage.onChanged.removeListener(listener);
}

export async function wipeVault() {
  vaultKey = null;
  await removeValue(VAULT_KEY);
  await removeValue(VAULT_BACKUP_KEY);
  await purgeLegacyAccounts();
  await saveSessionValue(SESSION_KEY, null);
  await resetLockout();
}

export async function encryptBackupText(pin, plaintext) {
  if (!isValidPin(pin)) throw new Error("pinInvalid");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(pin, salt, PBKDF2_ITERATIONS);
  const encrypted = await encryptBytes(encodeText(plaintext), key);
  return {
    encrypted: true,
    kdf: BACKUP_KDF,
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: encrypted.iv,
    data: encrypted.data
  };
}

export async function decryptBackupText(pin, backup) {
  if (!isValidPin(pin)) throw new Error("pinInvalid");
  if (!backup?.salt || !backup?.iv || !backup?.data) throw new Error("invalidJson");

  try {
    const key = await deriveKey(pin, base64ToBytes(backup.salt), backupIterations(backup));
    const plain = await decryptBytes(backup.iv, backup.data, key);
    return decodeText(plain);
  } catch (error) {
    if (error?.message === "invalidJson" || error?.message === "pinInvalid") throw error;
    if (isWrongPasscodeError(error)) throw new Error("backupWrongPasscode");
    throw new Error("invalidJson");
  }
}
