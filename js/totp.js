import { decodeBase32, normalizeBase32 } from "./base32.js";

export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
const TOTP_ALGORITHM = "SHA-1";

const MIN_PERIOD_SECONDS = 5;
const MAX_PERIOD_SECONDS = 300;
const keyCache = new Map();

const HASH_BY_ALGORITHM = {
  SHA1: "SHA-1",
  "SHA-1": "SHA-1",
  SHA256: "SHA-256",
  "SHA-256": "SHA-256",
  SHA512: "SHA-512",
  "SHA-512": "SHA-512"
};

function normalizeAlgorithm(value) {
  if (value == null || value === "") return TOTP_ALGORITHM;
  return HASH_BY_ALGORITHM[String(value).trim().toUpperCase()] ?? null;
}

export function algorithmLabel(algorithm) {
  return String(algorithm ?? TOTP_ALGORITHM).replace("-", "");
}

export function isSupportedDigits(value) {
  if (value == null || value === "") return true;
  return Number(value) === TOTP_DIGITS;
}

function normalizeDigits(value) {
  if (!isSupportedDigits(value)) return null;
  return TOTP_DIGITS;
}

function normalizePeriod(value) {
  if (value == null || value === "") return TOTP_PERIOD_SECONDS;
  const period = Number(value);
  if (!Number.isInteger(period)) return null;
  if (period < MIN_PERIOD_SECONDS || period > MAX_PERIOD_SECONDS) return null;
  return period;
}

export function readTotpOptions(source = {}) {
  const algorithm = normalizeAlgorithm(source.algorithm);
  const digits = normalizeDigits(source.digits);
  const period = normalizePeriod(source.period);
  if (!algorithm || !digits || !period) return null;
  return { algorithm, digits, period };
}

export function defaultTotpOptions() {
  return {
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS
  };
}

export function clearTotpKeyCache() {
  keyCache.clear();
}

async function getSigningKey(normalizedSecret, algorithm) {
  const cacheKey = `${algorithm}:${normalizedSecret}`;
  const cached = keyCache.get(cacheKey);
  if (cached) return cached;

  const key = await crypto.subtle.importKey(
    "raw",
    decodeBase32(normalizedSecret),
    { name: "HMAC", hash: algorithm },
    false,
    ["sign"]
  );
  keyCache.set(cacheKey, key);
  return key;
}

function counterBuffer(counter) {
  const buffer = new ArrayBuffer(8);
  new DataView(buffer).setBigUint64(0, BigInt(counter));
  return buffer;
}

export function currentCounter(now = Date.now(), period = TOTP_PERIOD_SECONDS) {
  return Math.floor(now / 1000 / period);
}

export function secondsRemaining(now = Date.now(), period = TOTP_PERIOD_SECONDS) {
  return period - (Math.floor(now / 1000) % period);
}

export async function generateTOTP(secret, nowOrOptions = Date.now()) {
  const options = typeof nowOrOptions === "number" ? { now: nowOrOptions } : nowOrOptions ?? {};
  const now = options.now ?? Date.now();
  const totp = readTotpOptions(options);
  if (!totp) throw new Error("unsupportedTotp");
  const key = await getSigningKey(normalizeBase32(secret), totp.algorithm);
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, counterBuffer(currentCounter(now, totp.period)))
  );

  const offset = signature[signature.length - 1] & 0x0f;
  const binary =
    ((signature[offset] & 0x7f) << 24) |
    (signature[offset + 1] << 16) |
    (signature[offset + 2] << 8) |
    signature[offset + 3];

  const modulo = 10 ** TOTP_DIGITS;
  return String(binary % modulo).padStart(TOTP_DIGITS, "0");
}
