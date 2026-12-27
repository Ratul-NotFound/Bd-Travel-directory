import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;
const HEX_RE = /^[0-9a-fA-F]+$/;

/**
 * Hashes a plaintext password using salted Node `crypto.scryptSync`.
 * Stored format: `scrypt$N$r$p$saltHex$hashHex`.
 */
export function hashPassword(plain: string): string {
  const salt = randomBytes(SALT_BYTES).toString("hex");
  const derived = scryptSync(plain, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString("hex")}`;
}

/**
 * Verifies a plaintext password against a stored `hashPassword` digest in constant time.
 */
export function verifyPassword(plain: string, stored: string): boolean {
  if (!plain || !stored) {
    return false;
  }

  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }

  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];

  if (
    !Number.isInteger(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    n <= 1 ||
    r <= 0 ||
    p <= 0 ||
    !salt ||
    !expectedHex ||
    !HEX_RE.test(salt) ||
    !HEX_RE.test(expectedHex) ||
    salt.length !== SALT_BYTES * 2 ||
    expectedHex.length !== KEY_LENGTH * 2
  ) {
    return false;
  }

  try {
    const saltBuf = Buffer.from(salt, "hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (saltBuf.length !== SALT_BYTES || expectedBuf.length !== KEY_LENGTH) {
      return false;
    }
    const derivedBuf = scryptSync(plain, salt, KEY_LENGTH, { N: n, r, p });
    if (derivedBuf.length !== expectedBuf.length) {
      return false;
    }
    return timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}
