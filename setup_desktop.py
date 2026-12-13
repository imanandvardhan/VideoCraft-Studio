"""Install and launch the local editor from a clean source checkout."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys

from video_engine import media_tool


ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
REQUIREMENTS = ROOT / "requirements.txt"


def setup():
    if sys.version_info < (3, 11):
        raise SystemExit("Install Python 3.11 or newer. Python 3.12 x64 is recommended on Windows.")

    missing = [name for name in ("ffmpeg", "ffprobe") if not media_tool(name)]
    if missing:
        raise SystemExit("Missing " + ", ".join(missing) + ". Install FFmpeg as described in README.md.")

    python = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.is_file():
        print("Creating a private Python environment in .venv", flush=True)
        subprocess.run([sys.executable, "-m", "venv", str(VENV)], cwd=ROOT, check=True)

    fingerprint = hashlib.sha256(REQUIREMENTS.read_bytes()).hexdigest()
    stamp = VENV / ".requirements-sha256"
    if not stamp.is_file() or stamp.read_text(encoding="ascii") != fingerprint:
        print("Installing desktop dependencies", flush=True)
        subprocess.run([str(python), "-m", "pip", "install", "-r", str(REQUIREMENTS)], cwd=ROOT, check=True)
        stamp.write_text(fingerprint, encoding="ascii")

    os.environ.setdefault("HF_HOME", str(ROOT / ".cache" / "huggingface"))
    print("Checking local speech and image models", flush=True)
    subprocess.run([str(python), "setup_models.py", "--with-whisper"], cwd=ROOT, check=True)
    return python


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--setup-only", action="store_true", help="Install dependencies and models without opening the editor.")
    parser.add_argument("--no-browser", action="store_true", help="Print the local URL instead of opening a browser.")
    args = parser.parse_args()
    try:
        python = setup()
        if not args.setup_only:
            launch = ["launch_local.py"]
            if args.no_browser:
                launch.append("--no-browser")
            subprocess.run([str(python), *launch], cwd=ROOT, check=True)
    except subprocess.CalledProcessError as error:
        raise SystemExit(f"VideoCraft setup or startup failed (exit {error.returncode}). Review the message above.") from None
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
