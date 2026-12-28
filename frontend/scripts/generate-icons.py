from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT_PATH = ROOT / "node_modules/@expo-google-fonts/yuji-syuku/400Regular/YujiSyuku_400Regular.ttf"

SKY_TOP = (206, 229, 250)       # #CEE5FA Tenki zenith
SKY_MID = (227, 239, 251)       # #E3EFFB Tenki mid sky
SKY_HORIZON = (246, 239, 232)   # #F6EFE8 Warm sunlit cloud-horizon
SUN_GLOW = (255, 240, 206)      # #FFF0CE Soft sunbreak halo
CLOUD_WHITE = (255, 255, 255)   # #FFFFFF Sunlit cumulus crest
CLOUD_SHADOW = (191, 215, 238)  # #BFD7EE Cool cloud underside
TORII_VERMILION = (158, 55, 18) # #9E3712 Tenki accent vermilion
SEAL_INK = (250, 251, 253)      # #FAFBFD Tenki accentInk
SHADOW_COBALT = (17, 34, 56)    # #112238 Ambient cobalt shadow

SIZE = 1024


def lerp_rgb(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return (
        int(round(a[0] + (b[0] - a[0]) * t)),
        int(round(a[1] + (b[1] - a[1]) * t)),
        int(round(a[2] + (b[2] - a[2]) * t)),
    )


def draw_tenki_sky() -> Image.Image:
    base = Image.new("RGBA", (SIZE, SIZE))
    draw = ImageDraw.Draw(base)
    mid_y = int(SIZE * 0.58)
    for y in range(SIZE):
        if y <= mid_y:
            color = lerp_rgb(SKY_TOP, SKY_MID, y / max(1, mid_y))
        else:
            color = lerp_rgb(SKY_MID, SKY_HORIZON, (y - mid_y) / max(1, SIZE - mid_y))
        draw.line([(0, y), (SIZE, y)], fill=(*color, 255))

    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse((460, -140, 1180, 580), fill=(*SUN_GLOW, 130))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=90))
    return Image.alpha_composite(base, glow)


def draw_sunbeams_and_clouds(img: Image.Image) -> Image.Image:
    beams = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(beams)
    bdraw.polygon([(660, 0), (830, 0), (420, SIZE), (200, SIZE)], fill=(255, 251, 240, 38))
    bdraw.polygon([(860, 0), (1010, 0), (650, SIZE), (480, SIZE)], fill=(255, 251, 240, 28))
    img = Image.alpha_composite(img, beams)

    clouds = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(clouds)
    shadow_puffs = [
        (-80, 740, 340, 1120),
        (180, 670, 620, 1100),
        (480, 610, 960, 1100),
        (740, 660, 1140, 1120),
    ]
    for box in shadow_puffs:
        cdraw.ellipse(box, fill=(*CLOUD_SHADOW, 210))

    white_puffs = [
        (-40, 780, 320, 1140),
        (210, 705, 610, 1120),
        (510, 645, 950, 1120),
        (760, 700, 1140, 1140),
    ]
    for box in white_puffs:
        cdraw.ellipse(box, fill=(*CLOUD_WHITE, 244))
    cdraw.rectangle((0, 880, SIZE, SIZE), fill=(*CLOUD_WHITE, 235))
    return Image.alpha_composite(img, clouds)


def draw_vermilion_seal(img: Image.Image) -> Image.Image:
    stamp_size = 616
    margin = (SIZE - stamp_size) // 2
    outer = (margin, margin - 18, margin + stamp_size, margin - 18 + stamp_size)

    shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    sbox = (outer[0], outer[1] + 22, outer[2], outer[3] + 22)
    sdraw.rounded_rectangle(sbox, radius=104, fill=(*SHADOW_COBALT, 54))
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=30))
    img = Image.alpha_composite(img, shadow)

    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.rounded_rectangle(outer, radius=96, fill=(*TORII_VERMILION, 255))

    inset = 28
    inner = (outer[0] + inset, outer[1] + inset, outer[2] - inset, outer[3] - inset)
    draw.rounded_rectangle(inner, radius=68, outline=(*SEAL_INK, 235), width=11)

    font = ImageFont.truetype(str(FONT_PATH), 400)
    glyph = "書"
    bbox = draw.textbbox((0, 0), glyph, font=font)
    gw = bbox[2] - bbox[0]
    gh = bbox[3] - bbox[1]
    cx = (outer[0] + outer[2]) / 2
    cy = (outer[1] + outer[3]) / 2
    tx = cx - gw / 2 - bbox[0]
    ty = cy - gh / 2 - bbox[1] - 8
    draw.text((tx, ty), glyph, font=font, fill=(*SEAL_INK, 255))
    return Image.alpha_composite(img, layer)


def draw_shinkai_icon() -> Image.Image:
    img = draw_tenki_sky()
    img = draw_sunbeams_and_clouds(img)
    img = draw_vermilion_seal(img)
    return img.convert("RGB")


def save_resized(img: Image.Image, target: Path, px: int) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    out = img if px == SIZE else img.resize((px, px), Image.Resampling.LANCZOS)
    out.save(target, format="PNG", optimize=True)


def main() -> None:
    icon = draw_shinkai_icon()
    save_resized(icon, ROOT / "assets/icon.png", 1024)
    save_resized(icon, ROOT / "assets/adaptive-icon.png", 1024)
    save_resized(icon, ROOT / "assets/favicon.png", 64)
    save_resized(icon, ROOT / "public/apple-touch-icon.png", 180)
    save_resized(icon, ROOT / "public/icon-192.png", 192)
    save_resized(icon, ROOT / "public/icon-512.png", 512)
    save_resized(icon, ROOT / "public/favicon.png", 64)
    print("Generated all Japun Shinkai Tenki icons successfully.")


if __name__ == "__main__":
    main()
