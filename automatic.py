import hashlib
import json
import logging
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

from video_engine import media_tool

ROOT = Path(__file__).resolve().parent
if getattr(sys, "frozen", False):
    DATA_ROOT = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "VideoCraft Studio"
else:
    DATA_ROOT = ROOT
CACHE = DATA_ROOT / "uploads" / "studio"
CACHE.mkdir(parents=True, exist_ok=True)


def write_json(path, data):
    temp = path.with_suffix(f".{uuid4().hex}.tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    try:
        # Windows may hold a read handle briefly while refreshing Recent projects.
        for attempt in range(5):
            try:
                os.replace(temp, path)
                return
            except PermissionError:
                if attempt == 4:
                    raise
                time.sleep(0.025 * (attempt + 1))
    finally:
        temp.unlink(missing_ok=True)


def transcribe(audio):
    with open(audio, "rb") as source:
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    cache = CACHE / f"speech_{digest}.json"
    if cache.exists():
        return json.loads(cache.read_text(encoding="utf-8"))
    try:
        sys.path.append(str(ROOT / "env/voice"))
        from faster_whisper import WhisperModel
        local = ROOT / "env/model"
        model = WhisperModel(str(local) if (local / "model.bin").is_file() else "base",
                             device="cpu", compute_type="int8")
        import numpy as np
        raw = subprocess.check_output([media_tool("ffmpeg"), "-v", "error", "-i", audio,
                                       "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"])
        segments, _ = model.transcribe(np.frombuffer(raw, dtype="<f4"), beam_size=1, word_timestamps=True,
                                       condition_on_previous_text=False, vad_filter=True)
        words = [[w.start, w.end, w.word.strip()] for s in segments for w in s.words if w.word.strip()]
        if words:
            write_json(cache, words)
        return words
    except Exception:
        logging.exception("Whisper unavailable. Using pause timing.")
        return []


def waveform(audio):
    import numpy as np
    raw = subprocess.check_output([media_tool("ffmpeg"), "-v", "error", "-i", audio,
                                   "-vn", "-ac", "1", "-ar", "4000", "-f", "s16le", "-"])
    samples = np.frombuffer(raw, dtype="<i2").astype(float)
    return [round(float(np.sqrt(np.mean(chunk**2))) / 32768, 4)
            for chunk in np.array_split(samples, min(1600, len(samples)))]


def inspect_images(paths):
    if str(ROOT / "env/vision") not in sys.path:
        sys.path.insert(0, str(ROOT / "env/vision"))
    import cv2
    import numpy as np
    detector = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    seen, numbers, notes, features = {}, set(), [], {}
    for path in paths:
        name = Path(path).name
        prefix = re.match(r"\d+", name)
        if prefix:
            number = int(prefix.group())
            if number in numbers:
                notes.append(f"Repeated scene number {number}")
            numbers.add(number)
        raw = np.fromfile(path, dtype=np.uint8)
        digest = hashlib.sha256(raw).digest()
        if digest in seen:
            notes.append(f"Duplicate images: {name} and {seen[digest]}")
        seen[digest] = name
        image = cv2.imdecode(raw, cv2.IMREAD_REDUCED_GRAYSCALE_4) if raw.size else None
        if image is None:
            from video_engine import AudioAnalysisError
            raise AudioAnalysisError(f"Unreadable image: {name}")
        h, w = image.shape
        thumb = cv2.resize(image, (320, max(1, int(320*h/w))))
        faces = detector.detectMultiScale(thumb, 1.15, 5)
        focus = 0.5
        if len(faces):
            x, _, size, _ = max(faces, key=lambda face: face[2])
            focus = round((x+size/2)/320, 3)
        features[path] = (focus, len(faces), float(thumb.mean()), w/h)
    for left, right in zip(sorted(numbers), sorted(numbers)[1:]):
        if right > left+1:
            notes.append(f"Missing scene numbers {left+1} to {right-1}")
    return features, notes


def arrange(images, duration, pauses, script, words, minimum, maximum):
    count = len(images)
    total = round(duration*1000)
    low = min(round(minimum*1000), total//count)
    high = max(round(maximum*1000), -(-total//count))
    boundaries = [(round(mid*1000), min(length, 1)) for _, _, mid, length in pauses]
    boundaries.extend((round(end*1000), 0.35 if re.search(r"[।.!?]$", text) else 0)
                      for _, end, text in words)
    cuts = [0]
    for index in range(1, count):
        remaining = count-index
        earliest = max(cuts[-1]+low, total-remaining*high)
        latest = min(cuts[-1]+high, total-remaining*low)
        target = round(total*index/count)
        choices = [(abs(t-target)-bonus*750, t) for t, bonus in boundaries
                   if earliest <= t <= latest and abs(t-target) <= total/count*0.38]
        cuts.append(min(choices)[1] if choices else max(earliest, min(target, latest)))
    cuts.append(total)
    tokens = script.split()
    lines = [line.strip() for line in script.splitlines() if line.strip()]
    result = []
    for i, path in enumerate(images):
        start, end = cuts[i]/1000, cuts[i+1]/1000
        spoken = [w for w in words if start <= (w[0]+w[1])/2 < end]
        if len(lines) == count:
            line = lines[i]
        elif tokens:
            line = " ".join(tokens[round(start/duration*len(tokens)):round(end/duration*len(tokens))])
        else:
            line = " ".join(w[2] for w in spoken)
        result.append(dict(id=i, image_path=path, image_name=Path(path).name, start=start, end=end,
                           duration=round(end-start, 3), script_line=line, words=[] if tokens else spoken,
                           motion="zoom_in" if i%2 == 0 else "zoom_out", transition="cut"))
    return result


def captions(timeline):
    for scene in timeline:
        words = scene.get("words")
        if not words:
            tokens = scene["script_line"].split()
            if not tokens:
                continue
            step = scene["duration"]/len(tokens)
            words = [(scene["start"]+i*step, scene["start"]+(i+1)*step, token)
                     for i, token in enumerate(tokens)]
        for index in range(0, len(words), 6):
            group = words[index:index+6]
            yield group[0][0], group[-1][1], " ".join(w[2] for w in group)


def srt(timeline):
    def stamp(seconds):
        minutes, ms = divmod(round(seconds*1000), 60000)
        return f"{minutes//60:02}:{minutes%60:02}:{ms//1000:02},{ms%1000:03}"
    return "".join(f"{i}\n{stamp(start)} --> {stamp(end)}\n{text}\n\n"
                   for i, (start, end, text) in enumerate(captions(timeline), 1))
