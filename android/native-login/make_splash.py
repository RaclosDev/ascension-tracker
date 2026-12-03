"""
Genera desde la marca sin fondo (android/native-login/marca.png: la «A.» entera, sin la diagonal del
icono, la misma que el favicon) y, con ella:

- la pantalla de arranque de la app (marca tinta sobre papel en claro, papel sobre negro en oscuro),
- la capa monocroma del icono (iconos temáticos de Android 13),
- el icono pequeño de las notificaciones (silueta blanca, el que Android tiñe),
- frontend/public/notification-badge.png, el mismo icono pequeño para los avisos web.

Se ejecuta a mano cuando cambie la marca; apply.mjs copia el resultado al proyecto de Bubblewrap.

    python android/native-login/make_splash.py
"""
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
MARK = HERE / 'marca.png'
OUT = HERE / 'res'
BADGE = ROOT / 'frontend' / 'public' / 'notification-badge.png'

INK = (15, 23, 42)        # #0f172a, la tinta de la marca en claro
PAPER = (243, 236, 220)   # #f3ecdc, el papel de la marca en oscuro

SPLASH = {'mdpi': 300, 'hdpi': 450, 'xhdpi': 600, 'xxhdpi': 900, 'xxxhdpi': 1200}
# La capa monocroma va en un lienzo de 108 dp y debe caber en el círculo central de 66 dp.
MONO = {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}
# Icono de notificación: 24 dp.
SMALL = {'mdpi': 24, 'hdpi': 36, 'xhdpi': 48, 'xxhdpi': 72, 'xxxhdpi': 96}


def mark_alpha() -> Image.Image:
    """Opacidad de la marca, recortada a su contenido."""
    alpha = Image.open(MARK).convert('RGBA').getchannel('A')
    return alpha.crop(alpha.getbbox())


def square(mark: Image.Image) -> Image.Image:
    side = max(mark.size)
    out = Image.new('L', (side, side), 0)
    out.paste(mark, ((side - mark.size[0]) // 2, (side - mark.size[1]) // 2))
    return out


def tinted(alpha: Image.Image, color) -> Image.Image:
    img = Image.new('RGBA', alpha.size, color + (0,))
    img.putalpha(alpha)
    return img


def place(mark: Image.Image, canvas: int, share: float) -> Image.Image:
    """La marca centrada, ocupando `share` del lienzo."""
    side = round(canvas * share)
    out = Image.new('RGBA', (canvas, canvas), (0, 0, 0, 0))
    m = mark.resize((side, side), Image.LANCZOS)
    out.alpha_composite(m, ((canvas - side) // 2, (canvas - side) // 2))
    return out


def main() -> None:
    alpha = square(mark_alpha())
    light, dark = tinted(alpha, INK), tinted(alpha, PAPER)
    white = tinted(alpha, (255, 255, 255))
    for density, size in SPLASH.items():
        for folder, mark in ((f'drawable-{density}', light), (f'drawable-night-{density}', dark)):
            (OUT / folder).mkdir(parents=True, exist_ok=True)
            place(mark, size, 0.5).save(OUT / folder / 'splash.png', optimize=True)
    for density, size in MONO.items():
        folder = OUT / f'mipmap-{density}'
        folder.mkdir(parents=True, exist_ok=True)
        place(white, size, 0.5).save(folder / 'ic_launcher_monochrome.png', optimize=True)
    for density, size in SMALL.items():
        folder = OUT / f'drawable-{density}'
        folder.mkdir(parents=True, exist_ok=True)
        place(white, size, 0.92).save(folder / 'ic_notification_icon.png', optimize=True)
    place(white, 96, 0.92).save(BADGE, optimize=True)
    print('Listo:', OUT)


if __name__ == '__main__':
    main()
