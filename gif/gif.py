# Turns record.mjs' frames into the GIF at the path given with a macOS arrow drawn where the pointer was.
# Needs Pillow and gifsicle. record.mjs runs it.
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFilter

FRAMES, OUT = sys.argv[1:3]
# The window less its status bar at 1.5 times its size.
CROP = (0, 0, 780, 362)
SCALE = 1.5
ARROW = [(0, 0), (0, 15.5), (3.6, 12.2), (6.1, 17.9), (8.3, 17.0), (5.9, 11.4), (10.9, 11.4)]
# The arrow's padding and how many times larger it's drawn before it's shrunk smooth.
PAD, SUPERSAMPLE = 4, 8


def draw_arrow(k):
    u = k * SUPERSAMPLE
    size = (int((12 + 2 * PAD) * u), int((19 + 2 * PAD) * u))
    points = [((PAD + x) * u, (PAD + y) * u) for x, y in ARROW]
    white = Image.new('L', size, 0)
    draw = ImageDraw.Draw(white)
    draw.polygon(points, fill=255)
    draw.line(points + [points[0]], fill=255, width=int(2.6 * u), joint='curve')
    for x, y in points:
        draw.ellipse((x - 1.3 * u, y - 1.3 * u, x + 1.3 * u, y + 1.3 * u), fill=255)
    black = Image.new('L', size, 0)
    ImageDraw.Draw(black).polygon(points, fill=255)
    shadow = white.filter(ImageFilter.GaussianBlur(1.3 * u)).point(lambda a: int(a * 0.45))
    arrow = Image.new('RGBA', size, (0, 0, 0, 0))
    arrow.paste((0, 0, 0, 255), (0, int(0.9 * u)), shadow)
    arrow.paste((255, 255, 255, 255), (0, 0), white)
    arrow.paste((0, 0, 0, 255), (0, 0), black)
    return arrow.resize((size[0] // SUPERSAMPLE, size[1] // SUPERSAMPLE), Image.LANCZOS)


steps = json.load(open(os.path.join(FRAMES, 'steps.json')))
frames = []
arrow = None
for i, step in enumerate(steps):
    frame = Image.open(os.path.join(FRAMES, f'{i:04d}.png')).convert('RGB')
    k = frame.width / 780
    arrow = arrow or draw_arrow(k)
    frame = frame.crop(tuple(int(c * k) for c in CROP))
    frame.paste(arrow, (round((step['x'] - CROP[0] - PAD) * k), round((step['y'] - CROP[1] - PAD) * k)), arrow)
    frames.append(frame.resize((round(CROP[2] * SCALE), round(CROP[3] * SCALE)), Image.LANCZOS))

# One palette from a spread of frames so every frame shares it.
sample = Image.new('RGB', (frames[0].width, frames[0].height * 6))
for n, i in enumerate(range(0, len(frames), len(frames) // 6)[:6]):
    sample.paste(frames[i], (0, n * frames[0].height))
palette = sample.quantize(colors=128, method=Image.Quantize.MEDIANCUT)
frames = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
frames[0].save(OUT, save_all=True, append_images=frames[1:], duration=40, loop=0, optimize=True)
subprocess.run(['gifsicle', '-O3', '--lossy=30', '--batch', OUT], check=True)
print(len(frames), 'frames', frames[0].size, os.path.getsize(OUT) // 1024, 'KB')
