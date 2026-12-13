"""Logo framing and seamless animation for the final video composite."""
from pathlib import Path
from typing import Literal
import math
import subprocess

from pydantic import BaseModel, Field
import numpy as np
from cinema import cv2


class Watermark(BaseModel):
    source: str = Field(pattern="^[0-9a-f]{32}$")
    enabled: bool = True
    shape: Literal["circle", "rectangle", "square", "star", "hexagon"] = "circle"
    motion: Literal["still", "spin", "swing", "pulse"] = "still"
    seconds: float = Field(6, ge=1, le=30)
    size: float = Field(11, ge=3, le=45)
    opacity: float = Field(1, ge=0, le=1)
    x: float = Field(99, ge=0, le=100)
    y: float = Field(98, ge=0, le=100)
    background: str = Field("#101822", pattern="^#[0-9a-fA-F]{6}$")


def frame_mask(shape, width, height):
    mask = np.zeros((height, width), np.uint8)
    center = width//2, height//2
    if shape == "circle":
        cv2.circle(mask, center, min(center)-1, 255, -1, cv2.LINE_AA)
    elif shape in ("star", "hexagon"):
        count = 10 if shape == "star" else 6
        points = []
        for i in range(count):
            angle = 2*math.pi*i/count-math.pi/2
            radius = .54 if shape == "star" and i%2 else 1
            points.append((round((1+radius*math.cos(angle))*(width-1)/2),
                           round((1+radius*math.sin(angle))*(height-1)/2)))
        cv2.fillPoly(mask, [np.array(points, np.int32)], 255, lineType=cv2.LINE_AA)
    else:
        mask.fill(255)
    return mask


def make_logo_clip(ffmpeg, config, width, height, fps, folder):
    side = max(8, round(min(width, height)*config["size"]/100))
    w = round(side*1.65) if config["shape"] == "rectangle" else side
    h = side
    image = cv2.imdecode(np.fromfile(config["path"], np.uint8), cv2.IMREAD_UNCHANGED)
    background = tuple(bytes.fromhex(config["background"][1:])[::-1])
    # Flatten transparent pixels before rotation so the backing stays opaque.
    alpha = image[:,:,3:4].astype(np.float32)/255
    solid = (image[:,:,:3]*alpha + np.array(background)*(1-alpha)).astype(np.uint8)
    factor = min(w/solid.shape[1], h/solid.shape[0])
    mask = frame_mask(config["shape"], w, h)
    mask = np.round(mask*config["opacity"]).astype(np.uint8)
    motion = config["motion"]
    count = 1 if motion == "still" else round(config["seconds"]*fps)
    path = Path(folder)/"watermark.mkv"
    command = [ffmpeg, "-v","error","-y","-f","rawvideo","-pix_fmt","bgra",
               "-s",f"{w}x{h}","-r",str(fps),"-i","pipe:0","-c:v","ffv1","-pix_fmt","bgra",str(path)]
    with subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
        try:
            for index in range(count):
                phase = 2*math.pi*index/count
                angle = {"spin":math.degrees(phase), "swing":20*math.sin(phase)}.get(motion,0)
                zoom = .9+.1*math.cos(phase) if motion == "pulse" else 1
                center = ((solid.shape[1]-1)/2,(solid.shape[0]-1)/2)
                transform = cv2.getRotationMatrix2D(center, -angle, factor*zoom)
                transform[:,2] += [(w-1)/2-center[0], (h-1)/2-center[1]]
                rgb = cv2.warpAffine(solid, transform, (w,h), borderValue=background)
                proc.stdin.write(np.dstack((rgb,mask)).tobytes())
        except BrokenPipeError:
            pass
        finally:
            proc.stdin.close()
        errors = proc.stderr.read()
        if proc.wait():
            raise RuntimeError(errors.decode(errors="replace")[-500:])
    return path
