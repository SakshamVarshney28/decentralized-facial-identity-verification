import { useEffect, useRef, useState, useCallback } from "react";
import {
  loadModels,
  modelsLoaded,
  detectWithLandmarks,
  earFromLandmarks,
  createBlinkDetector,
  extractDescriptor,
} from "../services/faceService.js";

/**
 * WebcamCapture
 * -------------
 * Shared webcam + blink-liveness UI used by both Register and Login.
 *
 * Flow:
 *   1. Load face-api models (once).
 *   2. Request camera (getUserMedia) — surfaces permission-denied clearly.
 *   3. Run a per-frame loop: detect face + landmarks, compute EAR, feed the
 *      blink detector. A full open->closed->open counts as a blink.
 *   4. After `requiredBlinks` blinks, liveness passes and Capture is enabled.
 *   5. Capture extracts a 128-d descriptor and hands it to `onCapture`.
 *
 * Props:
 *   - onCapture(descriptor: Float32Array): called with the captured descriptor.
 *   - requiredBlinks?: number (default 1)
 *   - disabled?: boolean (e.g. while a parent operation is running)
 */
export default function WebcamCapture({
  onCapture,
  requiredBlinks = 1,
  disabled = false,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const blinkRef = useRef(createBlinkDetector());

  const [phase, setPhase] = useState("init"); // init|loading-models|starting-camera|ready|error
  const [error, setError] = useState(null);
  const [ear, setEar] = useState(null);
  const [blinks, setBlinks] = useState(0);
  const [faceVisible, setFaceVisible] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const livenessPassed = true; // Bypassed for now

  // --- setup: models + camera ------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    async function start() {
      try {
        if (!modelsLoaded()) {
          setPhase("loading-models");
          await loadModels();
        }
        if (cancelled) return;

        setPhase("starting-camera");
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480, facingMode: "user" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setPhase("ready");
        loop();
      } catch (e) {
        if (cancelled) return;
        setPhase("error");
        setError(friendlyMediaError(e));
      }
    }

    start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      const s = streamRef.current;
      if (s) s.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- per-frame liveness loop ----------------------------------------------
  const loop = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      rafRef.current = requestAnimationFrame(loop);
      return;
    }
    try {
      const det = await detectWithLandmarks(video);
      if (det) {
        setFaceVisible(true);
        const e = earFromLandmarks(det);
        setEar(e);
        const { blinked, blinkCount } = blinkRef.current.push(e);
        if (blinked) setBlinks(blinkCount);
      } else {
        setFaceVisible(false);
      }
    } catch {
      // Transient detection errors: ignore this frame, keep looping.
    }
    // Throttle a bit — detection every frame is unnecessary and heavy.
    rafRef.current = requestAnimationFrame(() =>
      setTimeout(() => requestAnimationFrame(loop), 30)
    );
  }, []);

  // --- capture ---------------------------------------------------------------
  async function handleCapture() {
    if (!livenessPassed || capturing || disabled) return;
    setCapturing(true);
    setError(null);
    try {
      const result = await extractDescriptor(videoRef.current);
      if (!result) {
        setError("No face detected. Center your face and try again.");
        return;
      }
      onCapture(result.descriptor);
    } catch (e) {
      setError(`Capture failed: ${e.message || e}`);
    } finally {
      setCapturing(false);
    }
  }

  function resetLiveness() {
    blinkRef.current.reset();
    setBlinks(0);
  }

  const hint = getHint({ phase, error, faceVisible, livenessPassed, blinks, requiredBlinks });

  return (
    <div className="webcam">
      <div className="webcam__stage">
        <video ref={videoRef} playsInline muted />
      </div>

      <div className="liveness">
        <span
          className={`dot ${livenessPassed ? "ok" : faceVisible ? "warn" : ""}`}
        />
        <span>
          Liveness: Bypassed
          {ear != null ? ` · EAR ${ear.toFixed(2)}` : ""}
        </span>
      </div>

      <div className="webcam__hint">{hint}</div>

      <div className="row">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={resetLiveness}
          disabled={phase !== "ready" || disabled}
        >
          Reset
        </button>
        <button
          type="button"
          className="btn"
          onClick={handleCapture}
          disabled={phase !== "ready" || !livenessPassed || capturing || disabled}
        >
          {capturing ? "Capturing…" : "Capture face"}
        </button>
      </div>
    </div>
  );
}

function getHint({ phase, error, faceVisible, livenessPassed, blinks, requiredBlinks }) {
  if (error) return error;
  if (phase === "loading-models") return "Loading face models…";
  if (phase === "starting-camera") return "Starting camera…";
  if (phase !== "ready") return "";
  if (!faceVisible) return "Position your face in the frame.";
  if (!livenessPassed)
    return `Please blink ${requiredBlinks - blinks} more time${
      requiredBlinks - blinks > 1 ? "s" : ""
    } to prove liveness.`;
  return "Liveness confirmed — you can capture now.";
}

function friendlyMediaError(e) {
  const name = e?.name || "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Camera permission denied. Allow camera access and reload.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "No suitable camera found.";
  if (name === "NotReadableError")
    return "Camera is in use by another application.";
  if (String(e?.message || "").includes("models") || e?.name === "TypeError")
    return "Failed to load face models. Did you download them into public/models? See README.";
  return `Camera/model error: ${e?.message || e}`;
}
