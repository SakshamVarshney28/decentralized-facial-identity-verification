# Decentralized Face-Identity Verification

A privacy-preserving identity system: your face descriptor is extracted and
**encrypted in the browser** with a key derived from your password, stored on
**IPFS**, and only its **CID + a commitment hash** are recorded **on-chain**.
Login re-captures your face (with blink liveness), decrypts the stored
descriptor, verifies its integrity against the on-chain commitment, and matches
the two descriptors locally.

> Raw face descriptors and images are **never** stored or transmitted in the
> clear. The chain holds no biometric data — only a CID and a hash.

## Stack

- **Frontend:** React + Vite
- **Face:** face-api.js (`@vladmandic/face-api` fork) — tiny-face-detector +
  68-point landmarks + face recognition; Eye-Aspect-Ratio blink liveness
- **Contract:** Solidity `IdentityRegistry` deployed with Hardhat (local first;
  Polygon Amoy config included)
- **Chain calls:** ethers.js v6 via MetaMask
- **Storage:** IPFS through web3.storage (`w3up-client`)
- **Encryption:** Web Crypto API — PBKDF2 (SHA-256) key derivation + AES-GCM

## Project layout

```
contracts/IdentityRegistry.sol     on-chain registry (usernameHash -> CID + commitment)
scripts/deploy.js                  deploy + write address/ABI to the frontend
hardhat.config.js                  local + Amoy networks
test/IdentityRegistry.test.js      contract tests
.env.example                       root (Hardhat) env
frontend/
  src/services/                    faceService, cryptoService, chainService,
                                   ipfsService, dedupService
  src/components/                  WebcamCapture, RegisterForm, LoginForm, StatusBanner
  src/App.jsx
  public/models/                   face-api weights (download separately)
  .env.example                     frontend env
```

## Prerequisites

- Node.js 18+ and npm
- [MetaMask](https://metamask.io) browser extension
- A modern browser with webcam access (use `http://localhost`, a secure context)

---

## Setup

### 1. Install dependencies

```bash
# from the repo root (Hardhat / contracts)
npm install

# frontend
cd frontend && npm install && cd ..
```

### 2. Download the face-api models

See [`frontend/public/models/README.md`](frontend/public/models/README.md) for
the file list and a one-liner download script. The app loads them from
`/models`.

### 3. Get a web3.storage (w3up) delegation

w3up authorizes with UCAN delegations, not a bearer token:

```bash
npm install -g @web3-storage/w3cli
w3 login sakshamvarshney28@gmail.com            # click the email confirmation link
w3 space create my-identity-space   # note the Space DID (did:key:...)
w3 space use <SPACE_DID>
w3 delegation create <AGENT_DID> --base64   # copy the base64 proof
```

Copy `frontend/.env.example` → `frontend/.env` and fill in
`VITE_WEB3_STORAGE_SPACE_DID` and `VITE_WEB3_STORAGE_PROOF` (details and the
optional stable agent key are documented inline in that file).

### 4. Run the local chain and deploy

In terminal **A** (leave it running):

```bash
npm run node          # starts a local Hardhat node on http://127.0.0.1:8545
```

In terminal **B**:

```bash
npm run deploy:local  # deploys IdentityRegistry, writes
                      # frontend/src/contracts/deployment.json (address + ABI)
```

Add the local network to MetaMask and import a test account:

- **Network:** RPC `http://127.0.0.1:8545`, Chain ID `31337`, Currency `ETH`
- **Account:** import one of the private keys printed by `npm run node`
  (each is pre-funded with 10000 test ETH)

### 5. Run the frontend

In terminal **C**:

```bash
cd frontend && npm run dev     # http://localhost:5173
```

Open the app, click **Connect wallet**, and you're ready to test end-to-end.

---

## Using it

**Register:** enter a username + password, allow the camera, **blink once** to
pass liveness, then **Capture face** → **Register identity**. The app checks the
username on-chain, checks the face against the dedup index, encrypts the
descriptor, uploads to IPFS, and sends the register transaction (MetaMask
prompt).

**Login:** enter the same username + password, blink, capture, then **Verify
identity**. The app fetches the on-chain record, pulls + decrypts the IPFS blob,
verifies the commitment hash, and compares descriptors (match if Euclidean
distance ≤ 0.5).

## Testing the contract

```bash
npm test        # runs test/IdentityRegistry.test.js (register, duplicate
                # rejection, getIdentity, revoke)
```

## Deploying to Polygon Amoy (optional — spends test funds)

1. Fill the root `.env` (`AMOY_RPC_URL`, `DEPLOYER_PRIVATE_KEY`). Fund the
   deployer from the [Polygon faucet](https://faucet.polygon.technology).
2. `npm run deploy:amoy`
3. In `frontend/.env`, set `VITE_CHAIN_ID=80002` and (if needed)
   `VITE_CONTRACT_ADDRESS` to the deployed address, then point MetaMask at Amoy.

> This touches a public testnet and consumes test tokens — do it intentionally.

## Security & design notes

- **Encryption boundary:** descriptors are AES-GCM encrypted with a
  PBKDF2-derived key before leaving the browser. The password is never stored or
  sent anywhere.
- **On-chain commitment:** `commitment = keccak256(JSON(descriptor))` lets login
  detect a tampered/substituted IPFS blob before trusting it.
- **Duplicate-face detection is a deliberate centralization tradeoff.** Because
  each user's descriptor is encrypted under *their* password, cross-user
  comparison is impossible without a separately-keyed index. `dedupService.js`
  keeps a system-key-encrypted index (readable by the operator) and documents
  the fully-decentralized alternative: **zero-knowledge non-membership proofs**
  over an on-chain accumulator, so no plaintext descriptor is ever revealed.
  Read the header comment in
  [`frontend/src/services/dedupService.js`](frontend/src/services/dedupService.js).
- **Liveness** is a simple EAR blink check — it deters static-photo replays but
  is not a substitute for a hardened anti-spoofing model in production.
```
# identity
