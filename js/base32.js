const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const CHAR_VALUES = new Map(
  Array.from(ALPHABET, (char, index) => [char, index])
);

export function normalizeBase32(value) {
  return String(value ?? "")
    .replace(/[\s-]+/g, "")
    .replace(/=+$/, "")
    .toUpperCase();
}

export function decodeBase32(value) {
  const normalized = normalizeBase32(value);
  if (!normalized) throw new Error("Secret is empty.");

  const bytes = new Uint8Array(Math.floor((normalized.length * 5) / 8));
  let buffer = 0;
  let bitCount = 0;
  let index = 0;

  for (const char of normalized) {
    const charValue = CHAR_VALUES.get(char);
    if (charValue === undefined) {
      throw new Error(`Secret contains an invalid character: "${char}".`);
    }
    buffer = (buffer << 5) | charValue;
    bitCount += 5;
    if (bitCount >= 8) {
      bitCount -= 8;
      bytes[index++] = (buffer >> bitCount) & 0xff;
    }
  }

  if (index === 0) throw new Error("Secret is too short.");
  return bytes;
}

export function isValidBase32(value) {
  try {
    decodeBase32(value);
    return true;
  } catch {
    return false;
  }
}

export function encodeBase32(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  let buffer = 0;
  let bitCount = 0;
  let output = "";

  for (const byte of input) {
    buffer = (buffer << 8) | byte;
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      output += ALPHABET[(buffer >> bitCount) & 31];
    }
  }

  if (bitCount > 0) {
    output += ALPHABET[(buffer << (5 - bitCount)) & 31];
  }

  return output;
}
