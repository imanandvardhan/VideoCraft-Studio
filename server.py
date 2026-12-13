from branding import Watermark
from cinema import cv2
import numpy as np
from typing import Literal
from pydantic import Field
from cinema import auto_match, choose_music, rank_images, soundtrack
import hashlib
import json
from pathlib import Path
from copy import deepcopy
from threading import Event, Lock
from fastapi.responses import Response
from automatic import CACHE, DATA_ROOT, write_json, transcribe, inspect_images, waveform, srt
import os
import sys
import shutil
import re
import time
from typing import List, Optional
from uuid import uuid4
from fastapi import FastAPI, UploadFile, File, Form, BackgroundTasks, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from video_engine import AudioAnalysisError, VideoEngine, media_tool

app = FastAPI(title="VideoCraft Studio", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Static directory from bundle or source
if getattr(sys, 'frozen', False) and hasattr(sys, '_MEIPASS'):
    BASE_DIR = sys._MEIPASS
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))

STATIC_DIR = os.path.join(BASE_DIR, "static")

UPLOADS_DIR = os.path.join(DATA_ROOT, "uploads")
OUTPUTS_DIR = os.path.join(DATA_ROOT, "outputs")
TEMP_DIR = os.path.join(DATA_ROOT, "temp_render")

os.makedirs(STATIC_DIR, exist_ok=True)
os.makedirs(UPLOADS_DIR, exist_ok=True)
os.makedirs(OUTPUTS_DIR, exist_ok=True)
os.makedirs(TEMP_DIR, exist_ok=True)

engine = VideoEngine(temp_dir=TEMP_DIR, output_dir=OUTPUTS_DIR)

@app.exception_handler(AudioAnalysisError)
async def audio_analysis_error(_request, exc):
    return JSONResponse(status_code=exc.status_code, content={"detail": str(exc)})

# Project State: starts completely empty by default (No auto-selection)
project_state = {
    "images": [],
    "audio_path": None,
    "transcript": "",
    "audio_duration": 0.0,
    "timeline": []
}

active_file = CACHE / "current.json"
render_lock = Lock()
cancel = Event()


project_lock = Lock()


def save_project():
    key = project_state.setdefault("key", uuid4().hex)
    with project_lock:
        if (CACHE / f"deleted_{key}.json").exists():
            raise HTTPException(409, "This project was deleted. Please refresh.")
        write_json(CACHE / f"project_{key}.json", project_state)
        write_json(active_file, key)


def restore(key):
    if len(key) != 32 or not key.isalnum():
        raise HTTPException(400, "Invalid project")
    path = CACHE / f"project_{key}.json"
    if not path.is_file():
        raise HTTPException(404, "Project missing")
    data = json.loads(path.read_text(encoding="utf-8"))
    if not all(os.path.isfile(p) for p in [data["audio_path"], *data["images"]]):
        raise HTTPException(400, "Project media moved. Restore the original files to reopen.")
    project_state.clear()
    project_state.update(data)


if active_file.exists():
    try:
        restore(json.loads(active_file.read_text()))
    except (ValueError, OSError, HTTPException):
        pass


@app.get("/api/projects")
def projects():
    with project_lock:
        paths = sorted(CACHE.glob("project_*.json"), key=lambda p: -p.stat().st_mtime)
        return [{"id": path.stem[8:], "name": json.loads(path.read_text(encoding="utf-8"))["name"]}
                for path in paths]


@app.delete("/api/projects/{key}")
def delete_project(key: str):
    if not re.fullmatch("[a-f0-9]{32}", key):
        raise HTTPException(400, "Invalid project")
    with project_lock:
        current = project_state.get("key") == key
        if current and render_lock.locked():
            raise HTTPException(409, "Wait for export to finish before deleting this project.")
        path = CACHE / f"project_{key}.json"
        if not path.is_file():
            raise HTTPException(404, "Project already removed.")
        # Keep the media shared by other edits and move only this saved timeline.
        path.replace(CACHE / f"deleted_{key}.json")
        if current:
            if active_file.exists() and json.loads(active_file.read_text()) == key:
                active_file.unlink(missing_ok=True)
            project_state.clear()
            project_state.update(images=[], audio_path=None, transcript="", audio_duration=0, timeline=[])
    return {"success": True, "current": current}


@app.post("/api/projects/open/{key}")
def reopen(key: str):
    with project_lock:
        restore(key)
        write_json(active_file, key)
    return {"success": True}


@app.post("/api/projects/copy")
def copy_project(name: str):
    if not project_state["timeline"]:
        raise HTTPException(400, "Open a project first")
    project_state.update(key=uuid4().hex, name=name[:100])
    save_project()
    return {"success": True}


@app.get("/api/captions.srt")
def subtitles():
    return Response(srt(project_state["timeline"]), media_type="application/x-subrip",
                    headers={"Content-Disposition": "attachment; filename=captions.srt"})


render_job = {
    "status": "idle",
    "progress": 0,
    "message": "Ready",
    "output_video": None,
    "logs": []
}

def log_msg(msg: str):
    render_job["logs"].append(f"[{time.strftime('%H:%M:%S')}] {msg}")
    render_job["message"] = msg
    if len(render_job["logs"]) > 100:
        render_job["logs"].pop(0)

@app.get("/api/state")
def get_state():
    return {
        "engine_ready": all(media_tool(tool) for tool in ("ffmpeg", "ffprobe")),
        "mix": project_state.get("mix", {}),
        "studio": project_state.get("studio", {}), "key": project_state.get("key"),
        "audio_loaded": project_state["audio_path"] is not None,
        "audio_name": os.path.basename(project_state["audio_path"]) if project_state["audio_path"] else None,
        "audio_duration": project_state["audio_duration"],
        "images_count": len(project_state["images"]),
        "has_transcript": bool(project_state["transcript"]),
        "timeline_count": len(project_state["timeline"]),
        "render_job": render_job
    }

@app.post("/api/reset")
def reset_project():
    active_file.unlink(missing_ok=True)
    project_state.clear()
    project_state["images"] = []
    project_state["audio_path"] = None
    project_state["transcript"] = ""
    project_state["audio_duration"] = 0.0
    project_state["timeline"] = []
    render_job["status"] = "idle"
    render_job["progress"] = 0
    render_job["message"] = "Ready"
    render_job["output_video"] = None
    render_job["logs"] = []
    return {"success": True, "message": "Project reset. Ready for new files."}

class AnalyzePathRequest(BaseModel):
    minimum: float = 2
    maximum: float = 9
    style: str = "auto"
    speech: bool = True
    images_folder: str
    audio_path: str
    transcript_path: Optional[str] = None
    transcript_text: Optional[str] = None

def resolve_audio_path(path):
    path = os.path.abspath(path)
    if os.path.isdir(path):
        files = [
            entry.path for entry in os.scandir(path)
            if entry.is_file() and os.path.splitext(entry.name)[1].lower() in {".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus"}
        ]
        if len(files) == 1:
            return files[0]
        raise HTTPException(status_code=400, detail="Select a specific audio file. The folder must contain exactly one supported audio file to use it directly.")
    if not os.path.isfile(path):
        raise HTTPException(status_code=400, detail=f"Audio file not found: {path}")
    return path


def image_sort_key(path):
    filename = os.path.basename(path).casefold()
    match = re.match(r"[0-9]+", filename)
    if match:
        return (0, int(match.group()), filename)
    return (1, 0, filename)


def get_folder_images(folder):
    folder = os.path.abspath(folder)
    if not os.path.isdir(folder):
        raise HTTPException(status_code=400, detail=f"Images folder not found: {folder}")
    image_files = [
        entry.path for entry in os.scandir(folder)
        if entry.is_file() and os.path.splitext(entry.name)[1].lower() in {".png", ".jpg", ".jpeg", ".webp"}
    ]
    if not image_files:
        raise HTTPException(status_code=400, detail="No valid images found in the specified folder.")

    return image_files


def read_transcript(path, text):
    if not path:
        return text or ""
    try:
        with open(path, "r", encoding="utf-8-sig", errors="replace") as f:
            return f.read()
    except OSError as exc:
        raise HTTPException(status_code=400, detail=f"Could not read transcript file: {path}") from exc


def analyze_media(image_files, audio_path, transcript_text, minimum=2, maximum=9, style="auto", speech=True):
    if not 0.1 <= minimum <= maximum <= 600:
        raise HTTPException(400, "Choose valid minimum and maximum scene lengths.")
    image_files = sorted(image_files, key=image_sort_key)
    dur = engine.get_audio_duration(audio_path)
    if dur < len(image_files)/24:
        raise HTTPException(400, "Too many images for the voiceover length.")
    features, notes = inspect_images(image_files)
    words = transcribe(audio_path) if speech and not transcript_text.strip() else []
    if not words and not transcript_text.strip():
        notes.append("Using pauses only. Add a script for captions.")
    if not minimum <= dur/len(image_files) <= maximum:
        notes.append("Scene lengths adjusted to fit all images and the full voiceover.")
    timeline = engine.calculate_accurate_timeline(
        minimum=minimum, maximum=maximum, words=words,
        images=image_files,
        audio_path=audio_path,
        transcript_text=transcript_text,
        audio_duration=dur,
    )

    try:
        auto_match(timeline, image_files)
    except Exception as error:
        notes.append(f"Image matching unavailable ({type(error).__name__}). Using filename order.")
    if style == "auto":
        style = "dark" if sum(f[2] for f in features.values())/len(features) < 90 else "cinematic"
    for scene in timeline:
        focus, faces, brightness, aspect = features[scene["image_path"]]
        scene.update(focus=focus, style=style)
        if faces:
            scene["motion"] = "zoom_in"
        elif aspect > 1.6:
            scene["motion"] = "pan_left" if scene["id"] % 2 else "pan_right"
        if scene["id"] % 8 == 0 and scene["duration"] >= 2 and Path(BASE_DIR, "env/depth.onnx").is_file():
            scene["motion"] = "parallax"
        if scene["id"] and scene["duration"] > 7:
            scene["transition"] = "fade" if brightness < 100 else "blur"
    studio = dict(wave=waveform(audio_path), notes=notes, style=style, words=len(words))
    project_state.update(
        mix={}, key=uuid4().hex, name=Path(audio_path).stem+" "+time.strftime("%d %b %H:%M"), studio=studio,
        images=image_files, audio_path=audio_path, transcript=transcript_text, audio_duration=dur, timeline=timeline
    )

    save_project()
    return {
        "success": True,
        "key": project_state["key"],
        "message": f"Successfully analyzed audio ({dur:.1f}s) and aligned {len(image_files)} scenes to natural speech pauses!",
        "audio_duration": dur,
        "images_count": len(image_files),
        "timeline": timeline
    }

@app.post("/api/analyze-paths")
def analyze_paths(req: AnalyzePathRequest):
    return analyze_media(
        get_folder_images(req.images_folder),
        resolve_audio_path(req.audio_path),
        read_transcript(req.transcript_path, req.transcript_text), req.minimum, req.maximum, req.style, req.speech,
    )


def save_upload(upload, folder):
    filename = os.path.basename(upload.filename.replace("\\", "/"))
    if not filename or filename in {".", ".."} or ":" in filename:
        raise HTTPException(status_code=400, detail="An upload has an invalid filename.")
    path = os.path.join(folder, filename)
    with open(path, "wb") as f:
        shutil.copyfileobj(upload.file, f)
    return path


@app.post("/api/upload")
def upload_and_analyze(
    minimum: float = Form(2), maximum: float = Form(9), style: str = Form("auto"), speech: bool = Form(True),
    audio: Optional[UploadFile] = File(None),
    images: Optional[List[UploadFile]] = File(None),
    transcript: Optional[UploadFile] = File(None),
    transcript_text: Optional[str] = Form(None),
    images_folder: Optional[str] = Form(None),
    audio_path: Optional[str] = Form(None),
    transcript_path: Optional[str] = Form(None),
):
    if bool(images) == bool(images_folder):
        raise HTTPException(status_code=400, detail="Choose an images folder or upload image files.")
    if bool(audio) == bool(audio_path):
        raise HTTPException(status_code=400, detail="Choose an audio file path or upload an audio file.")

    image_files = get_folder_images(images_folder) if images_folder else []
    resolved_audio = resolve_audio_path(audio_path) if audio_path else None
    text_content = read_transcript(transcript_path, transcript_text)
    session_dir = os.path.join(UPLOADS_DIR, f"upload_{uuid4().hex}")
    try:
        if audio:
            os.makedirs(session_dir)
            resolved_audio = save_upload(audio, session_dir)
        if images:
            img_dir = os.path.join(session_dir, "images")
            os.makedirs(img_dir)
            image_files = [save_upload(img, img_dir) for img in images]
        if transcript:
            text_content = transcript.file.read().decode("utf-8-sig", errors="replace")
        return analyze_media(image_files, resolved_audio, text_content, minimum, maximum, style, speech)
    except Exception:
        shutil.rmtree(session_dir, ignore_errors=True)
        raise

@app.get("/api/timeline")
def get_timeline():
    return project_state["timeline"]

class UpdateTimelineItem(BaseModel):
    id: int
    motion: Optional[str] = None
    duration: Optional[float] = None

@app.post("/api/timeline/update")
def update_timeline(items: List[UpdateTimelineItem]):
    id_map = {item.id: item for item in items}
    cur_start = 0.0
    for entry in project_state["timeline"]:
        if entry["id"] in id_map:
            up = id_map[entry["id"]]
            if up.motion:
                entry["motion"] = up.motion
            if up.duration is not None and up.duration > 0:
                entry["duration"] = round(up.duration, 3)
        
        entry["start"] = round(cur_start, 3)
        entry["end"] = round(cur_start + entry["duration"], 3)
        cur_start += entry["duration"]
        
    save_project()
    return {"success": True, "timeline": project_state["timeline"]}

class AudioLayer(BaseModel):
    total: float = Field(gt=0)
    source: str = Field(pattern=r"^[0-9a-f]{32}$")
    name: str
    start: float = Field(ge=0)
    offset: float = Field(ge=0)
    length: float = Field(gt=0)
    gain: float = Field(ge=0, le=2)
    fade: float = Field(ge=0)
    muted: bool = False


class Overlay(BaseModel):
    name: str
    start: float = Field(ge=0)
    length: float = Field(gt=0)
    size: float = Field(gt=0, le=100)
    x: float = Field(ge=0,le=100)
    y: float = Field(ge=0,le=100)
    opacity: float = Field(ge=0,le=1)
    muted: bool = False


@app.post("/api/watermarks")
def upload_watermark(image: UploadFile = File(...)):
    raw = image.file.read(16*1024*1024+1)
    if not raw or len(raw) > 16*1024*1024:
        raise HTTPException(400, "Choose a logo under 16 MB.")
    try:
        pixels = cv2.imdecode(np.frombuffer(raw,np.uint8), cv2.IMREAD_UNCHANGED)
        if pixels is None:
            raise HTTPException(400, "Choose a PNG, JPG or WebP image.")
        if pixels.dtype == np.uint16:
            pixels = (pixels/257).astype(np.uint8)
        if pixels.dtype != np.uint8:
            raise HTTPException(400, "Unsupported image format.")
        if pixels.ndim == 2:
            pixels = cv2.cvtColor(pixels,cv2.COLOR_GRAY2BGRA)
        elif pixels.shape[2] == 3:
            pixels = cv2.cvtColor(pixels,cv2.COLOR_BGR2BGRA)
        if max(pixels.shape[:2]) > 1200:
            scale = 1200/max(pixels.shape[:2])
            pixels = cv2.resize(pixels,(max(1,round(pixels.shape[1]*scale)),max(1,round(pixels.shape[0]*scale))),
                                interpolation=cv2.INTER_AREA)
        ok, encoded = cv2.imencode(".png", pixels)
        if not ok:
            raise HTTPException(400, "Cannot convert this logo.")
    except cv2.error as exc:
        raise HTTPException(400, "Cannot decode this logo.") from exc
    key = uuid4().hex
    (CACHE / f"logo_{key}.png").write_bytes(encoded.tobytes())
    return {"source":key}


@app.get("/api/watermarks/{key}")
def read_logo(key: str):
    if not re.fullmatch("[a-f0-9]{32}", key) or not (CACHE/f"logo_{key}.png").is_file():
        raise HTTPException(404, "Choose your logo again.")
    return FileResponse(CACHE/f"logo_{key}.png",media_type="image/png")


class Mixer(BaseModel):
    watermark: Optional[Watermark] = None
    subtitles: bool = True
    overlays: list[Overlay] = Field(default_factory=list, max_length=16)
    tracks: list[AudioLayer] = Field(default_factory=list, max_length=24)
    score: Literal["auto","off","reflective","suspense","cinematic","pulse"] = "auto"
    voice_gain: float = Field(1,ge=0,le=2)
    volume: float = Field(.14,ge=0,le=1)


@app.post("/api/layers")
def add_layer(audio: UploadFile = File(...)):
    key = uuid4().hex
    path = CACHE / key
    try:
        with path.open("wb") as target:
            shutil.copyfileobj(audio.file, target)
        duration = engine.get_audio_duration(str(path))
        return dict(source=key, name=audio.filename, length=duration, start=0, offset=0,
                    gain=.4, muted=False, fade=.3, total=duration)
    except Exception:
        path.unlink(missing_ok=True)
        raise


@app.get("/api/layers/{key}")
def layer_audio(key: str):
    if not re.fullmatch("[a-f0-9]{32}", key) or not (CACHE/key).exists():
        raise HTTPException(404, "Audio clip unavailable")
    return FileResponse(CACHE/key, media_type="audio/mpeg")


@app.get("/api/score/{name}")
def play_score(name: str):
    if name == "auto":
        name = choose_music(project_state["studio"]["style"], project_state["timeline"])
    if name not in ("reflective","cinematic","pulse","suspense"):
        raise HTTPException(404,"Score unavailable")
    return FileResponse(soundtrack(name), media_type="audio/wav")


@app.post("/api/matches")
def matches(text: str):
    if not text.strip():
        raise HTTPException(400,"Enter a description or narration first.")
    images = project_state["images"]
    try:
        scores = rank_images([text], images)[0]
    except (OSError, RuntimeError) as exc:
        raise HTTPException(503, "Run python setup_models.py to install the matching models.") from exc
    return [os.path.basename(images[i]) for i in scores.argsort()[::-1][:8]]


class FullTimelineSaveRequest(BaseModel):
    mix: Optional[Mixer] = None
    timeline: List[dict]
    key: Optional[str] = None

@app.post("/api/timeline/save")
def save_full_timeline(req: FullTimelineSaveRequest):
    cur_start = 0.0
    if req.key and req.key != project_state.get("key"):
        raise HTTPException(409, "Another project is open. Refresh to continue.")
    paths = {os.path.basename(p): p for p in project_state["images"]}
    for idx, item in enumerate(req.timeline):
        if item.get("image_name") not in paths:
            raise HTTPException(400, "Image missing from this project")
        item["image_path"] = paths[item["image_name"]]
        item["id"] = idx
        dur = float(item.get("duration", 3.0))
        item["duration"] = round(dur, 3)
        item["start"] = round(cur_start, 3)
        item["end"] = round(cur_start + dur, 3)
        cur_start += dur
    if req.mix:
        project_state["mix"] = req.mix.model_dump()
    project_state["timeline"] = req.timeline
    save_project()
    return {"success": True, "timeline": project_state["timeline"]}

@app.get("/api/audio")
def get_audio():
    if project_state["audio_path"] and os.path.exists(project_state["audio_path"]):
        return FileResponse(project_state["audio_path"], media_type="audio/mpeg")
    raise HTTPException(status_code=404, detail="Audio file not loaded")

depth_lock = Lock()


@app.get("/api/depth-preview/{filename}")
def depth_preview(filename: str):
    path = next((p for p in project_state["images"] if os.path.basename(p) == filename), None)
    if not path:
        raise HTTPException(404, "Image unavailable")
    key = hashlib.sha256(f"{path}:{os.stat(path).st_mtime_ns}".encode()).hexdigest()
    proxy = CACHE / f"depth_{key}.mp4"
    with depth_lock:
        if not proxy.is_file():
            item = dict(motion="parallax", image_path=path, duration=4, start=0, end=4)
            temp = CACHE / f"{uuid4().hex}.mp4"
            try:
                engine.render_clip(item, 640, 360, 15, str(temp))
                os.replace(temp, proxy)
            finally:
                temp.unlink(missing_ok=True)
    return FileResponse(proxy, media_type="video/mp4")


@app.get("/api/images-pool")
def get_images_pool():
    pool = []
    for idx, p in enumerate(project_state["images"]):
        pool.append({
            "id": idx,
            "filename": os.path.basename(p),
            "url": f"/api/image/{idx}"
        })
    return {"images": pool}

@app.get("/api/image/{item_id}")
def get_image(item_id: int):
    if 0 <= item_id < len(project_state["images"]):
        return FileResponse(project_state["images"][item_id])
    raise HTTPException(status_code=404, detail="Image not found")

@app.get("/api/image-by-name/{filename}")
def get_image_by_name(filename: str):
    for p in project_state["images"]:
        if os.path.basename(p) == filename:
            return FileResponse(p)
    raise HTTPException(status_code=404, detail="Image not found")

class RenderRequest(Mixer):
    key: Optional[str] = None
    is_preview: bool = False
    preview_count: int = 10
    resolution: str = "1376x768"
    fps: int = 30
    workers: int = 4
    music: str = ""
    font: str = "Nirmala UI"
    color: str = "#ffffff"
    position: int = 2
    denoise: bool = True
    quality: int = 20
    effects: bool = False
    gpu: bool = True
    batch: list[str] = []

def run_render_task(req: RenderRequest, snapshot):
    try:
        render_job["status"] = "rendering"
        render_job["progress"] = 0
        render_job["logs"] = []
        log_msg("Initializing render pipeline with speech-aligned cuts...")

        started = time.monotonic()
        outputs = []
        sizes = list(dict.fromkeys([req.resolution, *req.batch]))
        for index, size in enumerate(sizes):
            w, h = map(int, size.split("x"))
            timeline = deepcopy(snapshot["timeline"])
            if req.is_preview:
                timeline = [scene for scene in timeline if scene["start"] < 10]
                timeline[-1]["duration"] = min(timeline[-1]["duration"], 10-timeline[-1]["start"])
                timeline[-1]["end"] = timeline[-1]["start"] + timeline[-1]["duration"]
            out_name = f"studio_{size}_{time.time_ns()}.mp4"

            def progress_cb(pct, text):
                progress = (100*index + pct)/len(sizes)
                render_job["progress"] = int(progress)
                eta = (time.monotonic()-started)*(100-progress)/max(progress, 1)
                log_msg(f"{text}  ~{eta:.0f}s left")

            options = req.model_dump()
            pool = {os.path.basename(path): path for path in snapshot["images"]}
            mark = options.get("watermark")
            if mark and mark["enabled"]:
                mark["path"] = str(CACHE / f"logo_{mark['source']}.png")
            for overlay in options["overlays"]:
                overlay["path"] = pool[overlay["name"]]
            for layer in options["tracks"]:
                layer["path"] = str(CACHE / layer["source"])
            if req.score == "auto":
                options["score"] = choose_music(snapshot["studio"]["style"], snapshot["timeline"])
            engine.render_video(timeline, snapshot["audio_path"], out_name, w, h, req.fps,
                                req.workers, progress_cb, options, cancel)
            outputs.append(out_name)
            render_job["outputs"] = outputs
        render_job["status"] = "completed"
        render_job["progress"] = 100
        render_job["output_video"] = out_name
        log_msg(f"Render complete! Video ready: {out_name}")

    except Exception as e:
        render_job["status"] = "error"
        render_job["message"] = str(e)
        log_msg(f"ERROR: {str(e)}")

    finally:
        render_lock.release()


@app.post("/api/render/cancel")
def stop_render():
    cancel.set()
    return {"success": True}


@app.post("/api/render")
def start_render(req: RenderRequest, bg_tasks: BackgroundTasks):
    if not project_state["timeline"] or not project_state["audio_path"]:
        raise HTTPException(status_code=400, detail="No project loaded. Please select images and voiceover first.")
    if req.key and req.key != project_state.get("key"):
        raise HTTPException(409, "Open the current project before exporting.")
    if not render_lock.acquire(False):
        raise HTTPException(400, "A render job is already in progress.")
    cancel.clear()
    render_job.update(status="rendering", progress=0, outputs=[], output_video=None)
    bg_tasks.add_task(run_render_task, req, deepcopy(project_state))
    return {"success": True, "message": "Render job queued successfully!"}

@app.get("/api/render/status")
def get_render_status():
    return render_job

@app.get("/api/videos/{filename}")
def get_video(filename: str):
    file_path = os.path.join(OUTPUTS_DIR, filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Video file not found")
    return FileResponse(file_path, media_type="video/mp4")

@app.get("/api/download/{filename}")
def download_video(filename: str):
    file_path = os.path.join(OUTPUTS_DIR, filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Video file not found")
    safe_name = filename if filename.endswith('.mp4') else f"{filename}.mp4"
    return FileResponse(
        file_path,
        media_type="video/mp4",
        filename=safe_name,
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'}
    )

@app.post("/api/open-folder")
def open_folder(data: Optional[dict] = None):
    filename = data.get("filename") if data else None
    if filename:
        if filename != os.path.basename(filename) or not filename.endswith(".mp4"):
            raise HTTPException(400, "Invalid output filename")
        file_path = os.path.join(OUTPUTS_DIR, filename)
        if os.path.exists(file_path):
            import subprocess
            subprocess.Popen(["explorer.exe", "/select,", os.path.abspath(file_path)])
            return {"success": True, "path": file_path}
    import subprocess
    subprocess.Popen(f'explorer "{os.path.abspath(OUTPUTS_DIR)}"')
    return {"success": True, "path": OUTPUTS_DIR}

app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
