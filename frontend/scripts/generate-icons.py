from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT_PATH = ROOT / "node_modules/@expo-google-fonts/yuji-syuku/400Regular/YujiSyuku_400Regular.ttf"

WASHI_BG = (243, 237, 224)       # #F3EDE0
WAVE_LINE = (216, 206, 186)      # #D8CEBA
VERMILION = (184, 52, 36)        # #B83424
PAPER_CREAM = (250, 246, 236)    # #FAF6EC

SIZE = 1024


def draw_seigaiha(draw: ImageDraw.ImageDraw) -> None:
    tile = 220
    radii = (108, 82, 56, 30)
    for row in range(-1, (SIZE // 110) + 3):
        y = row * 110
        offset = (tile // 2) if row % 2 else 0
        for col in range(-1, (SIZE // tile) + 3):
            cx = col * tile + offset
            for r in radii:
                bbox = (cx - r, y - r, cx + r, y + r)
                draw.arc(bbox, start=180, end=360, fill=WAVE_LINE, width=4)


def draw_hanko_icon() -> Image.Image:
    img = Image.new("RGB", (SIZE, SIZE), WASHI_BG)
    draw = ImageDraw.Draw(img)
    draw_seigaiha(draw)

    stamp_size = 700
    margin = (SIZE - stamp_size) // 2
    outer = (margin, margin, margin + stamp_size, margin + stamp_size)
    draw.rounded_rectangle(outer, radius=46, fill=VERMILION)

    inset = 28
    inner = (outer[0] + inset, outer[1] + inset, outer[2] - inset, outer[3] - inset)
    draw.rounded_rectangle(inner, radius=24, outline=PAPER_CREAM, width=10)

    font = ImageFont.truetype(str(FONT_PATH), 455)
    glyph = "書"
    bbox = draw.textbbox((0, 0), glyph, font=font)
    gw = bbox[2] - bbox[0]
    gh = bbox[3] - bbox[1]
    tx = (SIZE - gw) / 2 - bbox[0]
    ty = (SIZE - gh) / 2 - bbox[1] - 10
    draw.text((tx, ty), glyph, font=font, fill=PAPER_CREAM)
    return img


def save_resized(img: Image.Image, target: Path, px: int) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    out = img if px == SIZE else img.resize((px, px), Image.Resampling.LANCZOS)
    out.save(target, format="PNG", optimize=True)


def main() -> None:
    icon = draw_hanko_icon()
    save_resized(icon, ROOT / "assets/icon.png", 1024)
    save_resized(icon, ROOT / "assets/adaptive-icon.png", 1024)
    save_resized(icon, ROOT / "assets/favicon.png", 64)
    save_resized(icon, ROOT / "public/apple-touch-icon.png", 180)
    save_resized(icon, ROOT / "public/icon-192.png", 192)
    save_resized(icon, ROOT / "public/icon-512.png", 512)
    save_resized(icon, ROOT / "public/favicon.png", 64)
    print("Generated all Japun hanko icons successfully.")


if __name__ == "__main__":
    main()
