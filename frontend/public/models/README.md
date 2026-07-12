# face-api.js model weights

Drop the model weight files here. They are **not** committed (see root
`.gitignore`) — download them once into this folder.

## What to download

This project uses three model sets:

| Model                | Files                                                                 |
| -------------------- | --------------------------------------------------------------------- |
| Tiny Face Detector   | `tiny_face_detector_model-weights_manifest.json`, `tiny_face_detector_model.bin`  |
| Face Landmark 68     | `face_landmark_68_model-weights_manifest.json`, `face_landmark_68_model.bin`    |
| Face Recognition     | `face_recognition_model-weights_manifest.json`, `face_recognition_model.bin` |

## Where to get them

Download from the `@vladmandic/face-api` model repo:

- https://github.com/vladmandic/face-api/tree/master/model

### Quick download (from repo root)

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
```

After downloading, the app loads them from `/models` (configured in
`src/services/faceService.js`).

