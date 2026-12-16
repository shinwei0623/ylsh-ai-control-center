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


def background(image):
    px = image.convert("RGBA").load()
    width, height = image.size
    seen = bytearray(width * height)
    queue = deque()
    for x, y in [(0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1)]:
        queue.append((x, y))
    sample = px[0, 0]

    def close(color):
        return all(abs(color[i] - sample[i]) < 28 for i in range(3)) and color[3] > 200

    while queue:
        x, y = queue.popleft()
        index = y * width + x
        if seen[index]:
            continue
        seen[index] = 1
        color = px[x, y]
        if not close(color):
            continue
        px[x, y] = (color[0], color[1], color[2], 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < width and 0 <= ny < height and not seen[ny * width + nx]:
                queue.append((nx, ny))
    return image


def columns(image):
    px = image.load()
    width, height = image.size
    hits = []
    for x in range(width):
        hits.append(any(px[x, y][3] > 20 for y in range(height)))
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


def main():
    if len(sys.argv) != 4:
        sys.exit("請依序給三張角色設定圖")
    OUT.mkdir(parents=True, exist_ok=True)
    for path, names in zip(sys.argv[1:], GROUPS):
        image = background(Image.open(path).convert("RGBA"))
        # 名字牌在下半部，人物在上半部。先取上半再分欄。
        top = image.crop((0, 0, image.width, int(image.height * 0.72)))
        spans = columns(top)
        if len(spans) < len(names):
            sys.exit(f"{path} 只找到 {len(spans)} 個人物，預期 {len(names)}")
        spans = spans[: len(names)]
        for (left, right), name in zip(spans, names):
            crop = top.crop((max(0, left - 8), 0, min(top.width, right + 8), top.height))
            box = crop.getbbox()
            if not box:
                continue
            crop = crop.crop(box)
            crop.thumbnail((640, 860))
            crop.save(OUT / f"{name}.webp", "WEBP", quality=82, method=6)
            print(name, crop.size)


if __name__ == "__main__":
    main()
