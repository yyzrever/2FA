import {
  buildOtpauthUri,
  createAccount,
  extractWrappedOtpauth,
  hasUnsupportedDigits,
  normalizeSecret,
  parseOtpauthUri
} from "./otpauth.js";
import { parseMigrationText } from "./otpauth-migration.js";
import { algorithmLabel } from "./totp.js";
import { decryptBackupText, encryptBackupText } from "./vault.js";

const BACKUP_FORMAT = "2fa-authenticator-backup";
const BACKUP_VERSION = 2;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

const JSON_START = /^[[{]/;

function stripBom(text) {
  return String(text ?? "").replace(/^\uFEFF/, "");
}

function readUriEntries(text) {
  const wrapped = extractWrappedOtpauth(text);
  const migrated = parseMigrationText(text);
  if (!wrapped.uris.length && !wrapped.skippedAmbiguous && !migrated.accounts.length && !migrated.skippedHotp) {
    return null;
  }
  return {
    entries: [...wrapped.uris, ...migrated.accounts],
    skippedHotp: migrated.skippedHotp,
    skippedAmbiguous: wrapped.skippedAmbiguous
  };
}

function readEntries(text) {
  const trimmed = stripBom(text).trim();
  if (!trimmed) return { entries: null, error: "emptyFile", skippedHotp: 0, skippedAmbiguous: 0 };

  if (JSON_START.test(trimmed)) {
    let parsed = null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
    }

    if (parsed) {
      const list = Array.isArray(parsed) ? parsed : parsed?.accounts;
      if (Array.isArray(list)) return { entries: list, error: null, skippedHotp: 0, skippedAmbiguous: 0 };
      const recovered = readUriEntries(trimmed);
      if (recovered) {
        return {
          entries: recovered.entries,
          error: null,
          skippedHotp: recovered.skippedHotp,
          skippedAmbiguous: recovered.skippedAmbiguous
        };
      }
      return { entries: null, error: "noAccountList", skippedHotp: 0, skippedAmbiguous: 0 };
    }

    const recovered = readUriEntries(trimmed);
    if (recovered) {
      return {
        entries: recovered.entries,
        error: null,
        skippedHotp: recovered.skippedHotp,
        skippedAmbiguous: recovered.skippedAmbiguous
      };
    }
    return { entries: null, error: "invalidJson", skippedHotp: 0, skippedAmbiguous: 0 };
  }

  const recovered = readUriEntries(trimmed);
  if (!recovered) return { entries: null, error: "noOtpauth", skippedHotp: 0, skippedAmbiguous: 0 };
  return {
    entries: recovered.entries,
    error: null,
    skippedHotp: recovered.skippedHotp,
    skippedAmbiguous: recovered.skippedAmbiguous
  };
}

function toAccount(entry) {
  try {
    if (typeof entry === "string") return parseOtpauthUri(entry);
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    if (typeof entry.uri === "string") {
      const parsed = parseOtpauthUri(entry.uri);
      if (!parsed) return createAccount(entry);
      if (!entry.issuer && !entry.account) return parsed;
      return createAccount({ ...parsed, issuer: entry.issuer, account: entry.account });
    }
    return createAccount(entry);
  } catch {
    return null;
  }
}

export function inspectBackup(text) {
  const trimmed = stripBom(text).trim();
  if (!trimmed) return { kind: "plain", text };

  if (JSON_START.test(trimmed)) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && parsed.encrypted && parsed.data && parsed.salt && parsed.iv) {
        return { kind: "encrypted", backup: parsed };
      }
    } catch {
    }
  }

  return { kind: "plain", text };
}

export function parseBackup(text, existingAccounts = []) {
  const { entries, error, skippedHotp: recoveredHotp, skippedAmbiguous: recoveredAmbiguous } = readEntries(text);
  if (error) {
    return { error, added: [], duplicates: 0, skipped: 0, skippedDigits: 0, skippedHotp: 0, skippedAmbiguous: 0 };
  }

  const seenSecrets = new Set(
    existingAccounts.map(entry => normalizeSecret(entry.secret))
  );
  const added = [];
  let duplicates = 0;
  let skipped = 0;
  let skippedDigits = 0;
  let skippedHotp = recoveredHotp;
  let skippedAmbiguous = recoveredAmbiguous;

  for (const entry of entries) {
    if (hasUnsupportedDigits(entry)) {
      skippedDigits++;
      continue;
    }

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

  if (!added.length && !duplicates && !skipped && !skippedDigits && !skippedHotp && !skippedAmbiguous) {
    return { error: "noValidAccounts", added: [], duplicates: 0, skipped: 0, skippedDigits: 0, skippedHotp: 0, skippedAmbiguous: 0 };
  }

  return { error: null, added, duplicates, skipped, skippedDigits, skippedHotp, skippedAmbiguous };
}

export function formatImportMessage({ added, duplicates, skipped, skippedDigits, skippedHotp = 0, skippedAmbiguous = 0 }, t) {
  const addedCount = Array.isArray(added) ? added.length : added;
  const lines = [t("importCompleted"), t("importedSuccess", { count: addedCount })];
  if (skippedDigits) lines.push(t("skippedDigits", { count: skippedDigits }));
  if (skippedHotp) lines.push(t("skippedHotp", { count: skippedHotp }));
  if (skippedAmbiguous) lines.push(t("skippedAmbiguous", { count: skippedAmbiguous }));
  const otherSkipped = skipped + duplicates;
  if (otherSkipped) lines.push(t("skippedOther", { count: otherSkipped }));
  return {
    text: lines.join("\n"),
    type: addedCount ? "success" : "error"
  };
}

export function buildBackup(accounts, exportedAt = new Date()) {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: exportedAt.toISOString(),
      accounts: accounts.map(entry => ({
        issuer: entry.issuer,
        account: entry.account,
        secret: entry.secret,
        algorithm: algorithmLabel(entry.algorithm),
        digits: entry.digits,
        period: entry.period,
        uri: buildOtpauthUri(entry)
      }))
    },
    null,
    2
  );
}

export async function buildEncryptedBackup(accounts, pin, exportedAt = new Date()) {
  const envelope = await encryptBackupText(pin, buildBackup(accounts, exportedAt));
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: exportedAt.toISOString(),
      ...envelope
    },
    null,
    2
  );
}

export async function decryptBackupFile(text, pin) {
  const inspected = inspectBackup(text);
  if (inspected.kind !== "encrypted") return text;
  return decryptBackupText(pin, inspected.backup);
}

export function backupFileName(exportedAt = new Date()) {
  const stamp = exportedAt.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return `2fa-backup-${stamp}.json`;
}
