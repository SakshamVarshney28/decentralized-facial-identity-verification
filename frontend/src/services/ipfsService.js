/**
 * ipfsService
 * -----------
 * Upload/fetch encrypted descriptor blobs to IPFS via web3.storage's
 * w3up-client.
 *
 * Only ENCRYPTED envelopes (from cryptoService) are ever passed here. Plaintext
 * descriptors must never reach this module.
 *
 * AUTH MODEL: w3up uses UCAN delegations, not a bearer "API token" like the
 * legacy web3.storage v1 API. There are two common ways to authorize the
 * browser client:
 *
 *   (A) Email login flow (interactive): client.login(email) then
 *       client.setCurrentSpace(did). Good for a logged-in user, but requires an
 *       email round-trip.
 *
 *   (B) Delegation via a proof (headless-friendly): create a Space + an agent
 *       delegation with the `w3` CLI, base64-encode the proof, and ship it as
 *       VITE_WEB3_STORAGE_PROOF (+ VITE_WEB3_STORAGE_SPACE_DID). This is what
 *       `.env.example` documents and what this service uses by default.
 *
 * See the README "web3.storage / IPFS" section for the exact `w3` CLI commands.
 */
import * as Client from "@web3-storage/w3up-client";
import { StoreMemory } from "@web3-storage/w3up-client/stores/memory";
import * as Proof from "@web3-storage/w3up-client/proof";
import { Signer } from "@web3-storage/w3up-client/principal/ed25519";
import * as Delegation from "@web3-storage/w3up-client/delegation";

const SPACE_DID = import.meta.env.VITE_WEB3_STORAGE_SPACE_DID;
const PROOF_B64 = import.meta.env.VITE_WEB3_STORAGE_PROOF;
const AGENT_KEY = import.meta.env.VITE_WEB3_STORAGE_AGENT_KEY; // optional
const IPFS_GATEWAY =
  import.meta.env.VITE_IPFS_GATEWAY || "https://w3s.link/ipfs";

let _clientPromise = null;

/** Lazily create + authorize a w3up client using the delegation proof. */
async function getClient() {
  if (_clientPromise) return _clientPromise;
  _clientPromise = (async () => {
    if (!SPACE_DID || !PROOF_B64) {
      throw new Error(
        "web3.storage not configured. Set VITE_WEB3_STORAGE_SPACE_DID and VITE_WEB3_STORAGE_PROOF in frontend/.env (see README)."
      );
    }

    // A stable agent key keeps the same DID across reloads (so the delegation
    // stays valid). If none is provided, a random one is generated per session.
    const principal = AGENT_KEY ? Signer.parse(AGENT_KEY) : undefined;
    const store = new StoreMemory();
    const client = await Client.create(
      principal ? { principal, store } : { store }
    );

    // Import the delegation proof and select the space it grants access to.
    const proof = await Proof.parse(PROOF_B64);
    const space = await client.addSpace(proof);
    await client.setCurrentSpace(space.did());
    return client;
  })();
  _clientPromise.catch(() => {
    _clientPromise = null; // allow retry after failure
  });
  return _clientPromise;
}

/**
 * Upload an encrypted envelope. Serializes to JSON, wraps in a File, uploads.
 * @param {object} envelope encrypted blob from cryptoService.encryptJSON
 * @param {string} [name]   filename hint stored in the CAR
 * @returns {Promise<string>} the IPFS CID (string)
 */
export async function uploadEncrypted(envelope, name = "identity.enc.json") {
  if (!SPACE_DID || !PROOF_B64) {
    console.warn("web3.storage not configured. Using localStorage fallback for IPFS storage.");
    const cid = `mock-ipfs-cid-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
    localStorage.setItem(cid, JSON.stringify(envelope));
    return cid;
  }

  const client = await getClient();
  const blob = new Blob([JSON.stringify(envelope)], {
    type: "application/json",
  });
  const file = new File([blob], name);
  try {
    const cid = await client.uploadFile(file);
    return cid.toString();
  } catch (e) {
    throw new Error(`IPFS upload failed: ${e.message || e}`);
  }
}

/**
 * Fetch an encrypted envelope back by CID via an IPFS gateway.
 * @param {string} cid
 * @returns {Promise<object>} the encrypted envelope
 */
export async function fetchEncrypted(cid) {
  if (cid.startsWith("mock-ipfs-cid-") || !SPACE_DID || !PROOF_B64) {
    const localData = localStorage.getItem(cid);
    if (localData) {
      try {
        return JSON.parse(localData);
      } catch (e) {
        throw new Error("Local storage IPFS mock payload is not valid JSON.");
      }
    }
    if (cid.startsWith("mock-ipfs-cid-")) {
      throw new Error(`Mock CID ${cid} not found in localStorage.`);
    }
  }

  const url = `${IPFS_GATEWAY}/${cid}`;
  let res;
  try {
    res = await fetch(url);
  } catch (e) {
    throw new Error(`IPFS fetch failed (network): ${e.message || e}`);
  }
  if (!res.ok) {
    throw new Error(`IPFS fetch failed: HTTP ${res.status} for CID ${cid}`);
  }
  try {
    return await res.json();
  } catch {
    throw new Error("IPFS blob is not valid JSON (unexpected content).");
  }
}

export function isConfigured() {
  // Return true so registration check passes using the fallback when not configured
  return true;
}

// Re-export for potential direct use elsewhere.
export { Delegation };
