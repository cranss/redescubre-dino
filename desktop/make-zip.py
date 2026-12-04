import zipfile, os, sys
out = sys.argv[1]
items = [('out/Dinastia-win32-x64', 'Dinastia-Windows'), ('web', 'web')]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    z.write('LEEME.txt', 'LEEME.txt')
    z.write('/workspace/dinastia-intro/dinastia_intro_v2_A60_1080p.mp4', 'Dinastia-video-1min.mp4', compress_type=zipfile.ZIP_STORED)
    for src, dst in items:
        for root, dirs, files in os.walk(src):
            for f in sorted(files):
                p = os.path.join(root, f)
                z.write(p, os.path.join(dst, os.path.relpath(p, src)))
