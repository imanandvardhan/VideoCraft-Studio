import os
import re
import subprocess
import time
import concurrent.futures
import shutil
import math
import sys


class AudioAnalysisError(Exception):
    def __init__(self, message, status_code=400):
        super().__init__(message)
        self.status_code = status_code


def media_tool(name):
    app_dir = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    local_tool = os.path.join(app_dir, name + (".exe" if os.name == "nt" else ""))
    return local_tool if os.path.isfile(local_tool) else shutil.which(name)


class VideoEngine:
    def __init__(self, temp_dir="temp_render", output_dir="outputs"):
        self.temp_dir = temp_dir
        self.output_dir = output_dir
        os.makedirs(self.temp_dir, exist_ok=True)
        os.makedirs(self.output_dir, exist_ok=True)

    def _analyze_audio(self, tool, args, audio_path):
        executable = media_tool(tool)
        if not executable:
            raise AudioAnalysisError(
                f"{tool} was not found. Install FFmpeg (including ffprobe), then restart VideoCraft Studio.",
                status_code=503,
            )
        try:
            return subprocess.run(
                [executable, *args], capture_output=True, encoding="utf-8", errors="replace", check=True
            )
        except OSError as exc:
            raise AudioAnalysisError(f"Could not start {tool}. Check your FFmpeg installation.", 503) from exc
        except subprocess.CalledProcessError as exc:
            raise AudioAnalysisError(f"Could not read audio file '{os.path.basename(audio_path)}'. Check that it plays.") from exc

    def get_audio_duration(self, audio_path):
        cmd = [
            '-v', 'error', '-select_streams', 'a:0',
            '-show_entries', 'stream=index',
            '-show_entries', 'format=duration',
            '-of', 'default=noprint_wrappers=1',
            audio_path
        ]
        res = self._analyze_audio('ffprobe', cmd, audio_path)
        entries = dict(line.split("=", 1) for line in res.stdout.splitlines() if "=" in line)
        try:
            duration = float(entries.get("duration", "nan"))
        except ValueError:
            duration = math.nan
        if "index" not in entries or not math.isfinite(duration) or duration <= 0:
            raise AudioAnalysisError("Select an audio file with a playable audio track and a positive duration.")
        return duration

    def get_silence_pauses(self, audio_path):
        cmd = ['-nostdin', '-i', audio_path, '-map', '0:a:0', '-af', 'silencedetect=noise=-26dB:d=0.15', '-f', 'null', '-']
        res = self._analyze_audio('ffmpeg', cmd, audio_path)
        pauses = []
        for line in res.stderr.split('\n'):
            if 'silence_end:' in line:
                parts = line.split('silence_end:')
                end_t = float(parts[1].split('|')[0].strip())
                dur = float(parts[1].split('silence_duration:')[1].strip())
                start_t = end_t - dur
                mid_t = round((start_t + end_t) / 2.0, 3)
                if mid_t > 0.5:
                    pauses.append((start_t, end_t, mid_t, dur))
        return pauses

    def calculate_accurate_timeline(self, images, audio_path, transcript_path=None, transcript_text=None, audio_duration=None, words=None, minimum=2, maximum=9):
        num_images = len(images)
        if num_images == 0:
            return []

        if audio_duration is None:
            audio_duration = self.get_audio_duration(audio_path)
        from automatic import arrange
        return arrange(images, audio_duration, self.get_silence_pauses(audio_path),
                       transcript_text or (open(transcript_path, encoding="utf-8-sig").read() if transcript_path else ""),
                       words or [], minimum, maximum)

    def _build_filter(self, motion, dur, frames, width, height, fps, focus=0.5):
        progress = f"(1-cos(PI*on/{max(1, frames-1)}))/2"
        zoom = f"1+0.12*{progress}"
        x = str(focus)
        y = "0.5"
        if motion == "zoom_out":
            zoom = f"1.12-0.12*{progress}"
        elif motion in ("pan_left", "pan_right"):
            zoom = "1.13"
            x = progress if motion == "pan_left" else f"1-{progress}"
        elif motion == "handheld":
            zoom, x, y = "1.06", "0.5+0.12*sin(on/12)", "0.5+0.08*cos(on/9)"
        elif motion in ("zoom_top_left", "zoom_bottom_right"):
            x = y = "0" if motion == "zoom_top_left" else "1"
        elif motion == "cut":
            zoom = "1"
        return (f"scale={width*2}:{height*2}:force_original_aspect_ratio=increase,"
                f"crop={width*2}:{height*2},zoompan=z='{zoom}':x='(iw-iw/zoom)*({x})':"
                f"y='(ih-ih/zoom)*({y})':d={frames}:s={width}x{height}:fps={fps}")

    def render_clip(self, item, width, height, fps, output_path, encoder="libx264", quality=20):
        frames = max(1, round(item["end"]*fps)-round(item["start"]*fps))
        vf = self._build_filter(item["motion"], item["duration"], frames, width, height, fps,
                                float(item.get("focus", 0.5)))
        if item["motion"] == "parallax":
            vf = "null"
        grades = {
            "dark": "eq=contrast=1.1:saturation=0.82,vignette",
            "crime": "eq=saturation=0.55:contrast=1.15,noise=alls=4:allf=t",
            "history": "hue=s=0.5,colorbalance=rs=.1:bs=-.08,noise=alls=6:allf=t",
            "business": "eq=brightness=0.025:saturation=1.04",
            "emotional": "colorbalance=rm=.06:bm=-.04",
            "horror": "hue=s=.35,vignette,noise=alls=9:allf=t",
            "cinematic": "eq=contrast=1.05:saturation=1.06"
        }
        grade = grades.get(item.get("style"))
        if grade:
            vf += ","+grade
        transition = item.get("transition")
        if transition == "fade":
            vf += f",fade=in:d={min(0.35, item['duration']/3)}"
        elif transition == "blur":
            vf += ",gblur=sigma=8:enable='lt(t,0.18)'"
        elif transition == "flash":
            vf += ",fade=in:d=0.22:color=white"
        elif transition == "glitch":
            vf += ",rgbashift=rh=12:bh=-12:enable='lt(t,0.16)'"
        cmd = [media_tool("ffmpeg"), "-v", "error", "-y", "-i", item["image_path"]]
        if item.get("previous"):
            cmd += ["-i", item["previous"], "-filter_complex",
                    f"[0:v]{vf},format=yuv444p[new];[1:v]scale={width}:{height},format=yuv444p[old];"
                    f"[new][old]blend=all_expr='B*(1-min(T/0.35,1))+A*min(T/0.35,1)'"]
        else:
            cmd += ["-vf", vf]
        cmd += ["-frames:v", str(frames), "-c:v", encoder, "-threads", "2"]
        if encoder == "libx264":
            cmd += ["-preset", "veryfast", "-crf", str(quality)]
        else:
            cmd += ["-b:v", f"{int(width*height*fps*(36-quality)/120)}"]
        cmd += ["-pix_fmt", "yuv420p", output_path]
        if item["motion"] == "parallax":
            from cinema import render_depth
            render_depth(cmd, item["image_path"], width, height, fps, frames)
            return output_path
        result = subprocess.run(cmd, capture_output=True)
        if result.returncode:
            raise RuntimeError(result.stderr.decode(errors="replace")[-600:])
        return output_path

    def render_video(self, timeline, audio_path, output_filename, width=1376, height=768, fps=30,
                     max_workers=4, progress_cb=None, options=None, cancel=None):
        import hashlib
        from pathlib import Path
        from automatic import srt
        options = options or {}
        ffmpeg = media_tool("ffmpeg")
        encoder = "libx264"
        if options.get("gpu"):
            for candidate in ["h264_nvenc", "h264_qsv", "h264_amf"]:
                probe = [ffmpeg, "-v", "error", "-f", "lavfi", "-i", f"color=s={width}x{height}",
                         "-frames:v", "1", "-c:v", candidate, "-f", "null", "-"]
                if subprocess.run(probe, capture_output=True).returncode == 0:
                    encoder = candidate
                    break
        quality = options.get("quality", 20)
        folder = Path(self.temp_dir).resolve() / "resume"
        folder.mkdir(exist_ok=True)
        def check():
            if cancel and cancel.is_set():
                raise RuntimeError("Cancelled. Start again to reuse finished scenes.")

        def worker(index):
            check()
            item = dict(timeline[index])
            if index and item.get("transition") == "cross_dissolve":
                item["previous"] = timeline[index-1]["image_path"]
            stamps = [os.stat(item[k]).st_mtime_ns for k in ("image_path", "previous") if k in item]
            key = repr((item, stamps, width, height, fps, encoder, quality))
            path = folder / (hashlib.sha256(key.encode()).hexdigest()+".mp4")
            if not path.exists():
                temp = path.with_suffix(".partial.mp4")
                self.render_clip(item, width, height, fps, str(temp), encoder, quality)
                os.replace(temp, path)
            return index, path

        paths = [None]*len(timeline)
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(max_workers, 4)) as pool:
            jobs = [pool.submit(worker, i) for i in range(len(paths))]
            for count, future in enumerate(concurrent.futures.as_completed(jobs), 1):
                index, paths[index] = future.result()
                if progress_cb:
                    progress_cb(int(count*85/len(paths)), f"{encoder} | {count}/{len(paths)} scenes")
        check()
        manifest = folder / "concat.txt"
        manifest.write_text("".join(f"file '{path.name}'\n" for path in paths), encoding="utf-8")
        duration = timeline[-1]["end"]
        output = Path(self.output_dir).resolve()/output_filename
        cmd = [ffmpeg, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", manifest,
               "-i", os.path.abspath(audio_path)]
        voice = "afftdn=nf=-25," if options.get("denoise") else ""
        filters = f"[1:a]{voice}dynaudnorm=f=200:g=7,volume={float(options.get('voice_gain', 1))},apad=whole_dur={duration}[voice]"
        audio = "voice"
        music = options.get("music")
        if not music and options.get("score", "off") != "off":
            from cinema import choose_music, soundtrack
            mood = options["score"]
            if mood == "auto":
                mood = choose_music(timeline[0].get("style"), timeline)
            music = soundtrack(mood)
        if music:
            cmd += ["-stream_loop", "-1", "-i", os.path.abspath(music)]
            filters += (f";[2:a]volume={float(options['volume'])},afade=in:d=1,"
                        f"afade=out:st={max(0,duration-2)}:d=2[bed];[voice]asplit[v][key];"
                        "[bed][key]sidechaincompress=threshold=0.025:ratio=6[duck];"
                        "[v][duck]amix=duration=first:normalize=0[mix]")
            audio = "mix"
        if options.get("effects") and len(timeline)>1:
            effects = []
            for i, scene in enumerate(timeline[1:]):
                delay = round(scene["start"]*1000)
                filters += f";anoisesrc=d=0.22:c=pink:a=.1,afade=out:d=0.22,adelay={delay}:all=1[fx{i}]"
                effects.append(f"[fx{i}]")
            filters += f";[{audio}]{''.join(effects)}amix=inputs={len(timeline)}:duration=first:normalize=0[sound]"
            audio = "sound"
        extra_inputs = 3 if music else 2
        extra_labels = []
        for track in options.get("tracks", []):
            if track["muted"] or track["start"] >= duration:
                continue
            label = f"layer{extra_inputs}"
            cmd += ["-ss", str(track["offset"]), "-t", str(track["length"]), "-i", track["path"]]
            fade = min(track["fade"], track["length"]/2)
            filters += (f";[{extra_inputs}:a]asetpts=PTS-STARTPTS,volume={track['gain']},"
                        f"afade=in:d={fade},afade=out:st={track['length']-fade}:d={fade},"
                        f"adelay={round(track['start']*1000)}:all=1[{label}]")
            extra_inputs += 1
            extra_labels.append(f"[{label}]")
        if extra_labels:
            filters += (f";[{audio}]{''.join(extra_labels)}amix=inputs={len(extra_labels)+1}:"
                        "duration=first:normalize=0,alimiter=limit=0.95:latency=1[layers]")
            audio = "layers"
        video = "0:v"
        for layer in options.get("overlays", []):
            if layer["muted"] or layer["start"] >= duration:
                continue
            cmd += ["-i", layer["path"]]
            scale = max(2, round(width*layer["size"]/100))
            start = layer["start"]
            end = start + layer["length"]
            filters += (f";[{extra_inputs}:v]scale={scale}:{height}:force_original_aspect_ratio=decrease,"
                        f"format=rgba,colorchannelmixer=aa={layer['opacity']}[art{extra_inputs}];"
                        f"[{video}][art{extra_inputs}]overlay=x=(W-w)*{layer['x']/100}:y=(H-h)*{layer['y']/100}:"
                        f"enable='between(t,{start},{end})'[picture{extra_inputs}]")
            video = f"picture{extra_inputs}"
            extra_inputs += 1
        captions = srt(timeline)
        if options.get("subtitles") and captions:
            (folder/"captions.srt").write_text(captions, encoding="utf-8")
            font = options.get("font", "Nirmala UI")
            if font not in ("Nirmala UI", "Mangal", "Arial"):
                font = "Nirmala UI"
            color = options.get("color", "#ffffff")
            bgr = int(color[5:7]+color[3:5]+color[1:3], 16)
            position = int(options.get("position", 2))
            style = f"FontName={font},Alignment={position},PrimaryColour=&H{bgr:06X},FontSize=19,Outline=2,MarginV=24"
            filters += f";[{video}]subtitles=captions.srt:force_style='{style}'[captioned]"
            video = "captioned"
        mark = options.get("watermark")
        if mark and mark["enabled"]:
            from branding import make_logo_clip
            logo = make_logo_clip(ffmpeg, mark, width, height, fps, folder)
            if mark["motion"] != "still":
                cmd += ["-stream_loop", "-1"]
            cmd += ["-i", str(logo)]
            filters += (f";[{video}][{extra_inputs}:v]overlay=x=(W-w)*{mark['x']/100}:"
                        f"y=(H-h)*{mark['y']/100}:eof_action=repeat[branded]")
            video = "branded"
        cmd += ["-filter_complex", filters, "-map", "0:v" if video == "0:v" else f"[{video}]", "-map", f"[{audio}]"]
        if video != "0:v":
            cmd += [
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", str(quality)]
        else:
            cmd += ["-c:v", "copy"]
        cmd += ["-t", str(duration), "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output]
        if progress_cb:
            progress_cb(90, "Mixing audio and finishing video")
        with subprocess.Popen(cmd, cwd=folder, stderr=subprocess.PIPE) as process:
            while True:
                try:
                    _, errors = process.communicate(timeout=1)
                    break
                except subprocess.TimeoutExpired:
                    if cancel and cancel.is_set():
                        process.kill()
                        process.wait()
                        output.unlink(missing_ok=True)
                        check()
        if process.returncode:
            output.unlink(missing_ok=True)
            raise RuntimeError(errors.decode(errors="replace")[-700:])
        for path in paths:
            path.unlink(missing_ok=True)
        return str(output)
