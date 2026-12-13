"""Install the local image models and optionally prefetch Whisper."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
from urllib.request import urlopen
from uuid import uuid4

DIRECTORY = Path(__file__).resolve().parent / "env"
MULTILINGUAL = "sentence-transformers/clip-ViT-B-32-multilingual-v1/resolve/main/"
FILES = {
    "depth.onnx": ("Xenova/depth-anything-small-hf/resolve/main/onnx/model_quantized.onnx",
                   "e4e2ffe9b0396ebd4a0c09b855762b186aab338e79f76531b09777aafc91db84"),
    "vision.onnx": ("Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_quantized.onnx",
                    "583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299"),
    "multi.onnx": (MULTILINGUAL + "onnx/model_quint8_avx2.onnx",
                   "fbc8fbeaa5237d96bd1bf430057c70d34de8334a463e933a5faa305f6caeed9c"),
    "multi.json": (MULTILINGUAL + "tokenizer.json",
                   "5b4e1a8171c81dfd666ae40265b9530c6e0b3d53923fe8ac493dcc84229adf81"),
    "projection.bin": (MULTILINGUAL + "2_Dense/model.safetensors",
                       "d12568dc7300970a4d3dbb49068ad16cd89b99840b74b026f8e48071e9414f74"),
}


def checksum(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def install():
    DIRECTORY.mkdir(exist_ok=True)
    for filename, (url, expected) in FILES.items():
        path = DIRECTORY / filename
        if path.exists() and checksum(path) == expected:
            continue
        print("Downloading", filename, flush=True)
        temp = DIRECTORY / (uuid4().hex + ".part")
        try:
            with urlopen("https://huggingface.co/" + url, timeout=600) as source, temp.open("wb") as target:
                shutil.copyfileobj(source, target)
            if checksum(temp) != expected:
                raise ValueError(f"Model checksum mismatch for {filename}")
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def install_whisper():
    directory = DIRECTORY / "model"
    required = ("config.json", "model.bin", "tokenizer.json", "vocabulary.txt")
    if all((directory / name).is_file() and (directory / name).stat().st_size for name in required):
        return

    from faster_whisper.utils import download_model

    print("Downloading the multilingual Whisper base model", flush=True)
    download_model("base", output_dir=str(directory))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--with-whisper", action="store_true")
    args = parser.parse_args()
    install()
    if args.with_whisper:
        install_whisper()
