import { decodeBase32, normalizeBase32 } from "./base32.js";

export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;

const HMAC_PARAMS = { name: "HMAC", hash: "SHA-1" };
const MODULO = 10 ** TOTP_DIGITS;
const keyCache = new Map();

async function getSigningKey(normalizedSecret) {
  const cached = keyCache.get(normalizedSecret);
  if (cached) return cached;

  const key = await crypto.subtle.importKey(
    "raw",
    decodeBase32(normalizedSecret),
    HMAC_PARAMS,
    false,
    ["sign"]
  );
  keyCache.set(normalizedSecret, key);
  return key;
}

function counterBuffer(counter) {
  const buffer = new ArrayBuffer(8);
  new DataView(buffer).setBigUint64(0, BigInt(counter));
  return buffer;
}

export function currentCounter(now = Date.now()) {
  return Math.floor(now / 1000 / TOTP_PERIOD_SECONDS);
}

export function secondsRemaining(now = Date.now()) {
  return TOTP_PERIOD_SECONDS - (Math.floor(now / 1000) % TOTP_PERIOD_SECONDS);
}

export async function generateTOTP(secret, now = Date.now()) {
  const key = await getSigningKey(normalizeBase32(secret));
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, counterBuffer(currentCounter(now)))
  );

  const offset = signature[signature.length - 1] & 0x0f;
  const binary =
    ((signature[offset] & 0x7f) << 24) |
    (signature[offset + 1] << 16) |
    (signature[offset + 2] << 8) |
    signature[offset + 3];

  return String(binary % MODULO).padStart(TOTP_DIGITS, "0");
}
