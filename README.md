# VideoCraft Studio

VideoCraft Studio creates narrated videos from still images and a voiceover. The editor runs on localhost in your browser and processes media locally.

[Install the localhost app](#install-the-localhost-app) · [Publish the source on GitHub](#publish-the-source-on-github)

## V2 — Localhost editor

- **One-click editing and Full HD export.** Import a voiceover and images, then choose **Auto edit & export MP4**. Choose **Edit before export** to adjust the automatic edit.
- **Local speech recognition.** Multilingual Faster Whisper provides Hindi and English word timestamps. The editor combines speech timing and audio pauses to choose cuts.
- **Image ordering and matching.** Numbered images follow numeric order. The editor checks for duplicates and missing numbers, and uses visual and multilingual text models to suggest matches or place unnumbered images.
- **Timeline and camera effects.** Real voiceover waveform, scene trim, split, merge and lock, separate audio and image-overlay tracks, style presets, transitions and depth-based parallax.
- **Audio and captions.** Automatic instrumental music, optional custom audio, voice cleanup, ducking, and captions with preview and MP4 toggles, styling and SRT download.
- **Custom watermark.** Upload a logo, choose a frame and animation, drag it into position, or use the corner-cover preset.
- **Project management.** Autosave, Save As, reopen and delete saved projects from Recent Projects.
- **Export.** 10-second preview, landscape and vertical outputs up to 4K, batch export, GPU encoding when available, cancellation and reuse of finished clips on retry.

## V1 — Original release

Anand Vardhan's original editor included:

- FFmpeg speech-pause detection and script-guided timing for still images.
- A single-track timeline with scene blocks, a scrubber and a simulated waveform display.
- A synchronized preview with script text and Ken Burns zoom, pan and static motions.
- A storyboard with thumbnails, motion indicators, drag-to-reorder and filename-keyword image suggestions.
- A scene inspector for narration text, duration and motion, plus undo, redo and keyboard shortcuts.
- CPU-parallel preview and landscape MP4 export with render progress and downloads.

See the [original VideoCraft Studio repository](https://github.com/imanandvardhan/VideoCraft-Studio/tree/0368d4f) for V1 source and documentation.

## Install the localhost app

### Windows

1. Extract the ZIP into a writable folder such as Documents. Open the extracted folder containing `run_app.bat`.
2. Install [Python 3.12 x64](https://www.python.org/downloads/windows/) and enable the option to add Python to PATH. The editor requires Python 3.11 or newer.
3. Install FFmpeg and FFprobe. In Windows Terminal or PowerShell, run:

   ```powershell
   winget install --id Gyan.FFmpeg --exact
   ```

   Open a new terminal and run `ffmpeg -version` and `ffprobe -version` to confirm both commands work. You can also download a [Windows FFmpeg build](https://www.gyan.dev/ffmpeg/builds/) and put the two executables next to `run_app.bat`.
4. Double-click `run_app.bat`. The first run needs internet access. The launcher installs Python dependencies into the project's private `.venv` and downloads the visual models and multilingual Whisper base model into `env`. Wait for the localhost editor to open in your default browser.
5. Choose images and a voiceover. Use **Auto edit & export MP4** or **Edit before export**. Keep the launcher window open while editing. Use `Ctrl+C` in that window to stop the editor.

For the next session, double-click the same launcher. The editor can run offline once setup finishes. If the browser does not open, paste the local URL shown in the launcher into your browser. For a setup check without opening the app, use `run_app.bat --setup-only`.

### macOS and Linux

Install Python 3.11 or newer with virtual-environment support and FFmpeg with FFprobe on PATH. From the extracted folder run `bash run_app.sh`. On Debian or Ubuntu, the package providing virtual environments may be called `python3-venv`. The installation cycle has been verified on Windows.

### Local project files

Source-mode projects are stored in `uploads/studio` and exports are written to `outputs`. Keep source media in place for projects you plan to reopen. You can mix uploads with local file paths or supply one script line per image for explicit scene text.

## Publish the source on GitHub

Create an empty GitHub repository under your account. Extract the source ZIP and open a terminal inside the folder containing this README. With Git installed, run the following commands, replacing the example URL with your own repository:

```sh
git init -b main
git add .
git status --short
git commit -m "VideoCraft Studio V2"
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

Run `git add .` with the included `.gitignore` in place, then review `git status --short`. The source excludes local build outputs, downloaded models, project media and private folders.

## License

[MIT](LICENSE). Original project by Anand Vardhan.
