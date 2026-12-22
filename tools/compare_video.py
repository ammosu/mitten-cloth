"""上下對照影片：compare_video.py 上資料夾 上標籤 下資料夾 下標籤 輸出.mp4 [起始格] [結束格]"""
import sys, subprocess
from PIL import Image, ImageDraw, ImageFont
A, la, B, lb, out = sys.argv[1:6]; a, b = (int(v) for v in (sys.argv[6:8] or (18, 290)))
font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', 40, index=3)
ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1080x1350', '-r', '30', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
for i in range(a, b):
    im = Image.new('RGB', (1080, 1350)); dr = ImageDraw.Draw(im)
    for k, (d, lab) in enumerate(((A, la), (B, lb))):
        im.paste(Image.open(f'{d}/{i:04d}.jpg').convert('RGB'), (0, k * 675))
        dr.text((36, k * 675 + 30), lab, font=font, fill='white', stroke_width=4, stroke_fill=(40, 40, 40))
    ff.stdin.write(im.tobytes())
ff.stdin.close(); sys.exit(ff.wait())
