import cv2
import numpy as np
import mediapipe as mp
import os
import zipfile
import json
import sys
import types
import importlib.util
from collections import deque, Counter
import tensorflow as tf
from tensorflow.keras.models import load_model
import time

"""
Real-time Sign Language Recognition for Top 41 Words (Keras High Precision).
- Uses the heavy .keras model for maximum accuracy.
- 159 features (Hands + Pose) with scale-invariant normalization.
- Vocab: Top 40 WLASL Words + 1 IDLE Class.
"""

# ==============================
# CONFIG
# ==============================
MODEL_PATH = "asl_tcn_top41.keras"
VOCAB_PATH = "top41_words.txt"

SEQ_LEN = 30
CONF_THRESHOLD = 0.85
MOTION_THRESHOLD = 0.005 
IDLE_INDEX = 40

# ==============================
# 1. SETUP
# ==============================
def resolve_model_path(path):
    """Support directory bundles and patch legacy Keras config for newer runtimes."""
    def _patch_keras_config(obj):
        if isinstance(obj, dict):
            patched = {}
            for k, v in obj.items():
                patched[k] = _patch_keras_config(v)

            # Older exports may point at internal module paths that moved.
            if patched.get("module") == "keras.src.engine.functional":
                patched["module"] = "keras.src.models.functional"

            # Keras 3 expects BatchNormalization axis to be an int.
            if patched.get("class_name") == "BatchNormalization":
                cfg = patched.get("config")
                if isinstance(cfg, dict) and isinstance(cfg.get("axis"), list) and len(cfg["axis"]) == 1:
                    cfg["axis"] = cfg["axis"][0]

            # Some legacy exports include trainable in layer constructor config,
            # which newer deserializers reject for a few layers.
            mod = patched.get("module")
            cfg = patched.get("config")
            if isinstance(mod, str) and mod.startswith("keras.layers") and isinstance(cfg, dict):
                cfg.pop("trainable", None)

            if patched.get("class_name") == "SpatialDropout1D" and isinstance(cfg, dict):
                cfg.pop("noise_shape", None)

            return patched
        if isinstance(obj, list):
            return [_patch_keras_config(x) for x in obj]
        return obj

    if os.path.isdir(path):
        packed_path = f"{path}_packed_v4.keras"
        needs_repack = (
            not os.path.exists(packed_path)
            or os.path.getmtime(packed_path) < os.path.getmtime(path)
        )
        if needs_repack:
            with zipfile.ZipFile(packed_path, "w", zipfile.ZIP_DEFLATED) as zf:
                for root, _, files in os.walk(path):
                    for fname in files:
                        fpath = os.path.join(root, fname)
                        arcname = os.path.relpath(fpath, path)
                        if arcname == "config.json":
                            with open(fpath, "r", encoding="utf-8") as cfg_file:
                                raw_cfg = json.load(cfg_file)
                            patched_cfg = _patch_keras_config(raw_cfg)
                            zf.writestr(arcname, json.dumps(patched_cfg, separators=(",", ":")))
                        else:
                            zf.write(fpath, arcname)
        return packed_path
    return path

def ensure_keras_module_aliases():
    """Bridge internal Keras module path changes across major versions."""
    has_engine = importlib.util.find_spec("keras.src.engine.functional") is not None
    has_models = importlib.util.find_spec("keras.src.models.functional") is not None

    if has_models and not has_engine:
        import keras.src.models.functional as functional_mod
        engine_pkg = types.ModuleType("keras.src.engine")
        sys.modules["keras.src.engine"] = engine_pkg
        sys.modules["keras.src.engine.functional"] = functional_mod
    elif has_engine and not has_models:
        import keras.src.engine.functional as functional_mod
        models_pkg = types.ModuleType("keras.src.models")
        sys.modules["keras.src.models"] = models_pkg
        sys.modules["keras.src.models.functional"] = functional_mod

print(f"Loading Top 41 Keras model from {MODEL_PATH}...")
try:
    if not os.path.exists(MODEL_PATH):
        print(f"\u26a0 Model file {MODEL_PATH} not found yet. Training might still be running...")
        # We will keep trying to load in the loop if needed, but for now we exit if not found
        exit()
    ensure_keras_module_aliases()
    model = load_model(resolve_model_path(MODEL_PATH), compile=False)
    print(f"\u2713 Top 41 model loaded successfully!")
except Exception as e:
    print(f"\u274c Failed to load model: {e}")
    exit()

# Load Vocabulary
try:
    with open(VOCAB_PATH, "r") as f:
        words = [w.strip() for w in f]
except:
    print(f"\u26a0 {VOCAB_PATH} not found. Using generic list.")
    words = [f"Class_{i}" for i in range(41)]

# MediaPipe
mp_holistic = mp.solutions.holistic
holistic = mp_holistic.Holistic(
    static_image_mode=False,
    model_complexity=1,
    min_detection_confidence=0.5,
    min_tracking_confidence=0.5
)

# Buffers
sequence = deque(maxlen=SEQ_LEN)
pred_buffer = deque(maxlen=5)
previous_raw = None

# ==============================
# 2. NORMALIZATION
# ==============================
def normalize_hand(hand):
    if np.count_nonzero(hand) == 0:
        return hand
    wrist = hand[0]
    hand = hand - wrist
    max_dist = np.max(np.linalg.norm(hand, axis=1))
    if max_dist > 0:
        hand = hand / max_dist
    return hand

def normalize_holistic(frame_landmarks):
    frame = np.array(frame_landmarks)
    hand1 = frame[0:63].reshape(21, 3)
    hand2 = frame[63:126].reshape(21, 3)
    pose  = frame[126:159].reshape(11, 3)

    center = (pose[1] + pose[2]) / 2.0
    shoulder_width = np.linalg.norm(pose[1] - pose[2])
    scale_factor = 1.0 / shoulder_width if shoulder_width > 0.01 else 1.0

    normalized = np.zeros(159)
    normalized[0:63]   = normalize_hand(hand1).flatten()
    normalized[63:126] = normalize_hand(hand2).flatten()

    if np.count_nonzero(hand1) > 0:
        normalized[126:129] = (hand1[0] - center) * scale_factor
    if np.count_nonzero(hand2) > 0:
        normalized[129:132] = (hand2[0] - center) * scale_factor

    normalized[132:135] = (pose[0] - center) * scale_factor
    normalized[135:138] = (pose[3] - center) * scale_factor
    normalized[138:141] = (pose[4] - center) * scale_factor

    return normalized

# ==============================
# 3. UTILS
# ==============================
def detect_motion(current_raw, previous_raw):
    if current_raw is None or previous_raw is None:
        return True
    current = np.array(current_raw).reshape(-1, 3)
    previous = np.array(previous_raw).reshape(-1, 3)
    move_indices = [0, 21, 45, 46] 
    dist = np.linalg.norm(current[move_indices] - previous[move_indices])
    return dist > MOTION_THRESHOLD

def extract_holistic_159(results):
    lh = results.left_hand_landmarks
    rh = results.right_hand_landmarks
    pose = results.pose_landmarks
    if not pose: return None

    lh_coords = []
    for i in range(21):
        if lh: lh_coords.extend([lh.landmark[i].x, lh.landmark[i].y, lh.landmark[i].z])
        else: lh_coords.extend([0.0, 0.0, 0.0])

    rh_coords = []
    for i in range(21):
        if rh: rh_coords.extend([rh.landmark[i].x, rh.landmark[i].y, rh.landmark[i].z])
        else: rh_coords.extend([0.0, 0.0, 0.0])

    pose_indices = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26]
    pose_coords = []
    for idx in pose_indices:
        lm = pose.landmark[idx]
        pose_coords.extend([lm.x, lm.y, lm.z])
    
    return np.array(lh_coords + rh_coords + pose_coords, dtype=np.float32)

# ==============================
# 4. MAIN LOOP
# ==============================
cap = cv2.VideoCapture(0)
print("Starting Top 41 Recognition... Press 'q' to quit.")
frame_times = deque(maxlen=30)

while cap.isOpened():
    t_start = time.time()
    ret, frame = cap.read()
    if not ret: break
    
    frame = cv2.flip(frame, 1)
    results = holistic.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
    
    frame_landmarks = extract_holistic_159(results)
    motion_detected = detect_motion(frame_landmarks, previous_raw)
    previous_raw = frame_landmarks.copy() if frame_landmarks is not None else None
    
    display_text = "READY (41 WORDS)..."
    confidence_text = ""
    box_color = (200, 200, 200)
    
    if frame_landmarks is not None:
        normalized = normalize_holistic(frame_landmarks)
        sequence.append(normalized)
        
        if len(sequence) == SEQ_LEN:
            has_hands = results.left_hand_landmarks or results.right_hand_landmarks
            
            if has_hands or motion_detected:
                res = model.predict(np.expand_dims(sequence, axis=0), verbose=0)[0]
                idx = np.argmax(res)
                conf = res[idx]
                
                if idx == IDLE_INDEX:
                    display_text = "---"
                    box_color = (100, 100, 100)
                elif conf >= CONF_THRESHOLD:
                    pred_buffer.append(idx)
                    if len(pred_buffer) >= 3:
                        stable_idx = Counter(pred_buffer).most_common(1)[0][0]
                        display_text = words[stable_idx].upper()
                        confidence_text = f"{conf*100:.1f}%"
                        box_color = (0, 255, 0)
                        print(f"Top 41 Prediction: {display_text} ({confidence_text})")
                else:
                    display_text = "LISTENING..."
                    box_color = (0, 255, 255)
            else:
                display_text = "STILL"
                box_color = (150, 150, 150)

    # UI
    h, w, _ = frame.shape
    cv2.rectangle(frame, (10, 10), (w-10, 100), box_color, 2)
    cv2.putText(frame, display_text, (30, 70), cv2.FONT_HERSHEY_SIMPLEX, 1.5, box_color, 3)
    if confidence_text:
        cv2.putText(frame, confidence_text, (w-150, 70), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
    
    fps = len(frame_times) / sum(frame_times) if frame_times else 0
    frame_times.append(time.time() - t_start)
    cv2.putText(frame, f"FPS: {fps:.1f}", (w-100, h-20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
    cv2.putText(frame, "TOP 41 PRECISION MODE", (20, h-20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1)

    cv2.imshow("ASL Recognition (Top 41)", frame)
    if cv2.waitKey(1) & 0xFF == ord('q'): break

cap.release()
cv2.destroyAllWindows()
holistic.close()
