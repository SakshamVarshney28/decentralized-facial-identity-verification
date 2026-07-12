# Step-by-Step Guide to Run This Project

A complete runbook to go from a fresh clone to registering and logging in with
your face. Follow the steps in order.

> **Tip:** you'll need **3 terminal tabs** open at the repo root
> (`decentralized_identity/`). They're labelled **A**, **B**, **C** below.

---

## Prerequisites (install once)

- **Node.js 18+** and **npm** — check with `node -v`
- **MetaMask** browser extension — https://metamask.io
- A browser with a **webcam**, opened over `http://localhost` (a secure context;
  the camera won't work over a plain LAN IP)

---

## Step 1 — Install dependencies

```bash
# Terminal A, at repo root
npm install            # Hardhat / contract tooling

cd frontend
npm install            # React + Vite app
cd ..
```

---

## Step 2 — Download the face-api model weights

The face models are not committed. Download them into `frontend/public/models`:

```bash
cd frontend/public/models

BASE="https://raw.githubusercontent.com/vladmandic/face-api/master/model"
for f in \
  tiny_face_detector_model-weights_manifest.json \
  tiny_face_detector_model.bin \
  face_landmark_68_model-weights_manifest.json \
  face_landmark_68_model.bin \
  face_recognition_model-weights_manifest.json \
  face_recognition_model.bin ; do
  curl -sSLO "$BASE/$f"
done

cd ../../..                    # back to repo root
```

Verify you now have 6 model files (plus the README):

```bash
ls frontend/public/models
```

> Without these, the webcam panel shows **"Failed to load face models."**

---

## Step 3 — Configure web3.storage (IPFS)

web3.storage (w3up) authorizes with a UCAN **delegation**, not an API token.

```bash
npm install -g @web3-storage/w3cli

w3 login sakshamvarshney28@gmail.com              # click the confirmation link in your email
w3 space create my-identity-space     # note the Space DID it prints (did:key:...)
w3 space use my-identity-space
w3 delegation create $(w3 whoami) --base64   # copy the long base64 string
```

Then create `frontend/.env` (copy the example if it doesn't exist) and fill in:

```bash
cp frontend/.env.example frontend/.env   # if you don't already have one
```

Edit `frontend/.env`:

```
VITE_CHAIN_ID=31337
VITE_WEB3_STORAGE_SPACE_DID=did:key:...        # from `w3 space create`
VITE_WEB3_STORAGE_PROOF=<paste base64 proof>   # from `w3 delegation create`
VITE_IPFS_GATEWAY=https://w3s.link/ipfs
VITE_DEDUP_SYSTEM_KEY=dev-only-system-key-change-me
```

> Without these, register/login show **"web3.storage is not configured."**
> Leave `VITE_CONTRACT_ADDRESS` blank — it's read automatically in Step 5.

---

## Step 4 — Start the local blockchain

```bash
# Terminal A (leave this running)
npm run node
```

This starts a Hardhat node on `http://127.0.0.1:8545` (chainId **31337**) and
prints 20 pre-funded test accounts with their private keys. **Keep this tab
open** and copy one private key for Step 6.

---

## Step 5 — Deploy the contract

```bash
# Terminal B
npm run deploy:local
```

This deploys `IdentityRegistry` and writes its address + ABI to
`frontend/src/contracts/deployment.json`, which the frontend picks up
automatically (no copy/paste needed).

---

## Step 6 — Point MetaMask at the local chain

In the MetaMask extension:

1. **Add network** (manually):
   - Network name: `Hardhat Local`
   - RPC URL: `http://127.0.0.1:8545`
   - Chain ID: `31337`
   - Currency symbol: `ETH`
2. **Import account** → paste one of the private keys printed by `npm run node`
   in Terminal A. It arrives pre-funded with 10000 test ETH.
3. Switch MetaMask to the `Hardhat Local` network + that imported account.

> Test-only accounts. Never send real funds to them.

---

## Step 7 — Start the frontend

```bash
# Terminal C
cd frontend
npm run dev
```

Open **http://localhost:5173** and click **Connect wallet** (approve in
MetaMask).

---

## Step 8 — Register an identity

1. Stay on the **Register** tab.
2. Enter a **username** and a **password** (min 8 chars — this password encrypts
   your face descriptor; there's no recovery if you forget it).
3. Allow camera access, center your face, and **blink once** — the liveness dot
   turns green.
4. Click **Capture face**, then **Register identity**.
5. Approve the transaction in MetaMask.

The step checklist shows progress: username check → duplicate-face check →
encrypt → IPFS upload → on-chain register.

---

## Step 9 — Log in (verify)

1. Switch to the **Login** tab.
2. Enter the **same username and password**.
3. Blink, **Capture face**, then **Verify identity**.

The app fetches the on-chain record, pulls + decrypts the IPFS blob, checks the
commitment hash, and compares your live face. A match (Euclidean distance ≤ 0.5)
shows **"✓ Verified."**

---

## Run the contract tests (optional)

```bash
npm test
```

---

## Quick reference — what runs where

| Terminal | Command                    | Purpose                          |
| -------- | -------------------------- | -------------------------------- |
| A        | `npm run node`             | Local blockchain (keep running)  |
| B        | `npm run deploy:local`     | Deploy contract (one-shot)       |
| C        | `cd frontend && npm run dev` | Frontend dev server (keep running) |

App URL: **http://localhost:5173** · RPC: **http://127.0.0.1:8545** (chainId 31337)

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Failed to load face models" | Redo **Step 2**; confirm 7 files in `frontend/public/models`. |
| "web3.storage is not configured" | Fill `VITE_WEB3_STORAGE_*` in `frontend/.env` (**Step 3**), then restart `npm run dev`. |
| "No contract address" | Run **Step 5** (`npm run deploy:local`), or set `VITE_CONTRACT_ADDRESS`. |
| "Wrong network" | Switch MetaMask to chainId 31337 (**Step 6**). |
| "Camera permission denied" | Allow camera in the browser and reload; must be on `localhost`. |
| "Wrong password" on login | The password must exactly match the one used at registration. |
| Tx fails / nonce errors after restarting the node | Reset the account in MetaMask: Settings → Advanced → Clear activity tab data. |
| Changed `.env` but no effect | Vite reads env at startup — stop and restart `npm run dev`. |
