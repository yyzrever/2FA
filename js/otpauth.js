import { isValidBase32, normalizeBase32 } from "./base32.js";
import { TOTP_DIGITS, TOTP_PERIOD_SECONDS } from "./totp.js";

export const MAX_ISSUER_LENGTH = 15;
export const MAX_ACCOUNT_LENGTH = 20;
export const MIN_SECRET_LENGTH = 8;

const TOTP_SCHEME = "otpauth://totp";
const ANY_OTPAUTH = /^otpauth:\/\//i;

function trimTo(value, limit) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

function splitLabel(label, issuerParam) {
  const separator = label.indexOf(":");
  if (separator >= 0) {
    return {
      issuer: label.slice(0, separator),
      account: label.slice(separator + 1)
    };
  }

  const trimmed = label.trim();
  const isIssuerOnly =
    Boolean(trimmed) && trimmed.toLowerCase() === issuerParam.trim().toLowerCase();

  return isIssuerOnly
    ? { issuer: trimmed, account: "" }
    : { issuer: "", account: label };
}

export function normalizeSecret(secret) {
  return normalizeBase32(secret);
}

export function isUsableSecret(secret) {
  const normalized = normalizeSecret(secret);
  return normalized.length >= MIN_SECRET_LENGTH && isValidBase32(normalized);
}

export function createAccount({ issuer, account, secret }) {
  const normalizedSecret = normalizeSecret(secret);
  if (!isUsableSecret(normalizedSecret)) return null;

  const entry = {
    issuer: trimTo(issuer, MAX_ISSUER_LENGTH),
    account: trimTo(account, MAX_ACCOUNT_LENGTH),
    secret: normalizedSecret
  };

  return entry.issuer || entry.account ? entry : null;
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
    secret: params.get("secret") ?? ""
  });
}

export function buildOtpauthUri({ issuer, account, secret }) {
  const label = issuer && account ? `${issuer}:${account}` : issuer || account;
  const params = new URLSearchParams({ secret });
  if (issuer) params.set("issuer", issuer);
  params.set("algorithm", "SHA1");
  params.set("digits", String(TOTP_DIGITS));
  params.set("period", String(TOTP_PERIOD_SECONDS));
  return `${TOTP_SCHEME}/${encodeURIComponent(label)}?${params}`;
}

export function extractOtpauthUris(text) {
  return String(text ?? "")
    .split(/(?=otpauth:\/\/)/i)
    .map(chunk => chunk.replace(/\s+/g, ""))
    .filter(chunk => ANY_OTPAUTH.test(chunk));
}
