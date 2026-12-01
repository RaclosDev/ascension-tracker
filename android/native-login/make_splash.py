"""
Genera desde el logo (frontend/public/pwa-logo.png) la marca «A.» sin fondo y, con ella:

- la pantalla de arranque de la app (marca tinta sobre papel en claro, papel sobre negro en oscuro),
- la capa monocroma del icono (iconos temáticos de Android 13),
- el icono pequeño de las notificaciones (silueta blanca, el que Android tiñe),
- frontend/public/notification-badge.png, el mismo icono pequeño para los avisos web.

El logo parte el cuadrado en diagonal (papel arriba, tinta abajo) y la «A.» cambia de color al
cruzarla: la marca es lo oscuro por encima de la diagonal y lo claro por debajo.
Se ejecuta a mano cuando cambie el logo; apply.mjs copia el resultado al proyecto de Bubblewrap.

    python android/native-login/make_splash.py
"""
from pathlib import Path
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
LOGO = ROOT / 'frontend' / 'public' / 'pwa-logo.png'
OUT = HERE / 'res'
BADGE = ROOT / 'frontend' / 'public' / 'notification-badge.png'

INK = (15, 23, 42)        # #0f172a, la tinta de la marca en claro
PAPER = (243, 236, 220)   # #f3ecdc, el papel de la marca en oscuro

SPLASH = {'mdpi': 300, 'hdpi': 450, 'xhdpi': 600, 'xxhdpi': 900, 'xxxhdpi': 1200}
# La capa monocroma va en un lienzo de 108 dp y debe caber en el círculo central de 66 dp.
MONO = {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}
# Icono de notificación: 24 dp.
SMALL = {'mdpi': 24, 'hdpi': 36, 'xhdpi': 48, 'xxhdpi': 72, 'xxxhdpi': 96}


def lum(c) -> float:
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]


def diagonal(px, size):
    """La recta de la diagonal (y = a·x + b), medida en las columnas sin marca a izquierda y derecha."""
    points = []
    for x in list(range(10, size // 4)) + list(range(size - size // 8, size - 10)):
        for y in range(size - 1, 0, -1):
            if lum(px[x, y - 1]) > 160 and lum(px[x, y]) < 100:
                points.append((x, y))
                break
    n = len(points)
    mx = sum(p[0] for p in points) / n
    my = sum(p[1] for p in points) / n
    a = sum((p[0] - mx) * (p[1] - my) for p in points) / sum((p[0] - mx) ** 2 for p in points)
    return a, my - a * mx


def mark_alpha() -> Image.Image:
    """Opacidad de la marca: 1 en la «A.», 0 en el fondo, con el suavizado de los bordes."""
    src = Image.open(LOGO).convert('RGB')
    size = src.size[0]
    px = src.load()
    a, b = diagonal(px, size)
    light, dark = lum(PAPER), lum(INK)
    alpha = Image.new('L', src.size)
    out = alpha.load()
    for y in range(size):
        for x in range(size):
            ink = (light - lum(px[x, y])) / (light - dark)  # 1 tinta, 0 papel
            below = y > a * x + b + 0.5
            value = 1 - ink if below else ink
            out[x, y] = max(0, min(255, round(value * 255)))
    # El grano del papel deja una opacidad tenue en todo el fondo: se estira el contraste. La
    # mediana borra la línea de un par de píxeles que deja el suavizado de la diagonal.
    alpha = alpha.point(lambda v: 0 if v < 70 else 255 if v > 185 else round((v - 70) * 255 / 115))
    alpha = alpha.filter(ImageFilter.MedianFilter(7))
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
