import {
  buildOtpauthUri,
  createAccount,
  extractOtpauthUris,
  normalizeSecret,
  parseOtpauthUri
} from "./otpauth.js";

export const BACKUP_FORMAT = "2fa-authenticator-backup";
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

const JSON_START = /^[[{]/;

function readEntries(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return { entries: null, error: "That file is empty." };

  if (JSON_START.test(trimmed)) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { entries: null, error: "That file is not valid JSON." };
    }

    const list = Array.isArray(parsed) ? parsed : parsed?.accounts;
    if (!Array.isArray(list)) {
      return { entries: null, error: "No account list found in that backup." };
    }
    return { entries: list, error: null };
  }

  const uris = extractOtpauthUris(trimmed);
  if (!uris.length) {
    return { entries: null, error: "No accounts or otpauth:// links found." };
  }
  return { entries: uris, error: null };
}

function toAccount(entry) {
  if (typeof entry === "string") return parseOtpauthUri(entry);
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  if (typeof entry.uri === "string") {
    return parseOtpauthUri(entry.uri) ?? createAccount(entry);
  }
  return createAccount(entry);
}

export function parseBackup(text, existingAccounts = []) {
  const { entries, error } = readEntries(text);
  if (error) return { error, added: [], duplicates: 0, skipped: 0 };

  const seenSecrets = new Set(
    existingAccounts.map(entry => normalizeSecret(entry.secret))
  );
  const added = [];
  let duplicates = 0;
  let skipped = 0;

  for (const entry of entries) {
    const account = toAccount(entry);
    if (!account) {
      skipped++;
      continue;
    }
    if (seenSecrets.has(account.secret)) {
      duplicates++;
      continue;
    }
    seenSecrets.add(account.secret);
    added.push(account);
  }

  if (!added.length && !duplicates && !skipped) {
    return { error: "No valid accounts found in that file.", added: [], duplicates: 0, skipped: 0 };
  }

  return { error: null, added, duplicates, skipped };
}

export function describeImport({ added, duplicates, skipped }) {
  const parts = [];
  if (added.length) parts.push(`${added.length} imported`);
  if (duplicates) parts.push(`${duplicates} already added`);
  if (skipped) parts.push(`${skipped} skipped`);
  return {
    message: parts.join(" · "),
    type: added.length ? "success" : "error"
  };
}

export function buildBackup(accounts, exportedAt = new Date()) {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: exportedAt.toISOString(),
      accounts: accounts.map(({ issuer, account, secret }) => ({
        issuer,
        account,
        secret,
        uri: buildOtpauthUri({ issuer, account, secret })
      }))
    },
    null,
    2
  );
}

export function backupFileName(exportedAt = new Date()) {
  const stamp = exportedAt.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return `2fa-backup-${stamp}.json`;
}
