"""
CET4-OS 像素风 PNG 图标生成器（零外部三方依赖，仅用 Python 标准库）
输出：
  - assets/icons/apple-touch-icon-180.png  (180x180, iPad/iPhone 主屏幕图标)
  - assets/icons/icon-192.png            (192x192, PWA 标准图标)
  - assets/icons/icon-512.png            (512x512, PWA 高清启动/安装图标)
"""
from pathlib import Path
import struct
import zlib


def _png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def encode_rgba_png(width: int, height: int, rgba_bytes: bytearray) -> bytes:
    """将宽*高*4 字节的 RGBA 缓冲区编码为标准 PNG 文件字节流"""
    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)  # Filter type 0: None
        start = y * stride
        raw_rows.extend(rgba_bytes[start : start + stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=9)

    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", idat)
        + _png_chunk(b"IEND", b"")
    )


PIXEL_GRID_16X16 = [
    "................",
    ".##############.",
    ".#CCCCCCCCCCCC#.",
    ".#C..........C#.",
    ".#C..AAAAAA..C#.",
    ".#C.AA....AA.C#.",
    ".#C.A..CC..A.C#.",
    ".#C.A.CCCC.A.C#.",
    ".#C.A..CC..A.C#.",
    ".#C.AA....AA.C#.",
    ".#C..AAAAAA..C#.",
    ".#C..........C#.",
    ".#C..GGGGGG..C#.",
    ".#CCCCCCCCCCCC#.",
    ".##############.",
    "................",
]

PALETTE = {
    ".": (11, 16, 23, 255),
    "#": (38, 53, 72, 255),
    "C": (34, 211, 238, 255),
    "A": (245, 158, 11, 255),
    "G": (52, 211, 153, 255),
}


def build_pixel_icon(size: int) -> bytes:
    buf = bytearray(size * size * 4)
    grid_n = len(PIXEL_GRID_16X16)
    cell = max(1, size // grid_n)
    used_w = cell * grid_n
    offset_x = (size - used_w) // 2
    offset_y = (size - used_w) // 2

    bg = PALETTE["."]
    for i in range(0, len(buf), 4):
        buf[i : i + 4] = bytes(bg)

    for gy, row in enumerate(PIXEL_GRID_16X16):
        for gx, ch in enumerate(row):
            rgba = PALETTE.get(ch, bg)
            x0 = offset_x + gx * cell
            y0 = offset_y + gy * cell
            for py in range(y0, min(size, y0 + cell)):
                row_start = py * size * 4
                for px in range(x0, min(size, x0 + cell)):
                    idx = row_start + px * 4
                    buf[idx : idx + 4] = bytes(rgba)

    border_px = max(2, size // 64)
    border_rgba = bytes(PALETTE["C"])
    for b in range(border_px):
        for x in range(size):
            top_idx = (b * size + x) * 4
            bot_idx = ((size - 1 - b) * size + x) * 4
            buf[top_idx : top_idx + 4] = border_rgba
            buf[bot_idx : bot_idx + 4] = border_rgba
        for y in range(size):
            left_idx = (y * size + b) * 4
            right_idx = (y * size + (size - 1 - b)) * 4
            buf[left_idx : left_idx + 4] = border_rgba
            buf[right_idx : right_idx + 4] = border_rgba

    return encode_rgba_png(size, size, buf)


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    out_dir = root / "assets" / "icons"
    out_dir.mkdir(parents=True, exist_ok=True)

    targets = {
        "apple-touch-icon-180.png": 180,
        "icon-192.png": 192,
        "icon-512.png": 512,
    }

    for filename, px in targets.items():
        png_bytes = build_pixel_icon(px)
        out_path = out_dir / filename
        out_path.write_bytes(png_bytes)
        print(f"[OK] Generated {out_path.relative_to(root)} ({px}x{px}, {len(png_bytes)} bytes)")


if __name__ == "__main__":
    main()
