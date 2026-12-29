import { isValidBase32, normalizeBase32 } from "./base32.js";
import {
  algorithmLabel,
  defaultTotpOptions,
  isSupportedDigits,
  readTotpOptions
} from "./totp.js";

export const MAX_ISSUER_LENGTH = 32;
export const MAX_ACCOUNT_LENGTH = 32;
const MIN_SECRET_LENGTH = 8;
const FALLBACK_ISSUER = "Account";

const TOTP_SCHEME = "otpauth://totp";
const URI_CONTINUE = /^[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/;

function trimTo(value, limit) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit).replace(/\p{Cs}/gu, "").trim();
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function splitLabel(label, issuerParam) {
  const prefix = `${issuerParam.trim()}:`;
  if (prefix.length > 1 && label.trim().toLowerCase().startsWith(prefix.toLowerCase())) {
    return { issuer: issuerParam.trim(), account: label.trim().slice(prefix.length).trim() };
  }

  const separator = label.indexOf(":");
  if (separator >= 0) {
    return {
      issuer: label.slice(0, separator).trim(),
      account: label.slice(separator + 1).trim()
    };
  }

  const trimmed = label.trim();
  const isIssuerOnly =
    Boolean(trimmed) && trimmed.toLowerCase() === issuerParam.trim().toLowerCase();

  return isIssuerOnly
    ? { issuer: trimmed, account: "" }
    : { issuer: "", account: trimmed };
}

function firstUriToken(line) {
  return String(line ?? "").trim().split(/[\s"<>]/)[0];
}

function isUriContinuation(line) {
  return Boolean(line) && URI_CONTINUE.test(line) && !/:\/\//.test(line);
}

function isQueryContinuation(line) {
  return line.startsWith("&") || line.includes("=");
}

function isSecretFragment(line) {
  return /^[A-Za-z2-7]+=*$/.test(line);
}

function secretIsLastParam(uri) {
  const query = String(uri ?? "").split("?")[1] ?? "";
  const last = query.split("&").pop() ?? "";
  return /^secret=/i.test(last);
}

function clipWrappedUri(chunk) {
  const lines = String(chunk ?? "").split(/\r?\n/);
  let uri = firstUriToken(lines[0]);
  let ambiguous = false;

  for (let index = 1; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!isUriContinuation(line)) break;

    if (isSecretFragment(line) && secretIsLastParam(uri)) {
      if (parseOtpauthUri(uri)) {
        ambiguous = true;
        break;
      }
      uri += line;
      continue;
    }

    const parsed = parseOtpauthUri(uri);
    if (parsed && !isQueryContinuation(line)) break;

    uri += line;
  }

  return { uri, ambiguous };
}

export function normalizeSecret(secret) {
  return normalizeBase32(secret);
}

export function isUsableSecret(secret) {
  const normalized = normalizeSecret(secret);
  return normalized.length >= MIN_SECRET_LENGTH && isValidBase32(normalized);
}

export function createAccount({ issuer, account, secret, algorithm, digits, period }) {
  const normalizedSecret = normalizeSecret(secret);
  if (!isUsableSecret(normalizedSecret)) return null;

  const totp = readTotpOptions({ algorithm, digits, period });
  if (!totp) return null;

  const entry = {
    issuer: trimTo(issuer, MAX_ISSUER_LENGTH),
    account: trimTo(account, MAX_ACCOUNT_LENGTH),
    secret: normalizedSecret,
    ...totp
  };

  if (!entry.issuer && !entry.account) entry.issuer = FALLBACK_ISSUER;
  return entry;
}

function readEntryDigits(entry) {
  if (typeof entry === "string") {
    const trimmed = entry.trim();
    const separator = trimmed.indexOf("?");
    if (separator < 0) return null;
    return new URLSearchParams(trimmed.slice(separator + 1)).get("digits");
  }

  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  if (entry.digits != null && entry.digits !== "") return entry.digits;
  if (typeof entry.uri === "string") return readEntryDigits(entry.uri);
  return null;
}

export function hasUnsupportedDigits(entry) {
  return !isSupportedDigits(readEntryDigits(entry));
}

export function parseOtpauthUri(uri) {
  const trimmed = String(uri ?? "").trim();
  if (!trimmed.toLowerCase().startsWith(TOTP_SCHEME)) return null;

  const body = trimmed.slice(TOTP_SCHEME.length).replace(/^\/+/, "");
  const separator = body.indexOf("?");
  const labelPart = separator >= 0 ? body.slice(0, separator) : body;
  const queryPart = separator >= 0 ? body.slice(separator + 1) : "";
  const params = new URLSearchParams(queryPart);
  const issuerParam = params.get("issuer") ?? "";
  const fromLabel = splitLabel(safeDecode(labelPart), issuerParam);

  return createAccount({
    issuer: issuerParam || fromLabel.issuer,
    account: fromLabel.account,
    secret: params.get("secret") ?? "",
    algorithm: params.get("algorithm"),
    digits: params.get("digits"),
    period: params.get("period")
  });
}

export function buildOtpauthUri({ issuer, account, secret, algorithm, digits, period }) {
  const totp = readTotpOptions({ algorithm, digits, period }) ?? defaultTotpOptions();
  const label = issuer && account ? `${issuer}:${account}` : issuer || account;
  const params = new URLSearchParams({ secret });
  if (issuer) params.set("issuer", issuer);
  params.set("algorithm", algorithmLabel(totp.algorithm));
  params.set("digits", String(totp.digits));
  params.set("period", String(totp.period));
  return `${TOTP_SCHEME}/${encodeURIComponent(label)}?${params.toString().replace(/\+/g, "%20")}`;
}

export function extractWrappedOtpauth(text) {
  const uris = [];
  let skippedAmbiguous = 0;

  for (const chunk of String(text ?? "").replace(/&amp;/gi, "&").split(/(?=otpauth:\/\/)/i)) {
    const clipped = clipWrappedUri(chunk);
    if (!clipped.uri.toLowerCase().startsWith("otpauth://")) continue;
    if (clipped.ambiguous) skippedAmbiguous++;
    else uris.push(clipped.uri);
  }

  return { uris, skippedAmbiguous };
}
