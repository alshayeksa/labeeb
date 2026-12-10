"""Draws Labeeb's logo concepts as SVG files. Run: python build.py"""
import io
STEEL, MINT, CORAL, YELLOW = '#547C90', '#B4DDD5', '#F48173', '#F6C94C'   # the four colours of the Wareef mark
PAPER, SLATE = '#FBF9F4', '#1F323D'

def star(cx, cy, r):
    a, b = round(r * .09, 1), round(r * .32, 1)
    return (f"M{cx} {cy-r} C{cx+a} {cy-b} {cx+b} {cy-a} {cx+r} {cy} C{cx+b} {cy+a} {cx+a} {cy+b} {cx} {cy+r} "
            f"C{cx-a} {cy+b} {cx-b} {cy+a} {cx-r} {cy} C{cx-b} {cy-a} {cx-a} {cy-b} {cx} {cy-r} Z")

def glyph(n, c):
    """c: the four colours in order (main, soft, warm, spark)."""
    main, soft, warm, spark = c
    if n == 1:   # a spark that turns: four blades, one per colour
        blade = "M256 270 L256 40 Q282 150 362 150 Z"
        return ''.join(f'<path d="{blade}" fill="{colour}" transform="rotate({angle} 256 256)"/>' for angle, colour in zip((0, 90, 180, 270), (main, warm, soft, spark)))
    if n == 2:   # the letter lam, built of rounded strokes, with a spark for its companion
        stroke = 'fill="none" stroke-width="68" stroke-linecap="round"'
        return (f'<path d="M250 372 C196 372 160 344 162 282" stroke="{soft}" {stroke}/>'
                f'<path d="M336 292 C332 352 294 372 250 372" stroke="{warm}" {stroke}/>'
                f'<path d="M346 92 L336 292" stroke="{main}" {stroke}/>'
                f'<path d="{star(176, 168, 58)}" fill="{spark}"/>')
    arc = lambda r, colour: f'<path d="M{256-r} 214 A{r} {r} 0 0 0 {256+r} 214" fill="none" stroke="{colour}" stroke-width="42" stroke-linecap="round"/>'
    return arc(188, main) + arc(128, soft) + arc(68, warm) + f'<path d="{star(256, 140, 50)}" fill="{spark}"/>'

def icon(n, dark=False):
    colours = (MINT, STEEL, CORAL, YELLOW) if dark else (STEEL, MINT, CORAL, YELLOW)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="116" fill="{SLATE if dark else PAPER}"/>'
            f'{glyph(n, colours)}</svg>')

def mono(n, colour=SLATE):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">{glyph(n, (colour,) * 4)}</svg>'

NAMES = {1: 'spark', 2: 'lam', 3: 'horizon'}
if __name__ == '__main__':
    for n, name in NAMES.items():
        io.open(f'{n}-{name}.svg', 'w', encoding='utf-8').write(icon(n))
        io.open(f'{n}-{name}-dark.svg', 'w', encoding='utf-8').write(icon(n, True))
        io.open(f'{n}-{name}-mono.svg', 'w', encoding='utf-8').write(mono(n))
