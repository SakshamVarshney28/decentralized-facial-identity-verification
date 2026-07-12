import { useState } from "react";
import WebcamCapture from "./WebcamCapture.jsx";
import StatusBanner from "./StatusBanner.jsx";
import {
  descriptorToArray,
  arrayToDescriptor,
  euclideanDistance,
  MATCH_THRESHOLD,
} from "../services/faceService.js";
import { decryptJSON } from "../services/cryptoService.js";
import { fetchEncrypted } from "../services/ipfsService.js";
import * as chain from "../services/chainService.js";

/**
 * LoginForm
 * ---------
 * username + password + face capture -> verify against the on-chain record.
 *
 * Flow (per spec):
 *   1. Fetch the on-chain record (getIdentity) -> CID + commitment.
 *   2. Pull the encrypted blob from IPFS by CID.
 *   3. Decrypt with the password-derived key (wrong password -> auth failure).
 *   4. Verify the decrypted descriptor against the on-chain commitment hash
 *      (integrity check — detects tampering / wrong blob).
 *   5. Compare the live capture to the stored descriptor via Euclidean distance
 *      (match if <= MATCH_THRESHOLD).
 */
export default function LoginForm({ onLoginSuccess }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [descriptor, setDescriptor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [step, setStep] = useState(0);

  const canSubmit = !!username.trim() && !!password && !!descriptor && !busy;

  function onCapture(desc) {
    setDescriptor(desc);
    setStatus({ type: "ok", message: "Face captured. Ready to verify." });
  }

  async function handleLogin(e) {
    e.preventDefault();
    if (!canSubmit) return;

    setBusy(true);
    setStep(1);
    try {
      // 1) On-chain record ----------------------------------------------------
      setStatus({ type: "info", message: "Fetching on-chain record…", loading: true });
      const record = await chain.getIdentity(username);
      if (!record) {
        setStatus({ type: "err", message: "No identity found for that username." });
        return;
      }

      // 2) Encrypted blob from IPFS ------------------------------------------
      setStep(2);
      setStatus({ type: "info", message: "Fetching encrypted blob from IPFS…", loading: true });
      const envelope = await fetchEncrypted(record.cid);

      // 3) Decrypt with the password-derived key ------------------------------
      setStep(3);
      setStatus({ type: "info", message: "Decrypting…", loading: true });
      let payload;
      try {
        payload = await decryptJSON(envelope, password);
      } catch {
        setStatus({ type: "err", message: "Wrong password (could not decrypt)." });
        return;
      }
      const storedArray = payload.descriptor;

      // 4) Integrity check against the on-chain commitment --------------------
      setStep(4);
      if (!chain.verifyCommitment(storedArray, record.commitment)) {
        setStatus({
          type: "err",
          message: "Integrity check failed — stored data does not match on-chain commitment.",
        });
        return;
      }

      // 5) Compare live capture to the stored descriptor ---------------------
      setStep(5);
      const stored = arrayToDescriptor(storedArray);
      const live = arrayToDescriptor(descriptorToArray(descriptor));
      const distance = euclideanDistance(live, stored);
      if (distance <= MATCH_THRESHOLD) {
        setStep(6);
        setStatus({
          type: "ok",
          message: `✓ Verified — welcome, ${username}. (distance ${distance.toFixed(3)} ≤ ${MATCH_THRESHOLD})`,
        });
        if (onLoginSuccess) {
          setTimeout(() => {
            onLoginSuccess(username);
          }, 1500);
        }
      } else {
        setStatus({
          type: "err",
          message: `Face does not match (distance ${distance.toFixed(3)} > ${MATCH_THRESHOLD}).`,
        });
      }
    } catch (err) {
      setStatus({ type: "err", message: mapError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel" onSubmit={handleLogin}>
      <StatusBanner status={status} />

      <div className="field">
        <label htmlFor="login-username">Username</label>
        <input
          id="login-username"
          type="text"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="e.g. alice"
          disabled={busy}
        />
      </div>

      <div className="field">
        <label htmlFor="login-password">Password</label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Your password"
          disabled={busy}
        />
      </div>

      <WebcamCapture onCapture={onCapture} requiredBlinks={1} disabled={busy} />

      <button className="btn" type="submit" disabled={!canSubmit}>
        {busy ? "Verifying…" : "Verify identity"}
      </button>

      <ol className="steps">
        <Step n={1} step={step}>Fetch on-chain record</Step>
        <Step n={2} step={step}>Fetch encrypted blob (IPFS)</Step>
        <Step n={3} step={step}>Decrypt with password</Step>
        <Step n={4} step={step}>Verify commitment hash</Step>
        <Step n={5} step={step}>Compare face descriptors</Step>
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
  if (/IPFS/i.test(msg)) return msg;
  if (/wallet|network|chain/i.test(msg)) return msg;
  return `Verification failed: ${msg}`;
}
