from PIL import Image, ImageDraw, ImageFont, ImageFilter
from pathlib import Path
import math

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "social-preview.png"

W, H = 1200, 630
canvas = Image.new("RGBA", (W, H), (5, 17, 35, 255))

# Deep winter-night gradient.
pixels = canvas.load()
for y in range(H):
    t = y / H
    color = (
        int(5 + 5 * t),
        int(17 + 10 * t),
        int(35 + 17 * t),
        255,
    )
    for x in range(W):
        pixels[x, y] = color

# Soft, restrained aurora-like ambient light.
glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse((570, -180, 1250, 420), fill=(26, 105, 117, 34))
gd.ellipse((740, 100, 1330, 690), fill=(44, 75, 135, 24))
glow = glow.filter(ImageFilter.GaussianBlur(95))
canvas = Image.alpha_composite(canvas, glow)

# Sparse background stars and snow.
draw = ImageDraw.Draw(canvas)
for i in range(95):
    x = (i * 197 + 43) % W
    y = (i * 113 + 29) % H
    r = 1 if i % 5 else 2
    draw.ellipse((x-r, y-r, x+r, y+r), fill=(190, 220, 235, 95))

# Fonts.
font_dir = Path("C:/Windows/Fonts")
def font(name, size):
    path = font_dir / name
    if path.exists():
        return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()

title_font = font("segoeuib.ttf", 65)
subtitle_font = font("segoeui.ttf", 49)
eyebrow_font = font("segoeui.ttf", 15)
body_font = font("segoeui.ttf", 22)

# Text block.
draw = ImageDraw.Draw(canvas)
draw.text((76, 158), "A LITTLE CHRISTMAS TIME CAPSULE",
          font=eyebrow_font, fill=(139, 198, 208, 255))
draw.text((72, 207), "Семечки", font=title_font,
          fill=(244, 249, 255, 255), stroke_width=0)
draw.text((77, 286), "X-Mas Tree", font=subtitle_font,
          fill=(190, 222, 231, 255))

draw.rounded_rectangle((78, 365, 142, 368), radius=2,
                       fill=(117, 190, 195, 220))

draw.text((78, 399), "Leave a wish. Hang it on the tree.",
          font=body_font, fill=(210, 224, 237, 255))
draw.text((78, 433), "Discover everyone's wishes on Christmas morning.",
          font=font("segoeui.ttf", 18),
          fill=(161, 185, 204, 255))

# Sprite-sheet cell extraction.
tree_sheet = Image.open(ROOT / "public/assets/Tree_256x384.png").convert("RGBA")
present_sheet = Image.open(ROOT / "public/assets/Presents_128x128.png").convert("RGBA")

assert tree_sheet.size == (1536, 1536), tree_sheet.size
assert present_sheet.size == (896, 512), present_sheet.size

def tree_cell(col, row=0):
    return tree_sheet.crop((col*256, row*384, (col+1)*256, (row+1)*384))

def present_cell(col, row):
    return present_sheet.crop((col*128, row*128, (col+1)*128, (row+1)*128))

# Match the website's tree-wrap dimensions.
tree_w, tree_h = 350, 525
tree_x = 850 - tree_w // 2
tree_y = 48

# Draw a subtle shadow behind the assembled tree.
shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
shadow_piece = Image.new("RGBA", (tree_w, tree_h), (0, 0, 0, 0))
for col in (1, 2, 5):
    piece = tree_cell(col).resize((tree_w, tree_h), Image.Resampling.NEAREST)
    shadow_piece.alpha_composite(
        Image.new("RGBA", (tree_w, tree_h), (0, 7, 18, 0))
    )
    alpha = piece.getchannel("A").point(lambda a: int(a * 0.42))
    dark = Image.new("RGBA", (tree_w, tree_h), (0, 5, 14, 255))
    dark.putalpha(alpha)
    shadow_piece.alpha_composite(dark)

shadow.alpha_composite(shadow_piece, (tree_x + 10, tree_y + 15))
shadow = shadow.filter(ImageFilter.GaussianBlur(13))
canvas = Image.alpha_composite(canvas, shadow)

# Exact present data from PRESENTS in SemechkiChristmasTree.tsx.
presents = [
    (1, 1, 10, 43, 12, 1),
    (4, 2, 26, 55, 13, 1),
    (3, 0, 32, 0.08, 17, 1),
    (2, 3, 56, 57, 12, 1),
    (5, 1, 71, 45, 13, 1),
    (6, 2, 84, 54, 12, 1),
    (0, 0, 0, 23, 17, 2),
    (5, 2, 14, 31, 15, 2),
    (2, 1, 28, 19, 16, 2),
    (1, 3, 50, 0.4, 18, 4),
    (6, 0, 56, 21, 15, 2),
    (3, 2, 70, 29, 16, 2),
    (4, 1, 84, 20, 15, 2),
    (4, 3, 7, 1, 20, 3),
    (0, 2, 24, 6, 19, 3),
    (5, 3, 41, 0, 21, 3),
    (2, 0, 59, 9, 19, 3),
    (1, 2, 77, 2, 20, 3),
]

# The presents container is 124% of tree width and has aspect ratio 3.4:1.
present_w = tree_w * 1.24
present_h = present_w / 3.4
present_x = tree_x + tree_w / 2 - present_w / 2
present_bottom = tree_y + tree_h - (tree_h * 0.0390625 - 5)
present_top = present_bottom - present_h

def draw_present_layer(z_min, z_max):
    global canvas
    for col, row, left, bottom, size, z in presents:
        center = left + size / 2
        is_front = abs(center - 50) <= 10
        actual_z = 3 if is_front else 1
        if not (z_min <= actual_z <= z_max):
            continue

        pw = max(1, round(present_w * size / 100))
        ph = pw
        px = round(present_x + present_w * left / 100)
        py = round(present_bottom - present_h * bottom / 100 - ph)

        sprite = present_cell(col, row).resize(
            (pw, ph), Image.Resampling.NEAREST
        )
        canvas.alpha_composite(sprite, (px, py))

# Background presents first.
draw_present_layer(1, 1)

# Three overlapping tree sprite layers, exactly as in the website.
for col in (1, 2, 5):
    sprite = tree_cell(col).resize(
        (tree_w, tree_h), Image.Resampling.NEAREST
    )
    canvas.alpha_composite(sprite, (tree_x, tree_y))

# Foreground presents.
draw_present_layer(3, 4)

# Fine border to give the artwork a little separation from the background.
draw = ImageDraw.Draw(canvas)
draw.line((76, 520, 1124, 520), fill=(130, 175, 196, 35), width=1)

# Export an RGB PNG at the standard Open Graph dimensions.
canvas.convert("RGB").save(OUT, "PNG", optimize=True)
print(f"Created: {OUT}")
print(f"Dimensions: {W}x{H}")
print(f"File size: {OUT.stat().st_size:,} bytes")
