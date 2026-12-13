"""Local depth, image retrieval and original background scores."""
from functools import lru_cache
import hashlib
import json
import os
import subprocess
import sys
import wave
from threading import Lock
from uuid import uuid4

import numpy as np

from automatic import ROOT, CACHE

MODELS = ROOT / "env"
sys.path.insert(0, str(MODELS / "vision"))
sys.path.append(str(MODELS / "voice"))
import cv2


@lru_cache(maxsize=3)
def session(name):
    import onnxruntime as ort
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    return ort.InferenceSession(str(MODELS / (name + ".onnx")), options, providers=["CPUExecutionProvider"])


def image_tensor(image, size, mean, std):
    rgb = cv2.resize(image, (size, size), interpolation=cv2.INTER_AREA)[:, :, ::-1]
    return ((rgb / 255.0 - mean) / std).transpose(2, 0, 1)[None].astype(np.float32)


def read_image(path):
    return cv2.imdecode(np.fromfile(path, dtype=np.uint8), cv2.IMREAD_COLOR)


def depth_frames(path, width, height, frames):
    image = read_image(path)
    h, w = image.shape[:2]
    factor = min(w/width, h/height)
    x, y = int((w-width*factor)/2), int((h-height*factor)/2)
    image = cv2.resize(image[y:h-y, x:w-x], (width, height))
    tensor = image_tensor(image, 266, [.485,.456,.406], [.229,.224,.225])
    model = session("depth")
    disparity = model.run(None, {model.get_inputs()[0].name:tensor})[0].squeeze()
    near, far = np.percentile(disparity, [98, 2])
    disparity = np.clip((disparity-far)/max(near-far, 1e-6), 0, 1)
    # Back-project a grid of pixels into camera coordinates. For each
    # horizontal camera pose, rasterize nearest surfaces first by depth.
    rows, cols = 270, 480
    z = 1 / (.25 + .75 * cv2.resize(disparity, (cols, rows)))
    u = np.arange(cols, dtype=np.float32)[None, :]
    focal = cols * .92
    world_x = (u-cols/2)*z/focal
    row_offset = np.arange(rows)[:,None]*cols
    zoom = 1.05
    map_y = np.broadcast_to(((np.arange(height,dtype=np.float32)-height/2)/zoom+height/2)[:,None],
                            (height,width)).copy()
    for index in range(frames):
        camera = .021*np.cos(np.pi*index/max(1,frames-1))
        screen = np.rint(focal*(world_x-camera)/z+cols/2).astype(int)
        target = (np.clip(screen,0,cols-1)+row_offset).ravel()
        buffer = np.full(rows*cols,np.inf,np.float32)
        np.minimum.at(buffer,target,z.ravel())
        missing = ~np.isfinite(buffer)
        buffer[missing] = z.ravel()[missing]
        source = (u + focal*camera/buffer.reshape(rows,cols)-cols/2)/zoom+cols/2
        map_x = cv2.resize(source.astype(np.float32), (width,height)) * (width/cols)
        yield cv2.remap(image, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


def render_depth(cmd, path, width, height, fps, frames):
    index = cmd.index("-i")
    cmd[index:index+2] = ["-f","rawvideo","-pix_fmt","bgr24","-s",f"{width}x{height}",
                          "-r",str(fps),"-i","pipe:0"]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
        try:
            for frame in depth_frames(path,width,height,frames):
                proc.stdin.write(frame.tobytes())
        except BrokenPipeError:
            pass
        finally:
            proc.stdin.close()
        errors = proc.stderr.read()
        if proc.wait():
            raise RuntimeError(errors.decode(errors="replace")[-600:])


def normalize(array):
    return array / np.maximum(np.linalg.norm(array,axis=-1,keepdims=True),1e-9)


def visual_embedding(path):
    key = hashlib.sha256(f"{path}:{os.stat(path).st_mtime_ns}".encode()).hexdigest()
    cache = CACHE / f"visual_{key}.npy"
    if cache.exists():
        return np.load(cache)
    image = read_image(path)
    h,w = image.shape[:2]
    side = min(h,w)
    image = image[(h-side)//2:(h+side)//2, (w-side)//2:(w+side)//2]
    tensor = image_tensor(image,224,[.48145466,.4578275,.40821073],[.26862954,.26130258,.27577711])
    model = session("vision")
    vector = model.run(None,{model.get_inputs()[0].name:tensor})[0][0]
    temp = CACHE / (uuid4().hex+".npy")
    np.save(temp,vector)
    os.replace(temp,cache)
    return vector


@lru_cache(maxsize=1)
def projection():
    with open(MODELS/"projection.bin","rb") as file:
        header = json.loads(file.read(int.from_bytes(file.read(8),"little")))
        info = next(value for key,value in header.items() if key.endswith("weight"))
        start,end = info["data_offsets"]
        return np.frombuffer(file.read(end)[start:],dtype="<f4").reshape(info["shape"])


def rank_images(texts, images):
    from tokenizers import Tokenizer
    tokenizer = Tokenizer.from_file(str(MODELS/"multi.json"))
    tokenizer.enable_truncation(max_length=96)
    tokenizer.enable_padding()
    model = session("multi")
    features = []
    for start in range(0,len(texts),8):
        encoded = tokenizer.encode_batch(texts[start:start+8])
        ids = np.array([t.ids for t in encoded],dtype=np.int64)
        mask = np.array([t.attention_mask for t in encoded],dtype=np.int64)
        inputs = dict(input_ids=ids,attention_mask=mask,token_type_ids=np.zeros_like(ids))
        hidden = model.run(None,{i.name:inputs[i.name] for i in model.get_inputs()})[0]
        pooled = (hidden*mask[:,:,None]).sum(axis=1)/mask.sum(axis=1,keepdims=True)
        features.extend(pooled @ projection().T)
    scores = normalize(np.array(features)) @ normalize(np.stack([visual_embedding(p) for p in images])).T
    return scores


def auto_match(timeline, images):
    texts = [scene["script_line"] for scene in timeline]
    if not any(texts):
        return
    scores = rank_images(texts,images)
    numbered = any(os.path.basename(path)[0].isdigit() for path in images)
    free = set(range(len(images)))
    for index in sorted(range(len(texts)),key=lambda i:-scores[i].max()):
        scene = timeline[index]
        if not texts[index].strip():
            continue
        ranked = scores[index].argsort()[::-1]
        scene["matches"] = [os.path.basename(images[j]) for j in ranked[:5]]
        if not numbered:
            choice = next(j for j in ranked if j in free)
            free.remove(choice)
            scene.update(image_path=images[choice],image_name=os.path.basename(images[choice]))
    if len(free) < len(images):
        for scene in timeline:
            if not scene.get("matches"):
                path = images[free.pop()]
                scene.update(image_path=path,image_name=os.path.basename(path))


def choose_music(style, timeline):
    pace = sum(len(s["script_line"].split()) for s in timeline)/max(1,timeline[-1]["end"])
    if style in ("horror","dark","crime"):
        return "suspense"
    if style in ("emotional","history") or pace < 1.8:
        return "reflective"
    return "pulse" if pace > 2.8 else "cinematic"


music_lock = Lock()


def soundtrack(name):
    with music_lock:
        return create_score(name)


def create_score(name):
    chords = {
        "reflective": (66,[48,43,45,41]),
        "cinematic": (76,[45,41,48,43]),
        "pulse": (94,[50,46,41,48]),
        "suspense": (72,[40,41,40,38])
    }
    bpm, roots = chords[name]
    path = CACHE / f"music_{name}.wav"
    if path.exists():
        return str(path)
    rate = 24000
    beat = 60/bpm
    mix = np.zeros(round(32*beat*rate))
    def note(start, duration, midi, gain, decay):
        t = np.arange(round(duration*beat*rate))/rate
        hz = 440*2**((midi-69)/12)
        phase = 2*np.pi*t*hz
        envelope = np.minimum(1,t*8)*np.minimum(1,(t[-1]-t)*4)*np.exp(-decay*t)
        sound = np.sin(phase)+.35*np.sin(phase*1.002)+.16*np.sin(2*phase)
        indices = (round(start*beat*rate)+np.arange(len(t)))%len(mix)
        mix[indices] += gain*envelope*sound
    for bar,root in enumerate(roots*2):
        minor = root%12 in (2,4,9)
        intervals = [0,7,15 if minor else 16,19]
        for interval in intervals:
            note(bar*4,5,root+interval,.065,.24)
        for step in range(4 if name=="pulse" else 2):
            note(bar*4+step*(1 if name=="pulse" else 2),3,root+intervals[(bar+step)%4]+12,.05,1.6)
    temp = CACHE / (uuid4().hex+".wav")
    with wave.open(str(temp),"wb") as file:
        file.setparams((1,2,rate,0,"NONE",""))
        file.writeframes((np.clip(mix,-1,1)*32767).astype("<i2").tobytes())
    os.replace(temp,path)
    return str(path)
