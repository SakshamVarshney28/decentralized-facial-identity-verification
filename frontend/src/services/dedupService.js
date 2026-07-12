/**
 * dedupService
 * ------------
 * Duplicate-FACE detection: prevents one person from registering multiple
 * usernames with the same face.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ CENTRALIZATION TRADEOFF — READ THIS                                        │
 * │                                                                            │
 * │ To detect a duplicate face we must compare a new descriptor against the    │
 * │ set of all previously-registered descriptors. But every user's descriptor  │
 * │ is encrypted with THAT USER'S password (see cryptoService) — so no one     │
 * │ else, including this dedup check, can decrypt them. That's exactly what we  │
 * │ want for privacy, but it makes cross-user comparison impossible.           │
 * │                                                                            │
 * │ The pragmatic workaround implemented here: maintain a SEPARATE "dedup       │
 * │ index" of descriptors encrypted with a SYSTEM key (VITE_DEDUP_SYSTEM_KEY), │
 * │ NOT any user password. The system operator can decrypt this index to run   │
 * │ the nearest-neighbour check. This re-introduces a trusted party that can   │
 * │ read raw descriptors — a real centralization / privacy compromise.         │
 * │                                                                            │
 * │ FULLY DECENTRALIZED ALTERNATIVE: prove "my face is NOT in the registered   │
 * │ set" with a zero-knowledge NOT-IN-SET (non-membership) proof, so no one    │
 * │ ever sees the plaintext descriptors:                                       │
 * │   - Commit each registered descriptor (or an LSH/quantized bucket of it)   │
 * │     into a Merkle tree / accumulator whose root lives on-chain.            │
 * │   - At registration, the user generates a ZK proof (Circom/Noir/halo2)     │
 * │     that their descriptor's bucket is absent from the accumulator, OR that │
 * │     its min distance to every member exceeds the match threshold.          │
 * │   - The contract verifies the proof; no descriptor is ever revealed.       │
 * │ Biometric fuzzy-matching inside a ZK circuit is nontrivial (fixed-point    │
 * │ distance + thresholding, or locality-sensitive hashing to reduce it to     │
 * │ set (non-)membership), which is why this demo ships the centralized index  │
 * │ and leaves the ZK path as the documented upgrade.                          │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * IMPLEMENTATION NOTE: for a local, end-to-end-testable demo, the dedup index
 * is persisted in localStorage under DEDUP_INDEX_KEY. In production this index
 * would itself live on IPFS (CID pinned on-chain) or in an operator-run store;
 * the encryption model (system key, not user password) is the part that matters
 * and is preserved here regardless of the backing store.
 */
import { encryptJSON, decryptJSON } from "./cryptoService.js";
import {
  euclideanDistance,
  MATCH_THRESHOLD,
  descriptorToArray,
  arrayToDescriptor,
} from "./faceService.js";

const DEDUP_INDEX_KEY = "dedup_index_v1";

// System key — deliberately NOT a user password. In production this is held by
// the operator (KMS/HSM), never shipped to every client. Here it comes from an
// env var so the demo runs; treat its presence in the bundle as part of the
// documented centralization tradeoff above.
const SYSTEM_KEY =
  import.meta.env.VITE_DEDUP_SYSTEM_KEY || "dev-only-system-key-change-me";

/** Load the encrypted index envelopes from the backing store. */
function loadRawIndex() {
  try {
    const raw = localStorage.getItem(DEDUP_INDEX_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveRawIndex(entries) {
  localStorage.setItem(DEDUP_INDEX_KEY, JSON.stringify(entries));
}

/**
 * Decrypt all index entries with the SYSTEM key and return their descriptors.
 * @returns {Promise<Array<{usernameHash: string, descriptor: Float32Array}>>}
 */
async function loadDescriptors() {
  const entries = loadRawIndex();
  const out = [];
  for (const entry of entries) {
    try {
      const payload = await decryptJSON(entry.envelope, SYSTEM_KEY);
      out.push({
        usernameHash: entry.usernameHash,
        descriptor: arrayToDescriptor(payload.descriptor),
      });
    } catch {
      // Skip entries the system key can't open (e.g. key rotated) rather than
      // failing the whole dedup check.
    }
  }
  return out;
}

/**
 * Check whether `descriptor` matches any already-registered face.
 * @param {Float32Array} descriptor  the live capture's descriptor
 * @param {number} [threshold]       Euclidean distance threshold
 * @returns {Promise<{isDuplicate: boolean, distance: number|null, usernameHash: string|null}>}
 */
export async function checkDuplicate(descriptor, threshold = MATCH_THRESHOLD) {
  const known = await loadDescriptors();
  let best = { isDuplicate: false, distance: null, usernameHash: null };
  for (const k of known) {
    const dist = euclideanDistance(descriptor, k.descriptor);
    if (best.distance === null || dist < best.distance) {
      best = {
        isDuplicate: dist <= threshold,
        distance: dist,
        usernameHash: k.usernameHash,
      };
      if (best.isDuplicate) break; // early exit on first match
    }
  }
  return best;
}

/**
 * Add a descriptor to the dedup index, encrypted with the SYSTEM key.
 * Call this AFTER a successful on-chain registration.
 * @param {Float32Array} descriptor
 * @param {string} usernameHash  the on-chain key (no plaintext username stored)
 */
export async function addToIndex(descriptor, usernameHash) {
  const envelope = await encryptJSON(
    { descriptor: descriptorToArray(descriptor) },
    SYSTEM_KEY
  );
  const entries = loadRawIndex();
  entries.push({ usernameHash, envelope });
  saveRawIndex(entries);
}

/** Remove an entry from the dedup index (e.g. after a revoke). */
export function removeFromIndex(usernameHash) {
  const entries = loadRawIndex().filter(
    (e) => e.usernameHash !== usernameHash
  );
  saveRawIndex(entries);
}

/** Testing/ops helper: wipe the local dedup index. */
export function clearIndex() {
  localStorage.removeItem(DEDUP_INDEX_KEY);
}
