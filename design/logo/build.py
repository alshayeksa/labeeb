"""Builds Labeeb's logo files and the desktop app icons.

The wordmark is the name set in Reem Kufi 500, stretched to 1.4 of its height,
with LABEEB in Space Grotesk 700 above the short letters, white on Edge's
blue-to-green gradient. Icons of 48 px and smaller drop LABEEB, which cannot be
read at that size.

Run: python design/logo/build.py
Needs Microsoft Edge (to rasterise the HTML), Pillow, and a network connection
for the two Google Fonts.
"""
import subprocess
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = HERE / "out"
ICONS = ROOT / "src-tauri" / "icons"
ANDROID = ROOT / "android"
IOS = ROOT / "ios" / "Labeeb" / "Assets.xcassets"
SITE = ROOT / "labeeb-wbsite" / "assets"
ASSETS = ROOT / "src" / "assets"
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")

GRADIENT = "linear-gradient(135deg, #0C59A4 0%, #1B9DE2 60%, #2FC59B 100%)"
FONTS = (
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?'
    'family=Reem+Kufi:wght@500&family=Space+Grotesk:wght@700&family=Tajawal:wght@400;500;800&display=swap">'
)


def word(size: float, latin: bool) -> str:
    """The wordmark at an Arabic font size in px; the Latin line scales with it."""
    k = size / 44
    latin_line = (
        f'<span dir="ltr" style="position:absolute;left:{2 * k}px;top:{14 * k}px;'
        f"font-family:'Space Grotesk',sans-serif;font-weight:700;font-size:{6 * k}px;"
        f'letter-spacing:{1.2 * k}px;line-height:1">LABEEB</span>'
        if latin
        else ""
    )
    return (
        f'<div style="position:relative;display:inline-block;padding-top:{21 * k if latin else 0}px;color:#fff">'
        f"{latin_line}"
        f"<span style=\"display:block;font-family:'Reem Kufi',sans-serif;font-weight:500;"
        f'font-size:{size}px;line-height:1;transform:scaleY(1.4);transform-origin:bottom">لبيب</span></div>'
    )


def tile(latin: bool, inset: int, radius: int = 224) -> str:
    """A 1024 px icon: the gradient square, `inset` px clear on each side."""
    side = 1024 - 2 * inset
    scale = side / 1024
    size, lift = (352, 80) if latin else (430, -110)
    return page(
        1024,
        1024,
        "transparent",
        f'<div style="position:absolute;left:{inset}px;top:{inset}px;width:{side}px;height:{side}px;'
        f"border-radius:{radius * scale}px;background:{GRADIENT};display:flex;align-items:center;"
        f'justify-content:center;overflow:hidden"><div style="transform:scale({scale});'
        f'padding-{"bottom" if lift > 0 else "top"}:{abs(lift)}px">{word(size, latin)}</div></div>',
    )


def banner() -> str:
    """The picture at the top of the About panel."""
    return page(
        1672,
        941,
        GRADIENT,
        '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;'
        f'padding-bottom:70px">{word(330, True)}</div>',
    )


def wordmark() -> str:
    """The wordmark alone, white on the gradient, for use outside the app."""
    return page(
        1600,
        800,
        GRADIENT,
        '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;'
        f'padding-bottom:60px">{word(300, True)}</div>',
    )


def feature(arabic: bool) -> str:
    """Google Play's 1024 x 500 feature graphic: the icon beside the name and two lines."""
    name, first, second = (
        ("لبيب", "متصفح عربي أولًا", "قراءة هادئة ومساعد ذكي")
        if arabic
        else ("Labeeb", "The Arabic-first browser", "Calm reading, AI assistant")
    )
    icon = (
        f'<div style="width:240px;height:240px;flex:none;border-radius:54px;background:{GRADIENT};display:flex;'
        f'align-items:center;justify-content:center;box-shadow:0 18px 50px #0008"><div style="padding-bottom:19px">'
        f"{word(82.5, True)}</div></div>"
    )
    text = (
        f'<div style="display:flex;flex-direction:column;gap:6px;text-align:start">'
        f'<div style="font-size:104px;font-weight:800;line-height:1.15;color:#F2F6FA">{name}</div>'
        f'<div style="font-size:33px;font-weight:400;color:#AEBBC8">{first}</div>'
        f'<div style="font-size:33px;font-weight:500;color:#4FD6B4">{second}</div></div>'
    )
    return page(
        1024,
        500,
        "radial-gradient(ellipse at 80% 0%, #15304A 0%, #0B1220 60%)",
        f'<div dir="{"rtl" if arabic else "ltr"}" style="position:absolute;inset:0;display:flex;align-items:center;'
        f"justify-content:center;gap:70px;flex-direction:row-reverse;font-family:Tajawal,sans-serif\">{text}{icon}</div>",
    )


def page(width: int, height: int, background: str, body: str) -> str:
    return (
        f'<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">{FONTS}'
        f"<style>html,body{{margin:0;width:{width}px;height:{height}px;overflow:hidden;"
        f"background:{background}}}</style></head><body>{body}</body></html>"
    )


def render(name: str, html: str, width: int, height: int) -> Image.Image:
    source = OUT / f"{name}.html"
    target = OUT / f"{name}.png"
    source.write_text(html, encoding="utf-8")
    target.unlink(missing_ok=True)
    subprocess.run(
        [
            str(EDGE),
            "--headless",
            "--disable-gpu",
            "--hide-scrollbars",
            "--force-device-scale-factor=1",
            "--default-background-color=00000000",
            "--virtual-time-budget=8000",
            f"--window-size={width},{height}",
            f"--screenshot={target}",
            source.as_uri(),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    image = Image.open(target).convert("RGBA")
    assert image.size == (width, height), (name, image.size)
    return image


def fit(image: Image.Image, size: int) -> Image.Image:
    return image.resize((size, size), Image.LANCZOS)


def main() -> None:
    if not EDGE.exists():
        sys.exit(f"Microsoft Edge not found at {EDGE}")
    OUT.mkdir(exist_ok=True)

    # Windows and in-app tiles keep a small clear edge; macOS icons sit on the
    # 824 px grid inside a 1024 px canvas.
    full = render("icon-full", tile(True, 24), 1024, 1024)
    small = render("icon-small", tile(False, 24), 1024, 1024)
    mac_full = render("icon-mac-full", tile(True, 100), 1024, 1024)
    mac_small = render("icon-mac-small", tile(False, 100), 1024, 1024)
    edge_full = render("icon-bleed-full", tile(True, 0), 1024, 1024)
    edge_small = render("icon-bleed-small", tile(False, 0), 1024, 1024)
    square_full = render("icon-square-full", tile(True, 0, 0), 1024, 1024)
    about = render("about", banner(), 1672, 941)
    render("wordmark", wordmark(), 1600, 800)

    def pick(size: int) -> Image.Image:
        return fit(small if size <= 48 else full, size)

    for name, size in [
        ("32x32.png", 32),
        ("64x64.png", 64),
        ("128x128.png", 128),
        ("128x128@2x.png", 256),
        ("icon.png", 512),
        ("Square30x30Logo.png", 30),
        ("Square44x44Logo.png", 44),
        ("Square71x71Logo.png", 71),
        ("Square89x89Logo.png", 89),
        ("Square107x107Logo.png", 107),
        ("Square142x142Logo.png", 142),
        ("Square150x150Logo.png", 150),
        ("Square284x284Logo.png", 284),
        ("Square310x310Logo.png", 310),
        ("StoreLogo.png", 50),
    ]:
        pick(size).save(ICONS / name, optimize=True)

    ico_sizes = [16, 24, 32, 48, 64, 128, 256]
    frames = [pick(size) for size in ico_sizes]
    frames[-1].save(
        ICONS / "icon.ico",
        format="ICO",
        sizes=[(size, size) for size in ico_sizes],
        append_images=frames[:-1],
    )

    mac_sizes = [16, 32, 64, 128, 256, 512, 1024]
    mac_frames = [fit(mac_small if size <= 64 else mac_full, size) for size in mac_sizes]
    mac_frames[-1].save(ICONS / "icon.icns", format="ICNS", append_images=mac_frames[:-1])

    fit(edge_full, 256).save(ASSETS / "labeeb-logo.png", optimize=True)
    fit(edge_small, 96).save(ASSETS / "labeeb-mark.png", optimize=True)
    about.convert("RGB").save(ASSETS / "labeeb-about.png", optimize=True)

    # Phones: the stores and iOS round the corners themselves, so those get
    # the opaque square; Android draws its launcher icon as given.
    res = ANDROID / "app" / "src" / "main" / "res"
    fit(full, 512).save(res / "mipmap-xxxhdpi" / "ic_launcher.png", optimize=True)
    fit(edge_full, 256).save(res / "drawable-nodpi" / "logo.png", optimize=True)
    for language in ["ar", "en-US"]:
        images = ANDROID / "fastlane" / "metadata" / "android" / language / "images"
        fit(square_full, 512).convert("RGB").save(images / "icon.png", optimize=True)
        graphic = render(f"feature-{language}", feature(language == "ar"), 1024, 500)
        graphic.convert("RGB").save(images / "featureGraphic.png", optimize=True)
    square_full.convert("RGB").save(IOS / "AppIcon.appiconset" / "icon.png", optimize=True)
    fit(square_full, 256).convert("RGB").save(IOS / "Logo.imageset" / "logo.png", optimize=True)
    fit(edge_full, 256).save(SITE / "logo.png", optimize=True)


if __name__ == "__main__":
    main()
