"""Render the sample receipt and app icons.

The receipt is a lossless PNG with large, high-contrast type so Tesseract can
read the subtotal and tip. Re-run from the repo root:

    python3 scripts/render-assets.py
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
INTER = "/usr/share/fonts/truetype/macos/Inter-Regular.ttf"
INTER_MED = "/usr/share/fonts/truetype/macos/Inter-Medium.ttf"
INTER_BOLD = "/usr/share/fonts/truetype/macos/Inter-Bold.ttf"
MONO = "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Medium.ttf"

INK = "#161616"
MUTE = "#5E5A55"
RULE = "#D9D3CB"
PAPER = "#FFFEFB"
COPPER = "#C65D32"
CREAM = "#FBF6EE"


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def render_receipt() -> None:
    width, height = 900, 1480
    image = Image.new("RGB", (width, height), PAPER)
    draw = ImageDraw.Draw(image)
    title = font(INTER_BOLD, 46)
    body = font(INTER, 30)
    small = font(INTER, 24)
    label = font(INTER_MED, 30)
    strong = font(INTER_BOLD, 32)
    mono = font(MONO, 30)
    mono_strong = font(MONO, 32)

    y = 78

    def center(text: str, face: ImageFont.FreeTypeFont, fill: str = INK, gap: int = 14) -> None:
        nonlocal y
        bbox = draw.textbbox((0, 0), text, font=face)
        draw.text(((width - (bbox[2] - bbox[0])) / 2, y), text, font=face, fill=fill)
        y += (bbox[3] - bbox[1]) + gap

    def rule() -> None:
        nonlocal y
        y += 8
        draw.line((64, y, width - 64, y), fill=RULE, width=2)
        y += 28

    def row(
        left: str,
        right: str,
        left_font: ImageFont.FreeTypeFont = body,
        right_font: ImageFont.FreeTypeFont = mono,
        fill: str = INK,
        gap: int = 20,
    ) -> None:
        nonlocal y
        draw.text((64, y), left, font=left_font, fill=fill)
        bbox = draw.textbbox((0, 0), right, font=right_font)
        draw.text((width - 64 - (bbox[2] - bbox[0]), y), right, font=right_font, fill=fill)
        y += max(bbox[3] - bbox[1], 32) + gap

    center("THE COPPER TAP", title, gap=10)
    center("142 Mercer Street", small, MUTE, 6)
    center("New York, NY 10012", small, MUTE, 8)
    rule()
    row("Server Alex", "Table 14", small, small, INK, 8)
    row("Dec 2, 2026", "9:42 PM", small, small, INK, 8)
    rule()
    row("Draft Lager", "8.00")
    row("Draft Lager", "8.00")
    row("Smash Burger", "17.00")
    row("Fries", "6.00")
    rule()
    row("Subtotal", "39.00", label, mono)
    row("Tax", "3.46", label, mono)
    row("Total", "42.46", strong, mono_strong)
    y += 8
    row("Tip", "8.00", strong, mono_strong)
    row("Amount Due", "50.46", strong, mono_strong)
    y += 18
    center("Suggested", small, MUTE, 16)
    row("18%", "7.02", body, mono, MUTE, 12)
    row("20%", "7.80", body, mono, MUTE, 12)
    row("22%", "8.58", body, mono, MUTE, 12)
    y += 24
    center("Thank you", small, MUTE, 0)

    out = ROOT / "assets" / "samples"
    out.mkdir(parents=True, exist_ok=True)
    image.save(out / "copper-tap-receipt.png", "PNG")


def render_mark(size: int, background: str | None) -> Image.Image:
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0) if background is None else background)
    draw = ImageDraw.Draw(image)
    if background is None:
        inset = int(size * 0.16)
        draw.rounded_rectangle(
            (inset, inset, size - inset, size - inset),
            radius=int(size * 0.18),
            fill=COPPER,
        )
    face = font(INTER_BOLD, int(size * 0.46))
    text = "T"
    bbox = draw.textbbox((0, 0), text, font=face)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text(((size - tw) / 2, (size - th) / 2 - bbox[1] - size * 0.02), text, font=face, fill=CREAM)
    return image


def render_icons() -> None:
    # RGB, no alpha channel. App Store rejects an iOS icon that still has one.
    icon = render_mark(1024, COPPER).convert("RGB")
    icon.save(ROOT / "assets" / "icon.png", "PNG")
    render_mark(1024, None).save(ROOT / "assets" / "android-icon-foreground.png", "PNG")
    render_mark(1024, None).save(ROOT / "assets" / "splash-icon.png", "PNG")
    Image.new("RGBA", (1024, 1024), COPPER).save(ROOT / "assets" / "android-icon-background.png", "PNG")
    # Monochrome: white mark on transparent, used as the Android themed icon.
    mono = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    draw = ImageDraw.Draw(mono)
    face = font(INTER_BOLD, 470)
    bbox = draw.textbbox((0, 0), "T", font=face)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text(((1024 - tw) / 2, (1024 - th) / 2 - bbox[1] - 20), "T", font=face, fill="#FFFFFF")
    mono.save(ROOT / "assets" / "android-icon-monochrome.png", "PNG")
    icon.resize((48, 48), Image.Resampling.LANCZOS).save(ROOT / "assets" / "favicon.png", "PNG")


if __name__ == "__main__":
    render_receipt()
    render_icons()
    print("wrote receipt and icons")
