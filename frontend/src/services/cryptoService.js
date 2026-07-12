/**
 * cryptoService
 * -------------
 * Client-side encryption utilities built on the Web Crypto API.
 *
 *   - PBKDF2 (SHA-256) derives an AES-GCM key from a password + random salt.
 *   - AES-GCM (256-bit) authenticated encryption for the face descriptor blob.
 *
 * The plaintext descriptor NEVER leaves the browser. We encrypt it here and
 * only the resulting blob (salt + iv + ciphertext) is uploaded to IPFS.
 */

const PBKDF2_ITERATIONS = 250_000;
const KEY_LENGTH_BITS = 256;
const SALT_BYTES = 16;
const IV_BYTES = 12; // 96-bit nonce, recommended for AES-GCM

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Cryptographically strong random bytes. */
function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

/**
 * Derive a 256-bit AES-GCM key from a password + salt via PBKDF2/SHA-256.
 * @param {string} password
 * @param {Uint8Array} salt
 * @param {("encrypt"|"decrypt")[]} usages
 * @returns {Promise<CryptoKey>}
 */
export async function deriveKey(password, salt, usages = ["encrypt", "decrypt"]) {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: KEY_LENGTH_BITS },
    false,
    usages
  );
}

/**
 * Encrypt an arbitrary JSON-serializable payload with a password-derived key.
 * Returns a self-describing blob: { v, salt, iv, ct } (all base64) so decrypt()
 * can reconstruct everything from the blob + the password alone.
 *
 * @param {object|Array|string|number} payload
 * @param {string} password
 * @returns {Promise<object>} encrypted envelope
 */
export async function encryptJSON(payload, password) {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveKey(password, salt, ["encrypt"]);

  const plaintext = enc.encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintext
  );

  return {
    v: 1,
    alg: "AES-GCM",
    kdf: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    salt: toB64(salt),
    iv: toB64(iv),
    ct: toB64(new Uint8Array(ciphertext)),
  };
}

/**
 * Decrypt an envelope produced by encryptJSON.
 * Throws if the password is wrong or the data was tampered with (AES-GCM auth
 * tag failure surfaces as an exception — callers should treat it as
 * "wrong password / corrupt data").
 *
 * @param {object} envelope
 * @param {string} password
 * @returns {Promise<any>} the original payload
 */
export async function decryptJSON(envelope, password) {
  const salt = fromB64(envelope.salt);
  const iv = fromB64(envelope.iv);
  const ct = fromB64(envelope.ct);
  const key = await deriveKey(password, salt, ["decrypt"]);

  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  } catch {
    throw new Error("Decryption failed — wrong password or corrupted data.");
  }
  return JSON.parse(dec.decode(plaintext));
}

/**
 * keccak256-style commitment is done on-chain-compatible via chainService; here
 * we expose a SHA-256 helper for any non-chain integrity needs.
 * @param {Uint8Array|ArrayBuffer} bytes
 * @returns {Promise<string>} hex digest
 */
export async function sha256Hex(bytes) {
  const buf = bytes instanceof ArrayBuffer ? bytes : bytes.buffer;
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// --- base64 helpers ----------------------------------------------------------
function toB64(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromB64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const _internals = { toB64, fromB64, PBKDF2_ITERATIONS };
