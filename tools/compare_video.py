import sys,subprocess
from PIL import Image,ImageDraw,ImageFont
font=ImageFont.truetype(sys.argv[1],40,index=int(sys.argv[2]))
a,b=24,279
ff=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1080x1350','-r','30','-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-movflags','+faststart','out/cmp/mitten_compare_4x5.mp4'],stdin=subprocess.PIPE)
for i in range(a,b):
  im=Image.new('RGB',(1080,1350))
  for k,(d,lab) in enumerate((('out/cmp_soft','改前'),('out/cmp_stiff','改後'))):
    f=Image.open(f'{d}/{i:04d}.jpg').convert('RGB'); im.paste(f,(0,k*675))
    dr=ImageDraw.Draw(im); x,y=36,k*675+30
    dr.text((x,y),lab,font=font,fill='white',stroke_width=4,stroke_fill=(40,40,40))
  if i==a+60: im.save('out/cmp/cover.jpg',quality=92)
  ff.stdin.write(im.tobytes())
ff.stdin.close(); ff.wait()
