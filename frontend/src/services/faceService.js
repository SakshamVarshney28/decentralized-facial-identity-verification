/**
 * faceService
 * -----------
 * Wraps face-api.js for:
 *   - loading the three model sets (tiny-face-detector, face-landmark-68,
 *     face-recognition)
 *   - extracting a 128-d float descriptor from a video/image element
 *   - Eye-Aspect-Ratio (EAR) based blink liveness detection
 *   - Euclidean-distance comparison of two descriptors
 *
 * NOTE ON THE LIBRARY: we import `@vladmandic/face-api`, a maintained,
 * bundler-friendly fork of the original (unmaintained) `face-api.js`. The public
 * API is identical — `faceapi.nets.tinyFaceDetector`, `.detectSingleFace`,
 * `.withFaceLandmarks()`, `.withFaceDescriptor()`, etc. If you prefer the
 * original package, swap the import; the model weights are interchangeable.
 */
import * as faceapi from "@vladmandic/face-api";

// Where the model weight files live. See public/models/README.md for the exact
// files to download and the source URL.
const MODEL_URL = "/models";

// Match threshold for face recognition. face-api's own recommended default is
// 0.6; we use a stricter 0.5 (per spec) to reduce false accepts.
export const MATCH_THRESHOLD = 0.5;

// --- Liveness (blink) tuning -------------------------------------------------
// EAR drops sharply when the eye closes. Below EAR_CLOSED = "eye closed";
// rising back above EAR_OPEN = "eye open". Requiring the open->closed->open
// transition confirms an actual blink rather than a static photo.
const EAR_CLOSED = 0.21;
const EAR_OPEN = 0.23;

let _loadPromise = null;

/**
 * Load all required models exactly once. Safe to call repeatedly; the same
 * promise is reused. Throws if the weight files are missing/unreachable.
 */
export function loadModels() {
  if (_loadPromise) return _loadPromise;
  _loadPromise = (async () => {
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ]);
  })();
  // If loading fails, clear the cached promise so a retry can re-attempt.
  _loadPromise.catch(() => {
    _loadPromise = null;
  });
  return _loadPromise;
}

export function modelsLoaded() {
  return (
    faceapi.nets.tinyFaceDetector.isLoaded &&
    faceapi.nets.faceLandmark68Net.isLoaded &&
    faceapi.nets.faceRecognitionNet.isLoaded
  );
}

const detectorOptions = () =>
  new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });

/**
 * Detect a single face with landmarks (no descriptor). Used by the liveness
 * loop where we only need eye landmarks each frame.
 * @returns the detection with landmarks, or null if no face found.
 */
export async function detectWithLandmarks(input) {
  return faceapi
    .detectSingleFace(input, detectorOptions())
    .withFaceLandmarks();
}

/**
 * Full pipeline: detect one face + landmarks + 128-d descriptor.
 * @returns { descriptor: Float32Array, detection } or null if no face.
 */
export async function extractDescriptor(input) {
  const result = await faceapi
    .detectSingleFace(input, detectorOptions())
    .withFaceLandmarks()
    .withFaceDescriptor();
  if (!result) return null;
  return { descriptor: result.descriptor, detection: result };
}

/**
 * Eye Aspect Ratio for a 6-point eye landmark set (face-api's 68-point model
 * gives 6 points per eye). EAR = (|p2-p6| + |p3-p5|) / (2 * |p1-p4|).
 */
function eyeAspectRatio(eye) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const vertical = d(eye[1], eye[5]) + d(eye[2], eye[4]);
  const horizontal = 2 * d(eye[0], eye[3]);
  return horizontal === 0 ? 0 : vertical / horizontal;
}

/**
 * Compute the averaged EAR (both eyes) from a landmarks result.
 * @returns number, or null if landmarks unavailable.
 */
export function earFromLandmarks(detectionWithLandmarks) {
  if (!detectionWithLandmarks?.landmarks) return null;
  const lm = detectionWithLandmarks.landmarks;
  const left = lm.getLeftEye();
  const right = lm.getRightEye();
  if (!left?.length || !right?.length) return null;
  return (eyeAspectRatio(left) + eyeAspectRatio(right)) / 2;
}

/**
 * Stateful blink detector. Feed it an EAR value each frame; it returns the
 * current liveness state. A blink = a full open -> closed -> open transition.
 *
 * Usage:
 *   const blink = createBlinkDetector();
 *   // each frame:
 *   const { blinked, ear } = blink.push(earValue);
 */
export function createBlinkDetector() {
  let sawClosed = false; // have we observed a closed eye since last open?
  let blinkCount = 0;
  let maxEar = 0.0;

  return {
    push(ear) {
      if (ear == null) return { blinked: false, blinkCount, ear };
      
      // Calibrate the user's open-eye baseline dynamically, ignoring anomalies
      if (ear > maxEar && ear <= 0.36) {
        maxEar = ear;
      }

      // Establish thresholds based on calibration, with a sane fallback
      const baseline = maxEar > 0.15 ? maxEar : 0.25;
      const closedThreshold = baseline * 0.88; // e.g. 0.211 for 0.24 baseline
      const openThreshold = baseline * 0.96;   // e.g. 0.230 for 0.24 baseline

      if (ear < closedThreshold) {
        sawClosed = true;
      } else if (ear > openThreshold && sawClosed) {
        // eye reopened after having been closed -> one blink
        sawClosed = false;
        blinkCount += 1;
        return { blinked: true, blinkCount, ear };
      }
      return { blinked: false, blinkCount, ear };
    },
    get count() {
      return blinkCount;
    },
    reset() {
      sawClosed = false;
      blinkCount = 0;
      maxEar = 0.0;
    },
  };
}

/**
 * Euclidean distance between two 128-d descriptors. Lower = more similar.
 * Accepts Float32Array or number[].
 */
export function euclideanDistance(a, b) {
  return faceapi.euclideanDistance(Array.from(a), Array.from(b));
}

/**
 * True if two descriptors are the same person within `threshold`.
 */
export function isMatch(a, b, threshold = MATCH_THRESHOLD) {
  return euclideanDistance(a, b) <= threshold;
}

/** Serialize a Float32Array descriptor to a plain number[] (for JSON). */
export function descriptorToArray(descriptor) {
  return Array.from(descriptor);
}

/** Rebuild a Float32Array from a plain number[]. */
export function arrayToDescriptor(arr) {
  return Float32Array.from(arr);
}
