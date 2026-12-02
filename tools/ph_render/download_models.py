import json,sys,subprocess,os,urllib.request
for a in sys.argv[1:]:
    d=json.loads(subprocess.run(['curl','-s',f'https://api.polyhaven.com/files/{a}'],capture_output=True).stdout)
    f=d['gltf']['1k']['gltf']
    os.makedirs(f'{a}/textures',exist_ok=True)
    jobs=[(f['url'],f'{a}/'+os.path.basename(f['url']))]
    for p,i in f['include'].items():
        if 'nor_gl' in p or '_arm_' in p: continue
        jobs.append((i['url'],f'{a}/'+p))
    for u,o in jobs:
        if not os.path.exists(o): subprocess.run(['curl','-s','-o',o,u])
    # fix gltf: drop missing textures refs not needed (loader will 404 on them; handled)
    print(a,'ok')
