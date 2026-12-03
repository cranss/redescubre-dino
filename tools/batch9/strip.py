import sys,glob,os,re
from PIL import Image, ImageDraw
ID=sys.argv[1]; T=f'/tmp/b9qa/{ID}'; O='/home/box/team/redescubre/geon/batch9/qa'
clips=sorted(set(os.path.basename(f).split('_')[0] for f in glob.glob(T+'/*.png')))
out=[]
for cl in clips:
    im=Image.new('RGB',(240*6,180*3),'white'); d=ImageDraw.Draw(im)
    for r,v in enumerate(['side','front','back']):
        for i in range(6):
            p=f'{T}/{cl}_{v}_{i}.png'
            if os.path.exists(p): im.paste(Image.open(p).convert('RGB'),(i*240,r*180))
        d.text((4,r*180+4),f'{ID} {cl} {v}',fill=(0,0,0))
    fn=f'{O}/{ID}-{cl}.jpg'; im.save(fn,quality=78); out.append(fn); import time; os.makedirs('/tmp/b9v',exist_ok=True); im.save(f'/tmp/b9v/{ID}-{cl}-{int(time.time())%100000}.jpg',quality=70)
for f in glob.glob(T+'/*.png'): os.remove(f)
os.rmdir(T); print('\n'.join(out))
