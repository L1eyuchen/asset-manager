"""
工具脚本：把选中的 PNG 处理后生成多尺寸 .ico
- 裁掉 AI 水印
- 输出 512x512 干净主图（替换 资产管家-logo-512.png）
- 输出 PNG-in-ICO 多尺寸（替换 assets/logo/icon.ico）

PNG-in-ICO 格式比 Pillow 默认的 DIB-in-ICO 尺寸更精确、文件更小。
"""
import os
import struct
from PIL import Image

ROOT = r"D:\实战项目合集\实战项目四-资产管理系统"
SRC_PNG = os.path.join(ROOT, "assets", "logo", "concepts", "v3", "teal",
                       "A_clean_modern_app_icon_for_an_2026-07-16T10-20-07.png")
OUT_ICO = os.path.join(ROOT, "assets", "logo", "icon.ico")
OUT_PNG_512 = os.path.join(ROOT, "assets", "logo", "资产管家-logo-512.png")
TMP_DIR = os.path.join(ROOT, ".workbuddy", "icon-build")
SIZES = [16, 24, 32, 48, 64, 128, 256]


def build_png_ico(png_buffers, out_path):
    """手写 PNG-in-ICO 文件，尺寸字段精确"""
    num = len(png_buffers)
    header_size = 6
    entry_size = 16
    data_offset = header_size + entry_size * num

    # 计算总大小
    total = data_offset + sum(len(b) for b in png_buffers)
    ico = bytearray(total)
    pos = 0

    # ICONDIR 头（6 字节）
    struct.pack_into("<HHH", ico, pos, 0, 1, num)  # reserved=0, type=1(ICO), count
    pos += 6

    # ICONDIRENTRY[]（每条 16 字节）
    current_offset = data_offset
    for size, buf in png_buffers:
        # 256 在 ICO 字段里写为 0
        w = 0 if size == 256 else size
        h = 0 if size == 256 else size
        # width(1) height(1) colors(1) reserved(1) planes(2) bpp(2) size(4) offset(4)
        struct.pack_into("<BBBBHHII", ico, pos,
                         w, h,          # width, height
                         0, 0,          # color count, reserved
                         1, 32,         # planes, bits per pixel
                         len(buf),      # image data size
                         current_offset)  # image data offset
        pos += 16
        current_offset += len(buf)

    # PNG 数据
    for size, buf in png_buffers:
        ico[pos:pos + len(buf)] = buf
        pos += len(buf)

    with open(out_path, "wb") as f:
        f.write(ico)
    return len(ico)


def main():
    os.makedirs(TMP_DIR, exist_ok=True)

    img = Image.open(SRC_PNG).convert("RGBA")
    print(f"原图尺寸: {img.size}")

    # 裁掉右下角 AI 水印区域
    w, h = img.size
    wm_w = int(w * 0.20)
    wm_h = int(h * 0.12)
    crop_w, crop_h = w - wm_w, h - wm_h
    img_cropped = img.crop((0, 0, crop_w, crop_h))
    print(f"裁切后: {img_cropped.size}")

    # 输出 512x512 干净主图
    img_512 = img_cropped.resize((512, 512), Image.LANCZOS)
    img_512.save(OUT_PNG_512, "PNG", optimize=True)
    print(f"已生成 512x512 主图: {OUT_PNG_512}")

    # 生成多尺寸 PNG buffer
    png_buffers = []
    for s in SIZES:
        t = img_cropped.resize((s, s), Image.LANCZOS)
        import io
        buf = io.BytesIO()
        t.save(buf, "PNG", optimize=True)
        png_buffers.append((s, buf.getvalue()))
        print(f"  {s}x{s} PNG: {len(png_buffers[-1][1]):,} bytes")

    # 拼装 PNG-in-ICO
    total = build_png_ico(png_buffers, OUT_ICO)
    print(f"\n✅ 已生成: {OUT_ICO}")
    print(f"   大小: {total:,} bytes ({total/1024:.1f} KB)")
    print(f"   包含尺寸: {', '.join(str(s) + 'x' + str(s) for s in SIZES)}")

    # 验证
    ico_check = Image.open(OUT_ICO)
    print(f"   验证读取到的尺寸集合: {ico_check.info.get('sizes')}")


if __name__ == "__main__":
    main()
