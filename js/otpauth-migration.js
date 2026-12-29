import { encodeBase32 } from "./base32.js";

const MIGRATION_SCHEME = "otpauth-migration://";
const ALGORITHM_BY_VALUE = {
  0: "SHA-1",
  1: "SHA-1",
  2: "SHA-256",
  3: "SHA-512"
};
const DIGITS_BY_VALUE = {
  0: 6,
  1: 6,
  2: 8
};

function decodeBase64(value) {
  const normalized = String(value ?? "").replace(/[ -]/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function readVarint(bytes, offset) {
  let result = 0;
  let shift = 0;

  while (offset < bytes.length) {
    const byte = bytes[offset++];
    if (shift < 32) result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return [result >>> 0, offset];
    shift += 7;
    if (shift > 63) throw new Error("invalidMigration");
  }

  throw new Error("invalidMigration");
}

function skipField(bytes, offset, wireType) {
  if (wireType === 0) return readVarint(bytes, offset)[1];
  if (wireType === 1) return offset + 8;
  if (wireType === 5) return offset + 4;
  if (wireType === 2) {
    const [length, next] = readVarint(bytes, offset);
    return next + length;
  }
  throw new Error("invalidMigration");
}

function readLengthDelimited(bytes, offset) {
  const [length, start] = readVarint(bytes, offset);
  const end = start + length;
  if (end > bytes.length) throw new Error("invalidMigration");
  return [bytes.subarray(start, end), end];
}

function readString(bytes) {
  return new TextDecoder().decode(bytes);
}

function parseOtpParameters(bytes) {
  const entry = {
    secret: new Uint8Array(),
    name: "",
    issuer: "",
    algorithm: 0,
    digits: 0,
    type: 0
  };
  let offset = 0;

  while (offset < bytes.length) {
    const [key, next] = readVarint(bytes, offset);
    const field = key >>> 3;
    const wireType = key & 7;
    offset = next;

    if (field === 1 && wireType === 2) {
      [entry.secret, offset] = readLengthDelimited(bytes, offset);
    } else if (field === 2 && wireType === 2) {
      const [value, end] = readLengthDelimited(bytes, offset);
      entry.name = readString(value);
      offset = end;
    } else if (field === 3 && wireType === 2) {
      const [value, end] = readLengthDelimited(bytes, offset);
      entry.issuer = readString(value);
      offset = end;
    } else if (field === 4 && wireType === 0) {
      [entry.algorithm, offset] = readVarint(bytes, offset);
    } else if (field === 5 && wireType === 0) {
      [entry.digits, offset] = readVarint(bytes, offset);
    } else if (field === 6 && wireType === 0) {
      [entry.type, offset] = readVarint(bytes, offset);
    } else {
      offset = skipField(bytes, offset, wireType);
    }
  }

  return entry;
}

function splitName(name, issuer) {
  const label = String(name ?? "").trim();
  const service = String(issuer ?? "").trim();
  const prefix = `${service}:`;

  if (service && label.toLowerCase().startsWith(prefix.toLowerCase())) {
    return { issuer: service, account: label.slice(prefix.length).trim() };
  }

  const separator = label.indexOf(":");
  if (!service && separator >= 0) {
    return {
      issuer: label.slice(0, separator).trim(),
      account: label.slice(separator + 1).trim()
    };
  }

  return { issuer: service, account: label };
}

function toAccount(parameters) {
  const algorithm = ALGORITHM_BY_VALUE[parameters.algorithm];
  const digits = DIGITS_BY_VALUE[parameters.digits] ?? parameters.digits;
  if (!algorithm || !parameters.secret.length) return null;

  const names = splitName(parameters.name, parameters.issuer);
  return {
    issuer: names.issuer,
    account: names.account,
    secret: encodeBase32(parameters.secret),
    algorithm,
    digits,
    period: 30
  };
}

export function isMigrationUri(value) {
  return String(value ?? "").trim().toLowerCase().startsWith(MIGRATION_SCHEME);
}

function parsePayload(data) {
  const bytes = decodeBase64(data);
  const accounts = [];
  let skippedHotp = 0;
  let offset = 0;

  while (offset < bytes.length) {
    const [key, next] = readVarint(bytes, offset);
    const field = key >>> 3;
    const wireType = key & 7;
    offset = next;

    if (field === 1 && wireType === 2) {
      const [payload, end] = readLengthDelimited(bytes, offset);
      const parameters = parseOtpParameters(payload);
      if (parameters.type === 1) skippedHotp++;
      else {
        const account = toAccount(parameters);
        if (account) accounts.push(account);
      }
      offset = end;
    } else {
      offset = skipField(bytes, offset, wireType);
    }
  }

  return { accounts, skippedHotp };
}

export function parseMigrationUri(uri) {
  try {
    const data = new URL(String(uri ?? "").trim()).searchParams.get("data");
    return data ? parsePayload(data) : { accounts: [], skippedHotp: 0 };
  } catch {
    return { accounts: [], skippedHotp: 0 };
  }
}

export function parseMigrationText(text) {
  const uris = String(text ?? "").replace(/&amp;/gi, "&").match(/otpauth-migration:\/\/[^\s"'<>]+/gi) ?? [];
  return uris.reduce((result, uri) => {
    const parsed = parseMigrationUri(uri);
    result.accounts.push(...parsed.accounts);
    result.skippedHotp += parsed.skippedHotp;
    return result;
  }, { accounts: [], skippedHotp: 0 });
}
