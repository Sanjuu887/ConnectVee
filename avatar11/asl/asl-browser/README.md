# ASL Browser Inference (Top 41)

This browser app reproduces the Python real-time pipeline in JavaScript:
- MediaPipe Holistic landmarks
- 159-dim feature extraction (hands + pose subset)
- Same normalization logic
- Sequence buffer length 30
- Motion gate threshold 0.005
- Confidence threshold 0.85
- IDLE class filtering
- Majority-vote stabilization over last 5 predictions
- Overlay prediction + confidence + FPS

## Files

- `index.html`: video, canvas overlay, HUD UI
- `style.css`: UI styling
- `main.js`: full real-time inference pipeline
- `model/labels.txt`: class labels
- `convert_model_to_tfjs.py`: `.keras` -> TFJS conversion utility

## 1) Convert model to TensorFlow.js

From project root (`hi`), use your Python env that has TensorFlow + Keras installed:

```powershell
Set-Location .\asl-browser
python .\convert_model_to_tfjs.py --keras_model ..\asl_tcn_top41.keras --output_dir .\model
```

Expected outputs in `model/`:
- `model.json`
- `weights.bin`
- `labels.txt` (already included)

If `python` does not have required packages:

```powershell
python -m pip install tensorflow==2.15.0 keras==2.15.0 tensorflowjs --no-deps
```

## 2) Start a local web server

Use any static server from `asl-browser` directory:

```powershell
python -m http.server 8080
```

Then open:

- `http://localhost:8080`

## 3) Runtime behavior (matches Python)

- Default: `READY (41 WORDS)...`
- Below threshold: `LISTENING...`
- IDLE class: `---`
- No motion / no hand activity during inference gate: `STILL`
- Accepted prediction: `WORD` + confidence percentage

## Notes

- Webcam uses `getUserMedia`.
- Holistic JS uses model complexity 1 and 0.5 detection/tracking thresholds.
- Inference uses TensorFlow.js layers model (`tf.loadLayersModel`).
- Inference path is async and tensor allocation is wrapped in `tf.tidy`.
