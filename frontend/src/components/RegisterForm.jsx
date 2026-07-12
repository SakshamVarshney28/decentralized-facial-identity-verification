import { useState } from "react";
import WebcamCapture from "./WebcamCapture.jsx";
import StatusBanner from "./StatusBanner.jsx";
import { descriptorToArray } from "../services/faceService.js";
import { encryptJSON } from "../services/cryptoService.js";
import { uploadEncrypted, isConfigured as ipfsConfigured } from "../services/ipfsService.js";
import * as chain from "../services/chainService.js";
import { checkDuplicate, addToIndex, clearIndex } from "../services/dedupService.js";
/**
 * RegisterForm
 * ------------
 * username + password + face capture -> encrypted blob to IPFS + record on-chain.
 *
 * Guards (in order, per spec):
 *   1. Liveness (blink) — enforced inside WebcamCapture before capture.
 *   2. Duplicate username — checked on-chain first.
 *   3. Duplicate face — checked against the encrypted dedup index.
 * Only then: encrypt (password-derived key) -> IPFS -> register() -> index.
 *
 * Props:
 *   - account: connected wallet address (required to send the register tx)
 */
export default function RegisterForm({ account }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [descriptor, setDescriptor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [step, setStep] = useState(0); // for the checklist UI

  const canSubmit =
    !!username.trim() &&
    password.length >= 8 &&
    !!descriptor &&
    !!account &&
    !busy;

  function onCapture(desc) {
    setDescriptor(desc);
    setStatus({ type: "ok", message: "Face captured. Ready to register." });
  }

  async function handleRegister(e) {
    e.preventDefault();
    if (!canSubmit) return;

    setBusy(true);
    setStep(1);
    try {
      // 1) Duplicate username (on-chain first) --------------------------------
      setStatus({ type: "info", message: "Checking username on-chain…", loading: true });
      if (await chain.exists(username)) {
        setStatus({ type: "err", message: "That username is already registered." });
        return;
      }

      // 2) Duplicate face (encrypted dedup index) -----------------------------
      setStep(2);
      setStatus({ type: "info", message: "Checking for duplicate faces…", loading: true });
      const dup = await checkDuplicate(descriptor);
      if (dup.isDuplicate) {
        setStatus({
          type: "err",
          message: `This face appears already registered (distance ${dup.distance.toFixed(
            3
          )}). Duplicate faces are not allowed.`,
        });
        return;
      }

      // 3) Encrypt the descriptor client-side ---------------------------------
      setStep(3);
      setStatus({ type: "info", message: "Encrypting descriptor…", loading: true });
      const descriptorArray = descriptorToArray(descriptor);
      const envelope = await encryptJSON({ descriptor: descriptorArray }, password);

      // 4) Upload encrypted blob to IPFS --------------------------------------
      setStep(4);
      if (!ipfsConfigured()) {
        setStatus({
          type: "err",
          message:
            "web3.storage is not configured. Set VITE_WEB3_STORAGE_* in frontend/.env (see README).",
        });
        return;
      }
      setStatus({ type: "info", message: "Uploading encrypted blob to IPFS…", loading: true });
      const cid = await uploadEncrypted(envelope);

      // 5) Register on-chain (CID + commitment hash) --------------------------
      setStep(5);
      setStatus({
        type: "info",
        message: "Confirm the transaction in MetaMask…",
        loading: true,
      });
      const { txHash, usernameHash } = await chain.register(username, cid, descriptorArray);

      // 6) Add to encrypted dedup index (system key) --------------------------
      await addToIndex(descriptor, usernameHash);

      setStep(6);
      setStatus({
        type: "ok",
        message: `Registered! CID ${cid.slice(0, 12)}… · tx ${txHash.slice(0, 10)}…`,
      });
      setDescriptor(null);
      setPassword("");
    } catch (err) {
      setStatus({ type: "err", message: mapError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel" onSubmit={handleRegister}>
      <StatusBanner status={status} />

      <div className="field">
        <label htmlFor="reg-username">Username</label>
        <input
          id="reg-username"
          type="text"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="e.g. alice"
          disabled={busy}
        />
      </div>

      <div className="field">
        <label htmlFor="reg-password">Password (min 8 chars — encrypts your descriptor)</label>
        <input
          id="reg-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Choose a strong password"
          disabled={busy}
        />
      </div>

      <WebcamCapture onCapture={onCapture} requiredBlinks={1} disabled={busy} />

      <button className="btn" type="submit" disabled={!canSubmit}>
        {busy ? "Registering…" : "Register identity"}
      </button>

      {!account && (
        <p className="muted" style={{ marginTop: 10 }}>
          Connect your wallet (top right) to register.
        </p>
      )}

          <button
        type="button"
        className="btn btn--ghost"
        style={{ marginTop: "10px" }}
        onClick={() => {
          if (confirm("Reset local face index? This clears biometric cache for duplicate face checks.")) {
            clearIndex();
            setStatus({ type: "ok", message: "✓ Local duplicate face index cleared!" });
          }
        }}
        disabled={busy}
      >
        Clear Local Biometric Cache (Reset Face Registry)
      </button>

      <ol className="steps">
        <Step n={1} step={step}>Check username (on-chain)</Step>
        <Step n={2} step={step}>Check duplicate face</Step>
        <Step n={3} step={step}>Encrypt descriptor</Step>
        <Step n={4} step={step}>Upload to IPFS</Step>
        <Step n={5} step={step}>Register on-chain</Step>
      </ol>
    </form>
  );
}

function Step({ n, step, children }) {
  const cls = step > n ? "done" : step === n ? "active" : "";
  return (
    <li className={cls}>
      {step > n ? "✓ " : step === n ? "→ " : "• "}
      {children}
    </li>
  );
}

function mapError(err) {
  const msg = String(err?.message || err);
  if (err?.code === 4001 || /rejected/i.test(msg)) return "Transaction rejected in wallet.";
  if (/username taken/i.test(msg)) return "That username is already registered.";
  if (/IPFS/i.test(msg)) return msg;
  if (/insufficient funds/i.test(msg)) return "Insufficient funds for gas.";
  return `Registration failed: ${msg}`;
}
