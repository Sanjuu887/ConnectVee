# ASL Top-41 Real-Time Recognition (Python + Browser)

This repository contains a real-time American Sign Language (ASL) word recognizer for **41 classes**:
- 40 word classes
- 1 `IDLE` class

It provides two inference targets:
- **Python desktop inference** using OpenCV + MediaPipe + TensorFlow/Keras
- **Browser inference** using MediaPipe JS + TensorFlow.js

The core model is a Temporal Convolutional Network (TCN)-style Keras model that consumes a sequence of normalized landmarks.

## 1) What is in this folder

```text
asl/
  realtime_tcn_top41.py
  requirements.txt
  top41_words.txt
  asl_tcn_top41.keras/                  # Keras model directory format (source model)
    config.json
    metadata.json
    model.weights.h5
    model.weights.fixed.h5
  asl_tcn_top41.keras_packed_v4.keras   # Packed/patched archive used by Python loader
  asl_tcn_top41.keras_packed_for_tfjs.keras # Packed/patched archive used for TFJS conversion

  asl-browser/
    index.html
    style.css
    main.js
    convert_model_to_tfjs.py
    model/
      model.json
      weights.bin
      labels.txt
    README.md
```

## 2) End-to-end process

### Training/exported model artifact
The trained model is stored in `asl_tcn_top41.keras/` as a directory-style Keras export.

### Compatibility patch and packing step
Both Python runtime and TFJS conversion include logic to patch legacy Keras config fields and package the directory into a single `.keras` archive when needed.

Why this exists:
- old/new internal module path differences (`keras.src.engine.functional` vs `keras.src.models.functional`)
- `BatchNormalization.axis` may be exported as a single-item list and needs normalization
- some layer config fields (`trainable`, `noise_shape`) can break deserialization in newer runtimes

### Runtime target A: Python
`realtime_tcn_top41.py`:
1. loads model + labels
2. captures webcam frames
3. runs MediaPipe Holistic
4. extracts 159 features per frame
5. normalizes landmarks
6. stores a rolling sequence of 30 frames
7. runs model inference when sequence is full
8. applies thresholds + majority vote smoothing
9. displays prediction/confidence/FPS

### Runtime target B: Browser
`asl-browser/main.js` does the same pipeline in JavaScript:
1. loads TFJS model and labels
2. starts webcam and MediaPipe Holistic
3. computes the same 159-D features + normalization
4. maintains a 30-frame buffer
5. predicts with TFJS model
6. applies confidence threshold + `IDLE` handling + majority vote
7. overlays prediction and landmarks on canvas

## 3) How inference works internally

### Input representation (159 features per frame)
Per frame, the system creates this vector:
- left hand: 21 landmarks x 3 = 63
- right hand: 21 landmarks x 3 = 63
- selected body pose points: 11 landmarks x 3 = 33
- total = 63 + 63 + 33 = 159

### Sequence model input
The model input shape is:
- `(batch, 30, 159)`

That means one prediction is based on the latest **30 frames** of motion/pose history.

### Normalization
Normalization aims to reduce sensitivity to camera distance and signer position:
- each hand is normalized relative to wrist and hand scale
- body-referenced features use shoulder-center and shoulder-width scaling

### Motion gating
A small movement check runs between consecutive frames using selected landmark indices.
- if there is no hand activity and no significant motion, output can stay in `STILL`

### Decision logic
After raw softmax probabilities:
- if top class is `IDLE` -> display `---`
- else if confidence >= `0.85` -> candidate accepted
- else -> display `LISTENING...`

To reduce flicker, accepted class indices are stabilized via majority vote over recent predictions.

## 4) Class labels

Labels are in:
- root Python path: `top41_words.txt`
- browser path: `asl-browser/model/labels.txt`

Current classes include words like `drink`, `go`, `help`, ... and `IDLE` as the final class.

## 5) Setup and run (Python)

## Prerequisites
- Windows with webcam
- Python 3.10+ recommended
- virtual environment recommended

## Install
From repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

## Run real-time recognizer

```powershell
python .\realtime_tcn_top41.py
```

Press `q` to quit.

## 6) Setup and run (Browser)

### A) Convert Keras model to TFJS format (if needed)
From root:

```powershell
Set-Location .\asl-browser
python .\convert_model_to_tfjs.py --keras_model ..\asl_tcn_top41.keras --output_dir .\model
```

Expected output files:
- `asl-browser/model/model.json`
- `asl-browser/model/weights.bin`
- `asl-browser/model/labels.txt`

### B) Start static server
From `asl-browser`:

```powershell
python -m http.server 8080
```

Open:
- `http://localhost:8080`

## 7) Important parameters you can tune

In Python (`realtime_tcn_top41.py`) and Browser (`asl-browser/main.js`), key values are aligned:
- `SEQ_LEN = 30`
- `CONF_THRESHOLD = 0.85`
- `MOTION_THRESHOLD = 0.005`
- `IDLE_INDEX = 40`

Tuning tips:
- lower confidence threshold -> more sensitive but more false positives
- higher confidence threshold -> more stable but less responsive
- larger sequence length -> more temporal context but higher latency

## 8) Known compatibility notes

This project intentionally contains model-loading patches for Keras version compatibility.
If model loading fails, verify:
- TensorFlow/Keras versions (2.15.x recommended for this export lineage)
- that packed `.keras` artifacts are regenerated when source directory changes
- browser cache is cleared after updating `model.json`/weights

## 9) Troubleshooting quick checks

- Webcam not opening:
  - ensure camera permissions are granted
  - close other apps using camera

- Python model load error:
  - confirm `asl_tcn_top41.keras/` exists in repo root
  - rerun with same working directory as script

- Browser model not loading:
  - serve via local HTTP server (do not open HTML directly from file system)
  - verify `asl-browser/model/model.json` and `weights.bin` exist

- Predictions unstable:
  - increase `CONF_THRESHOLD`
  - improve lighting and keep upper body/hands visible

## 10) Which file does what

- `realtime_tcn_top41.py`: Python real-time inference pipeline
- `top41_words.txt`: label mapping for Python
- `asl-browser/convert_model_to_tfjs.py`: Keras -> TFJS conversion + compatibility patching
- `asl-browser/main.js`: browser real-time inference pipeline
- `asl-browser/index.html`: UI shell and script loading
- `asl-browser/style.css`: browser app styling
- `asl-browser/model/*`: TFJS runtime model assets

---

If you want, this README can also be extended with:
- architecture diagram (data flow block diagram)
- performance benchmarking section (FPS by backend)
- deployment section (host browser app on LAN/cloud)
