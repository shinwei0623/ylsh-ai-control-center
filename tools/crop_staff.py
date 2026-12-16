"""把角色設定圖裁成去背 WebP。只裁現有圖，不重新畫。

用法：
  python3 tools/crop_staff.py 圖一.png 圖二.png 圖三.png
圖一到圖三依序是內部員工 A、內部員工 B、外部顧問。
輸出寫到 office/assets/staff/。
"""
import sys
from collections import deque
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    sys.exit("需要 Pillow：python3 -m pip install pillow")

GROUPS = [
    ["stark", "natasha", "pepper", "vision", "cleant", "daredevil"],
    ["strange", "thor", "rogers", "wanda", "ultron"],
    ["caesar", "claude", "gemini"],
]
OUT = Path(__file__).resolve().parents[1] / "office" / "assets" / "staff"


def remove_background(image, tolerance=46):
    image = image.convert("RGBA")
    pixels = image.load()
    width, height = image.size
    sample = pixels[1, 1]
    seen = bytearray(width * height)
    queue = deque([(0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1)])

    def close(color):
        return color[3] > 200 and all(abs(color[i] - sample[i]) < tolerance for i in range(3))

    while queue:
        x, y = queue.popleft()
        index = y * width + x
        if seen[index]:
            continue
        seen[index] = 1
        color = pixels[x, y]
        if not close(color):
            continue
        pixels[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < width and 0 <= ny < height and not seen[ny * width + nx]:
                queue.append((nx, ny))
    return image


def ink_bands(image):
    rgb = image.convert("RGB")
    pixels = rgb.load()
    width, height = image.size
    background = pixels[2, 2]
    scores = []
    for y in range(height):
        ink = 0
        for x in range(0, width, 4):
            color = pixels[x, y]
            if sum(abs(color[i] - background[i]) for i in range(3)) > 40:
                ink += 1
        scores.append(ink)
    bands = []
    start = None
    for y, score in enumerate(scores + [0]):
        if score > 6 and start is None:
            start = y
        elif score <= 6 and start is not None:
            if y - start > 20:
                bands.append((start, y))
            start = None
    return bands


def character_slice(image):
    bands = ink_bands(image)
    people = max(bands, key=lambda band: band[1] - band[0])
    nameplates = bands[-1]
    top = max(0, people[0] - 2)
    bottom = nameplates[0] - 6
    if bottom <= top:
        sys.exit("人物範圍不對")
    return image.crop((0, top, image.width, bottom))


def column_spans(image):
    pixels = image.load()
    width, height = image.size
    hits = [any(pixels[x, y][3] > 20 for y in range(height)) for x in range(width)]
    spans = []
    start = None
    for x, hit in enumerate(hits + [False]):
        if hit and start is None:
            start = x
        if not hit and start is not None:
            if x - start > 40:
                spans.append((start, x))
            start = None
    return spans


def head_valleys(image, expected):
    pixels = image.load()
    width, height = image.size
    chosen = None
    for head in range(140, 300, 20):
        counts = [
            sum(1 for y in range(min(head, height)) if pixels[x, y][3] > 30)
            for x in range(width)
        ]
        radius = 8
        smooth = []
        for x in range(width):
            window = counts[max(0, x - radius):x + radius + 1]
            smooth.append(sum(window) / len(window))
        found = []
        start = None
        for x, value in enumerate(smooth + [99]):
            if value < 4 and start is None:
                start = x
            elif value >= 4 and start is not None:
                if x - start > 6 and 20 < start and x < width - 20:
                    found.append((start + x - 1) // 2)
                start = None
        clustered = []
        for valley in found:
            if clustered and valley - clustered[-1] < 70:
                clustered[-1] = valley
            else:
                clustered.append(valley)
        if not clustered:
            continue
        distance = abs(len(clustered) - (expected - 1))
        if chosen is None or distance < chosen[0] or (distance == chosen[0] and head < chosen[2]):
            chosen = (distance, clustered, head)
    return chosen[1] if chosen else []


def snap_to_gap(image, valley):
    pixels = image.load()
    height = image.size[1]
    best_x = valley
    best = None
    for x in range(max(8, valley - 36), min(image.size[0] - 8, valley + 37)):
        ink = sum(1 for y in range(height) if pixels[x, y][3] > 20)
        if best is None or ink < best:
            best = ink
            best_x = x
    return best_x


def segments(image, expected):
    spans = column_spans(image)
    if len(spans) == expected:
        return spans
    valleys = head_valleys(image, expected)
    if len(valleys) + 1 == expected:
        valleys = [snap_to_gap(image, valley) for valley in valleys]
        edges = [0, *valleys, image.width]
        return list(zip(edges, edges[1:]))
    if len(valleys) + 1 == expected + 1:
        edges = [0, *valleys[:-1], image.width]
        return list(zip(edges, edges[1:]))
    sys.exit(f"切出 {len(spans)} 段直欄、{len(valleys) + 1} 段頭部，預期 {expected} 人")


def keep_person(image):
    pixels = image.load()
    width, height = image.size
    seen = bytearray(width * height)
    groups = []
    for y in range(height):
        for x in range(width):
            index = y * width + x
            if seen[index] or pixels[x, y][3] < 20:
                continue
            queue = deque([(x, y)])
            seen[index] = 1
            cells = []
            while queue:
                cx, cy = queue.popleft()
                cells.append((cx, cy))
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < width and 0 <= ny < height:
                        neighbor = ny * width + nx
                        if not seen[neighbor] and pixels[nx, ny][3] >= 20:
                            seen[neighbor] = 1
                            queue.append((nx, ny))
            groups.append(cells)
    if not groups:
        return image
    largest = max(len(group) for group in groups)
    for group in groups:
        xs = [x for x, _ in group]
        ys = [y for _, y in group]
        touches_side = min(xs) <= 3 or max(xs) >= width - 4
        short = max(ys) - min(ys) <= 8
        if short or (touches_side and len(group) < largest * 0.35):
            for x, y in group:
                pixels[x, y] = (0, 0, 0, 0)
    return image


def main():
    if len(sys.argv) != 4:
        sys.exit("請依序給三張角色設定圖")
    OUT.mkdir(parents=True, exist_ok=True)
    for path, names in zip(sys.argv[1:], GROUPS):
        sheet = remove_background(character_slice(Image.open(path)))
        pieces = segments(sheet, len(names))
        for (left, right), name in zip(pieces, names):
            crop = sheet.crop((max(0, left + 2), 0, min(sheet.width, right - 2), sheet.height))
            box = crop.getbbox()
            if not box:
                sys.exit(f"{name} 裁完是空的")
            crop = keep_person(crop.crop(box))
            box = crop.getbbox()
            if not box:
                sys.exit(f"{name} 清完邊角後是空的")
            crop = crop.crop(box)
            crop.thumbnail((640, 860))
            crop.save(OUT / f"{name}.webp", "WEBP", quality=82, method=6)
            print(name, crop.size, f"x={left}-{right}")


if __name__ == "__main__":
    main()
