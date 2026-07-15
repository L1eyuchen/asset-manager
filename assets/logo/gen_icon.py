import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pylibs'))
from PIL import Image, ImageDraw

S = 1024
k = 2
TOP = (0x24, 0x24, 0x24)
BOT = (0x0E, 0x0E, 0x0E)
GOLD = (0xFB, 0xBF, 0x24, 255)

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

# 1) 全图竖向渐变底（炭灰）
base = Image.new('RGBA', (S, S), (0, 0, 0, 0))
px = base.load()
for y in range(S):
    c = lerp(TOP, BOT, y / (S - 1))
    for x in range(S):
        px[x, y] = (c[0], c[1], c[2], 255)

# 2) 圆角矩形掩码 -> 圆角外透明
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=112 * k, fill=255)
base.putalpha(mask)

# 3) 金线（F + 放大镜手柄），用端点圆补 round cap / join
d = ImageDraw.Draw(base)

def rline(p1, p2, w):
    d.line([p1, p2], fill=GOLD, width=w)
    for p in (p1, p2):
        d.ellipse([p[0] - w // 2, p[1] - w // 2, p[0] + w // 2, p[1] + w // 2], fill=GOLD)

def rdot(p, w):
    d.ellipse([p[0] - w // 2, p[1] - w // 2, p[0] + w // 2, p[1] + w // 2], fill=GOLD)

W = 38 * k
rline((164 * k, 146 * k), (164 * k, 366 * k), W)   # 竖
rline((164 * k, 146 * k), (306 * k, 146 * k), W)   # 上横
rline((164 * k, 252 * k), (280 * k, 252 * k), W)   # 中横（放大镜手柄）
rdot((164 * k, 146 * k), W)                         # 上横+竖 转角
rdot((164 * k, 252 * k), W)                         # 竖+中横 转角

# 4) 放大镜圆环
lw = 32 * k
cx, cy, r = 326 * k, 252 * k, 44 * k
d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=GOLD, width=lw)

root = r"D:\实战项目合集\实战项目四-资产管理系统\assets\logo"
out_png = root + r"\资产管家-logo-512.png"
out_ico = root + r"\icon.ico"
base.resize((512, 512), Image.LANCZOS).save(out_png)
base.save(out_ico, format='ICO',
          sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
print("OK png=%s ico=%s" % (out_png, out_ico))
