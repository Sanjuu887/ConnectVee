import argparse
import importlib.util
import json
import os
import shutil
import sys
import types
import zipfile

import tensorflow as tf
from tensorflow.keras.models import load_model


def inject_tensorflowjs_optional_stubs():
    """Avoid hard import failures for converter features we do not use here."""
    for module_name in ("tensorflow_hub", "tensorflow_decision_forests"):
        if module_name not in sys.modules:
            sys.modules[module_name] = types.ModuleType(module_name)

    # tensorflowjs package imports optional converters at module import time.
    # We only use save_keras_model, so provide lightweight stubs for others.
    tf_saved_stub_name = "tensorflowjs.converters.tf_saved_model_conversion_v2"
    if tf_saved_stub_name not in sys.modules:
        tf_saved_stub = types.ModuleType(tf_saved_stub_name)

        def _unsupported_saved_model(*_args, **_kwargs):
            raise RuntimeError("SavedModel conversion is not enabled in this utility.")

        tf_saved_stub.convert_tf_saved_model = _unsupported_saved_model
        sys.modules[tf_saved_stub_name] = tf_saved_stub

    jax_stub_name = "tensorflowjs.converters.jax_conversion"
    if jax_stub_name not in sys.modules:
        jax_stub = types.ModuleType(jax_stub_name)

        def _unsupported_jax(*_args, **_kwargs):
            raise RuntimeError("JAX conversion is not enabled in this utility.")

        jax_stub.convert_jax = _unsupported_jax
        sys.modules[jax_stub_name] = jax_stub


def ensure_keras_module_aliases():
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


def patch_keras_config(obj):
    if isinstance(obj, dict):
        patched = {k: patch_keras_config(v) for k, v in obj.items()}

        if patched.get("module") == "keras.src.engine.functional":
            patched["module"] = "keras.src.models.functional"

        if patched.get("class_name") == "BatchNormalization":
            cfg = patched.get("config")
            if isinstance(cfg, dict) and isinstance(cfg.get("axis"), list) and len(cfg["axis"]) == 1:
                cfg["axis"] = cfg["axis"][0]

        mod = patched.get("module")
        cfg = patched.get("config")
        if isinstance(mod, str) and mod.startswith("keras.layers") and isinstance(cfg, dict):
            cfg.pop("trainable", None)

        if patched.get("class_name") == "SpatialDropout1D" and isinstance(cfg, dict):
            cfg.pop("noise_shape", None)

        return patched

    if isinstance(obj, list):
        return [patch_keras_config(x) for x in obj]

    return obj


def resolve_model_path(path):
    if os.path.isdir(path):
        packed_path = f"{path}_packed_for_tfjs.keras"
        needs_repack = (not os.path.exists(packed_path)) or (
            os.path.getmtime(packed_path) < os.path.getmtime(path)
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
                            patched_cfg = patch_keras_config(raw_cfg)
                            zf.writestr(arcname, json.dumps(patched_cfg, separators=(",", ":")))
                        else:
                            zf.write(fpath, arcname)
        return packed_path

    return path


def enforce_weights_bin_name(model_dir):
    model_json_path = os.path.join(model_dir, "model.json")
    with open(model_json_path, "r", encoding="utf-8") as f:
        model_json = json.load(f)

    manifests = model_json.get("weightsManifest", [])
    if not manifests:
        raise RuntimeError("No weightsManifest found in model.json")

    shard_paths = manifests[0].get("paths", [])
    if len(shard_paths) != 1:
        raise RuntimeError(
            "Expected exactly one shard for this model. Conversion produced multiple shards."
        )

    old_name = shard_paths[0]
    old_path = os.path.join(model_dir, old_name)
    new_name = "weights.bin"
    new_path = os.path.join(model_dir, new_name)

    if old_name != new_name:
        if os.path.exists(new_path):
            os.remove(new_path)
        shutil.move(old_path, new_path)
        manifests[0]["paths"] = [new_name]

        with open(model_json_path, "w", encoding="utf-8") as f:
            json.dump(model_json, f, separators=(",", ":"))


def main():
    parser = argparse.ArgumentParser(description="Convert Keras ASL model to TFJS format.")
    parser.add_argument("--keras_model", default="../asl_tcn_top41.keras", help="Path to .keras file/folder")
    parser.add_argument("--output_dir", default="./model", help="TFJS output directory")
    args = parser.parse_args()

    os.makedirs(args.output_dir, exist_ok=True)

    ensure_keras_module_aliases()
    keras_model_path = resolve_model_path(args.keras_model)
    model = load_model(keras_model_path, compile=False)

    try:
        inject_tensorflowjs_optional_stubs()
        import tensorflowjs as tfjs
    except ImportError as exc:
        raise RuntimeError(
            "tensorflowjs is not installed. Install it with: pip install tensorflowjs"
        ) from exc

    tfjs.converters.save_keras_model(model, args.output_dir)
    enforce_weights_bin_name(args.output_dir)

    print(f"TFJS model saved to: {args.output_dir}")


if __name__ == "__main__":
    main()
