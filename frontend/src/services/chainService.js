/**
 * chainService
 * ------------
 * ethers.js v6 wrapper around the IdentityRegistry contract, using MetaMask
 * (window.ethereum) as the signer/provider.
 *
 * On-chain we store only: usernameHash -> { owner, cid, commitment, createdAt }.
 * usernameHash = keccak256(utf8(normalizedUsername)).
 * commitment  = keccak256(utf8(JSON.stringify(descriptorArray))) — an integrity
 *               check the client re-derives after decrypting the IPFS blob.
 */
import { BrowserProvider, Contract, keccak256, toUtf8Bytes } from "ethers";

// Deployment info written by scripts/deploy.js. Present after a local deploy.
// The address can be overridden by VITE_CONTRACT_ADDRESS (see .env.example).
// We load it lazily via import.meta.glob so a MISSING file (before the first
// deploy) doesn't break the build — the glob simply resolves to {}.
let deployment = null;
{
  const found = import.meta.glob("../contracts/deployment.json", {
    eager: true,
    import: "default",
  });
  const key = Object.keys(found)[0];
  deployment = key ? found[key] : null;
}

const ENV_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS;
const EXPECTED_CHAIN_ID = import.meta.env.VITE_CHAIN_ID
  ? Number(import.meta.env.VITE_CHAIN_ID)
  : undefined;

/** Minimal ABI (fallback if deployment.json is absent). */
const FALLBACK_ABI = [
  "function register(bytes32 usernameHash, string cid, bytes32 commitment)",
  "function getIdentity(bytes32 usernameHash) view returns (address owner, string cid, bytes32 commitment, uint64 createdAt)",
  "function exists(bytes32 usernameHash) view returns (bool)",
  "function revoke(bytes32 usernameHash)",
  "event IdentityRegistered(bytes32 indexed usernameHash, address indexed owner, string cid, bytes32 commitment, uint64 createdAt)",
  "event IdentityRevoked(bytes32 indexed usernameHash, address indexed owner)",
];

function getAddress() {
  const addr = ENV_ADDRESS || deployment?.address;
  if (!addr) {
    throw new Error(
      "No contract address. Deploy the contract (npm run deploy:local) or set VITE_CONTRACT_ADDRESS in frontend/.env."
    );
  }
  return addr;
}

function getAbi() {
  return deployment?.abi || FALLBACK_ABI;
}

/** keccak256 of the normalized username — the on-chain key. */
export function usernameHash(username) {
  return keccak256(toUtf8Bytes(username.trim().toLowerCase()));
}

/** Deterministic commitment over the plaintext descriptor array. */
export function commitmentHash(descriptorArray) {
  return keccak256(toUtf8Bytes(JSON.stringify(descriptorArray)));
}

/** True if MetaMask (or another EIP-1193 provider) is available. */
export function hasWallet() {
  return typeof window !== "undefined" && !!window.ethereum;
}

/**
 * Request wallet connection. Returns the connected address.
 * Throws a friendly error if no wallet is installed or the user rejects.
 */
export async function connectWallet() {
  if (!hasWallet()) {
    throw new Error("MetaMask not found. Install it to continue.");
  }
  const provider = new BrowserProvider(window.ethereum);
  try {
    await provider.send("eth_requestAccounts", []);
  } catch (e) {
    if (e?.code === 4001) throw new Error("Wallet connection rejected.");
    throw e;
  }
  const signer = await provider.getSigner();
  const address = await signer.getAddress();

  if (EXPECTED_CHAIN_ID !== undefined) {
    const net = await provider.getNetwork();
    if (Number(net.chainId) !== EXPECTED_CHAIN_ID) {
      throw new Error(
        `Wrong network. Switch MetaMask to chainId ${EXPECTED_CHAIN_ID}.`
      );
    }
  }
  return address;
}

async function getContract(withSigner) {
  if (!hasWallet()) throw new Error("Wallet not connected.");
  const provider = new BrowserProvider(window.ethereum);
  const runner = withSigner ? await provider.getSigner() : provider;
  return new Contract(getAddress(), getAbi(), runner);
}

/**
 * Register an identity on-chain. Sends a transaction (prompts MetaMask).
 * @returns { txHash, usernameHash }
 */
export async function register(username, cid, descriptorArray) {
  const contract = await getContract(true);
  const uh = usernameHash(username);
  const commitment = commitmentHash(descriptorArray);
  const tx = await contract.register(uh, cid, commitment);
  const receipt = await tx.wait();
  return { txHash: receipt.hash, usernameHash: uh };
}

/**
 * Fetch a stored identity. Read-only (no wallet prompt).
 * @returns { owner, cid, commitment, createdAt } or null if not found.
 */
export async function getIdentity(username) {
  const contract = await getContract(false);
  try {
    const [owner, cid, commitment, createdAt] = await contract.getIdentity(
      usernameHash(username)
    );
    return { owner, cid, commitment, createdAt: Number(createdAt) };
  } catch (e) {
    // getIdentity reverts for unknown/revoked usernames.
    if (String(e?.reason || e?.message).includes("not found")) return null;
    throw e;
  }
}

/** True if an active identity exists for `username`. Read-only. */
export async function exists(username) {
  const contract = await getContract(false);
  return contract.exists(usernameHash(username));
}

/** Revoke the caller's identity. Sends a transaction. */
export async function revoke(username) {
  const contract = await getContract(true);
  const tx = await contract.revoke(usernameHash(username));
  const receipt = await tx.wait();
  return { txHash: receipt.hash };
}

/** Re-derive commitment from a decrypted descriptor and compare on-chain. */
export function verifyCommitment(descriptorArray, onchainCommitment) {
  return commitmentHash(descriptorArray) === onchainCommitment;
}
