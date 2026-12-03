# batch9 generic auto-rig: geometry (orient/normalize/decimate/mirror) + skeleton + weights + IK/FK clips + export
import bpy, bmesh, math, json, sys, os
import numpy as np
from mathutils import Vector as V, Matrix, Quaternion
D=bpy.data; C=bpy.context
ID=sys.argv[sys.argv.index('--')+1]
SRC=f'/workspace/redescubre-models/{ID}-tripo-v1.glb'
OUT=f'/workspace/batch9/out/{ID}.glb'
CFG={
 'insect_prey':   dict(kind='hexa', rot=[(2,180)], tris=1500, bw=0.10, straight=False),
 'shore_crab_prey':dict(kind='crab', rot=[(0,-90),(2,180)], tris=2500, bw=0.17, flatten=True, straight=False),
 'saurosuchus':   dict(kind='quad', rot=[(2,90)], tris=5600, kz=0.55, az=0.14, knee=(0.04,-0.03), hipup=0.35, crouch=0.10, walk=(0.55,0.62,36,0.10), run=(0.70,0.55,24,0.14)),
 'juravenator':   dict(kind='biped', rot=[], tris=5600, zk=0.75, ywin=0.45, kz=0.62, az=0.30, knee=(-0.06,0.05), hipup=0.4, crouch=0.10, walk=(0.75,0.60,28,0.12), run=(1.0,0.50,18,0.18)),
 'compsognathus': dict(kind='biped', rot=[(2,90)], tris=5600, zk=0.72, ywin=0.4, kz=0.62, az=0.30, knee=(-0.06,0.05), hipup=0.4, crouch=0.10, walk=(0.75,0.60,28,0.12), run=(1.0,0.50,18,0.18)),
 'mosasaurus':    dict(kind='swim', rot=[(2,90)], tris=5600, bw=0.075),
 'azhdarchid':    dict(kind='fly', rot=[(0,50)], tris=5600, bw=0.05),
 'serpent_eagle': dict(kind='fly', rot=[(0,40)], tris=5600, bw=0.075),
 'asteriornis_v2':dict(kind='bird', rot=[(2,-90)], tris=5600, zk=0.75, ywin=0.25, kz=1.0, az=0.45, knee=(0.0,-0.06), hipup=0.3, crouch=0.07, walk=(0.55,0.60,24,0.10), run=(0.80,0.50,16,0.16)),
}
cfg=CFG[ID]; K=cfg['kind']
def sstep(t): t=min(1,max(0,t)); return t*t*(3-2*t)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=C.scene; sc.render.fps=30
bpy.ops.import_scene.gltf(filepath=SRC)
ob=[o for o in D.objects if o.type=='MESH'][0]
for o in list(D.objects):
    if o!=ob: D.objects.remove(o)
mw=ob.matrix_world.copy(); ob.parent=None; ob.matrix_world=mw
C.view_layer.objects.active=ob; ob.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
me=ob.data
for ax,deg in cfg['rot']:
    me.transform(Matrix.Rotation(math.radians(deg),4,'XYZ'[ax]))
if cfg.get('flatten'):
    c0=np.array([v.co[:] for v in me.vertices]); best=None
    for a in np.linspace(-70,70,141):
        r=math.radians(a); z=c0[:,1]*math.sin(r)+c0[:,2]*math.cos(r); h=np.percentile(z,99)-np.percentile(z,1)
        if best is None or h<best[0]: best=(h,a)
    print('flatten angle',best[1]); me.transform(Matrix.Rotation(math.radians(best[1]),4,'X'))
co=np.array([v.co[:] for v in me.vertices]); mn=co.min(0); mx=co.max(0)
L=max(mx[0]-mn[0],mx[1]-mn[1])
me.transform(Matrix.Scale(1/L,4)@Matrix.Translation(V((-(mn[0]+mx[0])/2,-(mn[1]+mx[1])/2,-mn[2]))))
# straighten midline (heads/tails turned sideways): shift x per y-slice by the mid of the upper body
co=np.array([v.co[:] for v in me.vertices])
ys=np.linspace(co[:,1].min(),co[:,1].max(),24); xm=[]
for y in ys:
    m=np.abs(co[:,1]-y)<0.03
    zz=co[m,2]; up=m.copy(); up[m]=zz>=np.percentile(zz,50)
    xm.append((np.percentile(co[up,0],3)+np.percentile(co[up,0],97))/2 if up.sum()>5 else np.nan)
xm=np.array(xm); ok=~np.isnan(xm); xm=np.interp(ys,ys[ok],xm[ok])
xm=np.convolve(np.pad(xm,2,mode='edge'),np.ones(5)/5,'valid')
if cfg.get('straight',True):
    sh=np.interp(co[:,1],ys,xm)
    for v,d in zip(me.vertices,sh): v.co.x-=d
    print('straighten max',round(float(np.abs(xm).max()),3))
# material: base color only
for mat in me.materials:
    nt=mat.node_tree; bs=[n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'][0]
    for inp in ['Normal','Metallic','Roughness','Emission Color','Alpha']:
        if inp in bs.inputs:
            for l in list(bs.inputs[inp].links): nt.links.remove(l)
    bs.inputs['Metallic'].default_value=0; bs.inputs['Roughness'].default_value=0.85
    for n in list(nt.nodes):
        if n.type=='TEX_IMAGE' and not n.outputs[0].links: nt.nodes.remove(n)
# decimate to budget, then mirror (keep +X)
bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=1e-5); bm.to_mesh(me); bm.free()
nf=sum(len(p.vertices)-2 for p in me.polygons)
md=ob.modifiers.new('dec','DECIMATE'); md.ratio=min(1,cfg['tris']*0.97/nf)
bpy.ops.object.modifier_apply(modifier='dec')
_c=np.array([v.co[:] for v in me.vertices]); print('DBG dec',np.round(_c.min(0),3),np.round(_c.max(0),3),len(me.polygons))
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.symmetrize(direction='POSITIVE_X',threshold=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

_c=np.array([v.co[:] for v in me.vertices]); print('DBG mir',np.round(_c.min(0),3),np.round(_c.max(0),3),len(me.polygons))
bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm,faces=bm.faces[:])
# keep largest island
bm.faces.ensure_lookup_table(); seen=set(); isl=[]
for f in bm.faces:
    if f.index in seen: continue
    st=[f]; seen.add(f.index); cur=[]
    while st:
        x=st.pop(); cur.append(x)
        for e in x.edges:
            for y in e.link_faces:
                if y.index not in seen: seen.add(y.index); st.append(y)
    isl.append(cur)
isl.sort(key=len,reverse=True)
small=[f for c in isl[1:] if len(c)<4 for f in c]
print('DBG islands',[len(c) for c in isl[:8]])
if small: bmesh.ops.delete(bm,geom=small,context='FACES')
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
bm.to_mesh(me); bm.free(); me.update()
co=np.array([v.co[:] for v in me.vertices]); H=co[:,2].max()
print('GEOM tris',len(me.polygons),'verts',len(co),'H',round(H,3),'ext',np.round(co.min(0),3),np.round(co.max(0),3))
edges=np.array([e.vertices[:] for e in me.edges])
adj=[[] for _ in range(len(co))]
for a,b in edges: adj[a].append(b); adj[b].append(a)
def comps(mask):
    lab=-np.ones(len(co),int); out=[]
    for s in np.nonzero(mask)[0]:
        if lab[s]>=0: continue
        st=[s]; lab[s]=len(out); cur=[]
        while st:
            x=st.pop(); cur.append(x)
            for y in adj[x]:
                if mask[y] and lab[y]<0: lab[y]=len(out); st.append(y)
        out.append(np.array(cur))
    return out
# ---------------- appendage detection (left side, x>0) ----------------
LEGS=[]   # dicts
APP=[]    # lateral appendages
if K in('quad','biped','bird'):
    need=2 if K=='quad' else 1
    best=None
    for zc in np.linspace(0.75*H,0.05*H,71):
        cs=[c for c in comps((co[:,2]<zc)&(co[:,0]>0.005)) if co[c,2].min()<0.03*H and len(c)>8]
        if len(cs)==need: best=(zc,cs); break
    zcut=best[0]*cfg.get('zk',0.85)
    cs=[c for c in comps((co[:,2]<zcut)&(co[:,0]>0.005)) if co[c,2].min()<0.03*H and len(c)>8]
    cs2=[]
    for c in cs:
        lowy=co[c][co[c][:,2]<0.5*zcut,1].mean()
        c=c[np.abs(co[c,1]-lowy)<cfg.get('ywin',0.55)*zcut]
        cs2.append(c)
    cs=cs2
    cs.sort(key=lambda c:co[c,1].mean())   # front (-y) first
    print('zcut',round(zcut,3),'legs',[len(c) for c in cs])
    for i,c in enumerate(cs):
        P_=co[c]
        def sl(z,w=0.04):
            m=np.abs(P_[:,2]-z)<w*zcut
            return P_[m].mean(0) if m.sum()>2 else P_[np.argsort(np.abs(P_[:,2]-z))[:5]].mean(0)
        top=sl(zcut*0.97); kn=sl(cfg['kz']*zcut) if cfg['kz']<1 else top.copy(); an=sl(cfg['az']*zcut)
        foot=P_[P_[:,2]<0.05*zcut+0.004]
        tip=foot[np.argmin(foot[:,1])]
        hip=top.copy(); hip[2]=zcut+cfg['hipup']*zcut
        kn=kn+np.array([0,cfg['knee'][0],cfg['knee'][1]])*zcut
        ball=np.array([an[0], an[1]+0.55*(tip[1]-an[1]), 0.012*zcut]); toe=np.array([tip[0],tip[1],0.008*zcut])
        if ball[1]-toe[1]<0.02*zcut: ball[1]=toe[1]+0.02*zcut
        LEGS.append(dict(c=c,hip=hip,knee=kn,ank=an,ball=ball,toe=toe,front=(K=='quad' and i==0)))
else:
    bw=cfg['bw']
    cs=[c for c in comps(co[:,0]>bw) if len(c)>10]
    for c in cs:
        P_=co[c]
        ground=P_[:,2].min()<0.03*H
        root=P_[P_[:,0]<bw+0.02].mean(0) if (P_[:,0]<bw+0.02).sum()>2 else P_[np.argmin(P_[:,0])]
        far=P_[np.argmax(((P_-root)**2).sum(1))]
        ext=P_[:,0].max()-bw
        print('app',len(c),'ground',ground,'root',np.round(root,3),'tip',np.round(far,3),'yext',round(np.ptp(P_[:,1]),3),'xext',round(ext,3))
        APP.append(dict(c=c,root=root,tip=far,ground=ground,ext=ext,n=len(c)))
    if K=='hexa': APP=[a for a in APP if a['ground']]
    if K=='crab':
        idx=np.nonzero(co[:,0]>bw)[0]; ph=np.arctan2(co[idx,1],co[idx,0])
        cen=np.percentile(ph,[8,30,50,70,92])
        for it in range(30):
            lab=np.argmin(np.abs(ph[:,None]-cen[None,:]),1)
            cen=np.array([ph[lab==k].mean() if (lab==k).any() else cen[k] for k in range(5)])
        APP=[]
        for k in range(5):
            c=idx[lab==k]; P_=co[c]
            rm=P_[:,0]<bw+0.04
            root=P_[rm].mean(0) if rm.sum()>2 else P_[np.argmin(P_[:,0])]
            far=P_[np.argmax(((P_-root)**2).sum(1))]
            print('crab leg',k,len(c),np.round(root,3),np.round(far,3))
            APP.append(dict(c=c,root=root,tip=far,ground=True,ext=0,n=len(c),claw=False))
        APP.sort(key=lambda a:a['root'][1]); APP[0]['claw']=True
    if K=='fly':
        big=max(APP,key=lambda a:a['n']); allc=np.concatenate([a['c'] for a in APP])
        tip=co[allc][np.argmax(co[allc,0])]
        APP=[dict(c=allc,root=big['root'],tip=tip,ground=False,ext=0,n=len(allc))]
    if K=='swim': APP=[a for a in APP if a['ext']>0.03 and np.ptp(co[a['c'],1])<0.3]
    APP.sort(key=lambda a:a['root'][1])
    print('kept app',len(APP))
appmask=np.zeros(len(co),bool)
for l in LEGS+APP: appmask[l['c']]=True
mirror_ids=lambda idx: idx  # placeholder
# mirrored vertex sets for right side
def mirror_set(c):
    from mathutils import kdtree
    return None
kd=__import__('mathutils').kdtree.KDTree(len(co))
for i,p in enumerate(co): kd.insert(p,i)
kd.balance()
def mir(c): return np.array([kd.find((-co[i][0],co[i][1],co[i][2]))[1] for i in c])
for l in LEGS+APP:
    l['cR']=mir(l['c']); appmask[l['cR']]=True
# ---------------- spine ----------------
NJ=10
body=~appmask
if K in('hexa','crab','fly','swim'): body&=np.abs(co[:,0])<cfg['bw']
by=co[body,1]; y0,y1=by.min(),by.max()   # head at y0 (-Y)
if K=='crab': y0,y1=co[:,1].min()*0.5,co[:,1].max()*0.5
jy=np.linspace(y1,y0,NJ)  # tail -> head
jz=[]
for y in jy:
    m=body&(np.abs(co[:,1]-y)<(y1-y0)/NJ)
    jz.append(co[m,2].mean() if m.sum()>3 else np.nan)
jz=np.array(jz); ok=~np.isnan(jz); jz=np.interp(np.arange(NJ),np.nonzero(ok)[0],jz[ok])
J=[np.array([0,jy[i],jz[i]]) for i in range(NJ)]
hipy=np.mean([l['hip'][1] for l in LEGS if not l['front']]) if LEGS else (y0+y1)/2
pj=int(np.argmin(np.abs(jy-hipy)))
pj=min(max(pj,1),NJ-2)
# bones: sp{i} spans joint i->i+1 (head side) for i>=pj; tail bones tl{i} span joint i+1 -> i for i<pj
ad=D.armatures.new('Rig'); arm=D.objects.new('Rig',ad); sc.collection.objects.link(arm)
C.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT')
def mk(name,h,t,parent=None,deform=True,roll_up=(0,0,1)):
    e=ad.edit_bones.new(name); e.head=V(h); e.tail=V(t)
    if (e.tail-e.head).length<1e-4: e.tail=e.head+V((0,-0.01,0))
    d=(e.tail-e.head).normalized(); z=V(roll_up)
    if abs(d.dot(z))>0.95: z=V((0,-1,0))
    e.align_roll(z)
    if parent: e.parent=ad.edit_bones[parent]
    e.use_deform=deform; return e
mk('root',(0,0,0),(0,-0.05,0),deform=False)
SEG={}  # bone -> (ya,yb) region along y
prev='root'
for i in range(pj,NJ-1):
    n=f'sp{i}'; mk(n,J[i],J[i+1],prev); SEG[n]=(jy[i+1],jy[i]); prev=n
HEADB=prev; PELV=f'sp{pj}'
prev=PELV
for i in range(pj-1,-1,-1):
    n=f'tl{i}'; mk(n,J[i+1],J[i],prev); SEG[n]=(jy[i+1],jy[i]); prev=n
TAILB=[f'tl{i}' for i in range(pj-1,-1,-1)]
NECKB=[f'sp{i}' for i in range(pj,NJ-1)]
def girdle(y): return min(SEG,key=lambda n:abs((SEG[n][0]+SEG[n][1])/2-y) if n.startswith('sp') else 9)
LB=[]
for side,s in (('L',1),('R',-1)):
    for k,l in enumerate(LEGS):
        f=lambda p:(s*p[0],p[1],p[2])
        g=girdle(l['hip'][1]); nm=f'{k}.{side}'
        mk('up'+nm,f(l['hip']),f(l['knee']),g); mk('lo'+nm,f(l['knee']),f(l['ank']),'up'+nm); ad.edit_bones['lo'+nm].use_connect=True
        mk('ft'+nm,f(l['ank']),f(l['ball']),'lo'+nm); ad.edit_bones['ft'+nm].use_connect=True
        mk('to'+nm,f(l['ball']),f(l['toe']),'ft'+nm); ad.edit_bones['to'+nm].use_connect=True
        mk('ik'+nm,f(l['ank']),f(l['ball']),'root',deform=False)
        LB.append(dict(nm=nm,s=s,k=k,leg=l,c=l['c'] if s>0 else l['cR']))
    for k,a in enumerate(APP):
        f=lambda p:(s*p[0],p[1],p[2])
        g=girdle(a['root'][1]); nm=f'a{k}.{side}'
        if K in('fly',):
            mid=a['root']+0.45*(a['tip']-a['root'])
            mk('w1'+nm,f(a['root']),f(mid),g); mk('w2'+nm,f(mid),f(a['tip']),'w1'+nm); ad.edit_bones['w2'+nm].use_connect=True
        else:
            mk('w1'+nm,f(a['root']),f(a['tip']),g)
        LB.append(dict(nm=nm,s=s,k=k,app=a,c=a['c'] if s>0 else a['cR']))
if K=='bird':   # folded-wing flap bones
    for side,s in (('L',1),('R',-1)):
        m=body&(co[:,0]>0)
        yw0,yw1=np.percentile(co[body,1],[30,75]); zz=np.percentile(co[body,2],[60])[0]
        sh=np.array([0.5*co[m,0].max()*s, yw0, zz])
        mk('wing.'+side,sh,sh+np.array([0.15*s,0.05,0]),PELV)
bpy.ops.object.mode_set(mode='OBJECT')
DEFORM=[b.name for b in ad.bones if b.use_deform]
# ---------------- weights ----------------
W=[dict() for _ in range(len(co))]
order=[n for n in sorted(SEG,key=lambda n:-SEG[n][1])]  # from tail tip to head
ys=[(n,SEG[n][0],SEG[n][1]) for n in order]
def body_w(y):
    for idx,(n,a,b) in enumerate(ys):
        if a-1e-6<=y<=b+1e-6 or (idx==0 and y>b) or (idx==len(ys)-1 and y<a):
            t=(b-y)/max(b-a,1e-6)   # 0 at tail end, 1 at head end
            w={n:1.0}
            if t<0.3 and idx>0: k=0.5*(1-t/0.3); w={n:1-k, ys[idx-1][0]:k}
            if t>0.7 and idx<len(ys)-1: k=0.5*(t-0.7)/0.3; w={n:1-k, ys[idx+1][0]:k}
            return w
    return {PELV:1.0}
for i in range(len(co)): W[i]=body_w(co[i][1])
def segt(p,a,b):
    ab=b-a; return float(np.dot(p-a,ab)/max(np.dot(ab,ab),1e-9))
for lb in LB:
    s=lb['s']; nm=lb['nm']
    if 'leg' in lb:
        l=lb['leg']; zc=l['hip'][2]/(1+cfg['hipup']); gname=girdle(l['hip'][1])
        for i in lb['c']:
            p=co[i]; z=p[2]; w={}
            ak=l['ank'][2]; kk=l['knee'][2]
            if z>kk: w={'up'+nm:1.0} if cfg['kz']<1 else {'lo'+nm:1.0}
            elif z>ak:
                t=(z-ak)/max(kk-ak,1e-6); b=sstep((t-0.75)/0.25)*0.5 if cfg['kz']<1 else 0
                w={'lo'+nm:1-b}; 
                if b>0: w['up'+nm]=b
                bb=0.5*(1-sstep(t/0.2)); 
                if bb>0: w={k:v*(1-bb) for k,v in w.items()}; w['ft'+nm]=bb
            else:
                t=z/max(ak,1e-6); b=0.5*sstep((t-0.8)/0.2)
                w={'ft'+nm:1-b,'lo'+nm:b}
                if p[1]<l['ball'][1]:
                    k=sstep((l['ball'][1]-p[1])/(0.03*zc+1e-4)); w={kk_:v*(1-k) for kk_,v in w.items()}; w['to'+nm]=k
            # girdle blend at top
            g=sstep((z-0.8*zc)/(0.2*zc))*0.6
            if g>0: w={k:v*(1-g) for k,v in w.items()}; w[gname]=w.get(gname,0)+g
            W[i]=w
    else:
        a=lb['app']; r=np.array([s*a['root'][0],a['root'][1],a['root'][2]]); t_=np.array([s*a['tip'][0],a['tip'][1],a['tip'][2]])
        gname=girdle(a['root'][1])
        for i in lb['c']:
            p=co[i]; t=segt(p,r,t_)
            if K=='fly':
                b=sstep((t-0.35)/0.2); w={'w1'+nm:1-b,'w2'+nm:b}
            else: w={'w1'+nm:1.0}
            g=0.6*(1-sstep(t/0.12))
            if g>0: w={k:v*(1-g) for k,v in w.items()}; w[gname]=g
            W[i]=w
if K=='bird':
    yw0,yw1=np.percentile(co[body,1],[30,75]); zlo=np.percentile(co[body,2],[15])[0]
    for i in np.nonzero(body)[0]:
        p=co[i]
        if p[1]<yw0-0.02 or p[1]>yw1+0.1: continue
        m=body&(np.abs(co[:,1]-p[1])<0.02); hw=np.abs(co[m,0]).max()
        k=sstep((abs(p[0])/hw-0.6)/0.3)*sstep((p[2]-zlo)/0.06)*sstep((p[1]-(yw0-0.02))/0.05)
        if k>0.3: nw=globals().get('nw',0)+1; globals()['nw']=nw
        if k>0:
            n='wing.'+('L' if p[0]>0 else 'R'); W[i]={kk:v*(1-k) for kk,v in W[i].items()}; W[i][n]=k
allc=comps(np.ones(len(co),bool)); allc.sort(key=len,reverse=True)
from mathutils import kdtree
mainset=allc[0]; kdm=kdtree.KDTree(len(mainset))
for j,i in enumerate(mainset): kdm.insert(co[i],j)
kdm.balance()
for c in allc[1:]:
    for i in c:
        if not appmask[i]: W[i]=dict(W[mainset[kdm.find(co[i])[1]]])
print('islands copied',len(allc)-1)
print('wingverts',globals().get('nw',0),'zlo',locals().get('zlo'))
vgs={n:ob.vertex_groups.new(name=n) for n in DEFORM}
for i,w in enumerate(W):
    top=sorted(w.items(),key=lambda kv:-kv[1])[:4]; s_=sum(x for _,x in top)
    for n,x in top: vgs[n].add([i],x/s_,'REPLACE')
md=ob.modifiers.new('Armature','ARMATURE'); md.object=arm
ob.parent=arm; ob.matrix_parent_inverse=Matrix.Identity(4)
# ---------------- pose setup ----------------
C.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='POSE')
P=arm.pose.bones
for pb in P: pb.rotation_mode='QUATERNION'
LEGB=[lb for lb in LB if 'leg' in lb]; APPB=[lb for lb in LB if 'app' in lb]
for lb in LEGB:
    nm=lb['nm']; ik=P['lo'+nm].constraints.new('IK'); ik.target=arm; ik.subtarget='ik'+nm; ik.chain_count=2; ik.use_tail=True; ik.use_stretch=False; ik.iterations=100
    cr=P['ft'+nm].constraints.new('COPY_ROTATION'); cr.target=arm; cr.subtarget='ik'+nm
C.view_layer.update()
# pole: use pole target bone? cheaper: rely on rest bend (IK keeps plane when no pole) -> check knee error
for lb in LEGB:
    nm=lb['nm']; e=(arm.matrix_world@P['lo'+nm].head-V(ad.bones['lo'+nm].head_local)).length
    print('knee err',nm,round(e,4))
X=(1,0,0);Y=(0,1,0);Z=(0,0,1)
def R(n,*rots):
    pb=P[n]; Ri=pb.bone.matrix_local.to_3x3().inverted(); q=Quaternion()
    for ax,deg in rots:
        if deg: q=q@Quaternion((Ri@V(ax)).normalized(), math.radians(deg))
    pb.rotation_quaternion=q
def Lc(n,off): pb=P[n]; pb.location=pb.bone.matrix_local.to_3x3().inverted()@V(off)
def reset():
    for pb in P: pb.location=(0,0,0); pb.rotation_quaternion=(1,0,0,0); pb.scale=(1,1,1)
TAU=2*math.pi
def cyc(ti,S,beta,lift):
    ti%=1.0
    if ti<beta: return -S/2+S*(ti/beta),0.0,0.0
    q=(ti-beta)/(1-beta); y0,y1=S/2,-S/2; m=S*(1-beta)/beta
    h00=2*q**3-3*q**2+1; h10=q**3-2*q**2+q; h01=-2*q**3+3*q**2; h11=q**3-q**2
    lf=math.sin(math.pi*q)
    return h00*y0+h10*m+h01*y1+h11*m, lift*lf**1.3, lf
def phase(lb):
    if K=='quad': return (0.0 if (lb['leg']['front'])==(lb['s']>0) else 0.5)
    return 0.0 if lb['s']>0 else 0.5
legH=np.mean([l['hip'][2] for l in LEGS]) if LEGS else 0.1
def spine_wave(t,A,tailA,neckA=0.3):
    for i,n in enumerate(TAILB): R(n,(Z,-tailA*(0.5+0.3*i)*math.sin(TAU*t-0.55*(i+1))))
    for i,n in enumerate(NECKB[1:]): R(n,(Z,A*neckA*math.cos(TAU*t)))
def legged(t,stride,beta,N,lift,run=False):
    S=stride*legH; tm=(1+beta)/2
    dz=-cfg['crouch']*legH - (0.02*legH*math.cos(2*TAU*(t-tm)) if True else 0)
    Lc(PELV,(0,0,dz))
    c=math.cos(TAU*(t-tm))
    R(PELV,(Z,(4 if K=='quad' else 3)*c),(Y,2*c),(X,-3 if run else 0))
    spine_wave(t,4 if K=='quad' else 2,3 if run else 2.2)
    if K=='bird':
        hb=NECKB[-1]; R(hb,(X,-6*math.cos(2*TAU*t)))
    for lb in LEGB:
        dy,dz2,lf=cyc(t+phase(lb),S,beta,lift*legH)
        Lc('ik'+lb['nm'],(0,dy,dz2)); R('ik'+lb['nm'],(X,-12*lf))
def idle_legged(t):
    b=math.sin(TAU*t)
    Lc(PELV,(0,0,-cfg['crouch']*legH*0.5+0.004*legH*b))
    for i,n in enumerate(NECKB[1:]): R(n,(Z,5*math.sin(TAU*t-0.4*i)),(X,1.5*b))
    for i,n in enumerate(TAILB): R(n,(Z,(2+i)*math.sin(TAU*t-0.4*(i+1))))
def eat(t):
    k=math.sin(math.pi*min(1,t*1.0))**1.0
    idle_legged(0)
    n=len(NECKB)
    for i,b in enumerate(NECKB): R(b,(X,k*(14+22*i/n)))
    Lc(PELV,(0,0,-cfg['crouch']*legH*0.5))
def flap_b(t):
    idle_legged(0); k=math.sin(math.pi*t)
    a=55*k*abs(math.sin(TAU*t*1.5))**0.5
    R('wing.L',(Y,-a)); R('wing.R',(Y,a))
def hexa(t,A,lift,N):
    for lb in APPB:
        a=lb['app']; s=lb['s']; k=lb['k']
        ph=(0.0 if ((k%2==0)==(s>0)) else 0.5)
        tt=(t+ph)%1; beta=0.5
        if tt<beta: ang=-A+2*A*tt/beta; lf=0
        else: q=(tt-beta)/(1-beta); ang=A-2*A*sstep(q); lf=math.sin(math.pi*q)
        d=V((s*(a['tip'][0]-a['root'][0]),a['tip'][1]-a['root'][1],0)).normalized()
        ax=V(Z).cross(d).normalized()
        if K=='hexa': R('w1'+lb['nm'],(Z,s*ang),(ax,-lift*lf))
        elif a.get('claw'): R('w1'+lb['nm'],(Z,s*3*math.sin(TAU*t)))
        else: R('w1'+lb['nm'],(Z,0.4*ang),(ax,-lift*lf-0.3*lift*math.sin(TAU*tt)))
    Lc(PELV,(0,0,0.004*math.sin(2*TAU*t)))
def idle_lat(t):
    b=math.sin(TAU*t); Lc(PELV,(0,0,0.002*b))
    for lb in APPB:
        if K=='crab': R('w1'+lb['nm'],(Z,1.5*b*lb['s']))
def fly(t,A,B):
    for lb in APPB:
        s=lb['s']; R('w1'+lb['nm'],(Y,-s*A*math.cos(TAU*t))); R('w2'+lb['nm'],(Y,-s*B*math.cos(TAU*t-0.9)))
    Lc(PELV,(0,0,0.01*math.cos(TAU*t+math.pi)*A/30))
    for i,n in enumerate(TAILB): R(n,(X,2*math.sin(TAU*t-0.5*i)))
def swim(t,A,F):
    nb=TAILB; nn=NECKB
    for i,n in enumerate(nn[1:]): R(n,(Z,-A*0.25*math.sin(TAU*t+0.6*(i+1))))
    R(PELV,(Z,A*0.3*math.sin(TAU*t)))
    for i,n in enumerate(nb): R(n,(Z,A*(0.35+0.25*i)*math.sin(TAU*t-0.7*(i+1))))
    for lb in APPB: R('w1'+lb['nm'],(Y,-lb['s']*F*math.sin(TAU*t+lb['k']*1.3)))
if K in('quad','biped','bird'):
    w=cfg['walk']; r=cfg['run']
    ANIMS=[('idle',60,idle_legged),('walk',w[2],lambda t:legged(t,w[0],w[1],w[2],w[3])),('run',r[2],lambda t:legged(t,r[0],r[1],r[2],r[3],True))]
    if K=='bird': ANIMS+=[('eat',18,eat),('flap',15,flap_b)]
elif K=='hexa': ANIMS=[('idle',40,idle_lat),('walk',16,lambda t:hexa(t,16,18,16)),('run',10,lambda t:hexa(t,18,20,10))]
elif K=='crab': ANIMS=[('idle',40,idle_lat),('walk',16,lambda t:hexa(t,12,28,16)),('run',10,lambda t:hexa(t,14,30,10))]
elif K=='fly': ANIMS=[('idle',60,lambda t:fly(t,7,4)),('walk',24,lambda t:fly(t,32,18)),('run',18,lambda t:fly(t,36,20))]
else: ANIMS=[('idle',60,lambda t:swim(t,4,8)),('walk',40,lambda t:swim(t,9,14)),('run',26,lambda t:swim(t,12,18))]
# ---------------- bake ----------------
arm.animation_data_create(); rec={}
def setact(a):
    arm.animation_data.action=a
    if hasattr(arm.animation_data,'action_slot') and a.slots: arm.animation_data.action_slot=a.slots[0]
for name,N,fn in ANIMS:
    act=D.actions.new('ctrl_'+name); setact(act)
    for f in range(N+1):
        reset(); fn(f/N)
        for pb in P: pb.keyframe_insert('location',frame=f); pb.keyframe_insert('rotation_quaternion',frame=f)
    data=[]; feet=[]
    for f in range(N+1):
        sc.frame_set(f); C.view_layer.update(); d={}
        for n in DEFORM:
            pb=P[n]; bn=pb.bone
            base=P[bn.parent.name].matrix@(bn.parent.matrix_local.inverted()@bn.matrix_local) if bn.parent else bn.matrix_local
            m=base.inverted()@pb.matrix; d[n]=(m.to_translation(),m.to_quaternion())
        data.append(d)
        fr={}
        for lb in LB:
            tipb=('to'+lb['nm']) if 'leg' in lb else ('w2'+lb['nm'] if K=='fly' else 'w1'+lb['nm'])
            p=P[tipb].tail; fr[lb['nm']]=(p.x,p.y,p.z)
        feet.append(fr)
    rec[name]=feet
    ba=D.actions.new(name); setact(ba); ba.use_fake_user=True
    prevq={}
    for f in range(N+1):
        for n in DEFORM:
            pb=P[n]; loc,q=data[f][n]
            if n in prevq and prevq[n].dot(q)<0: q=-q
            prevq[n]=q; pb.location=loc; pb.rotation_quaternion=q
            pb.keyframe_insert('location',frame=f); pb.keyframe_insert('rotation_quaternion',frame=f)
    D.actions.remove(act)
# ---------------- gait measurement ----------------
G={}
for name,N,_ in ANIMS:
    if name in('idle','eat','flap'): continue
    sp=[]
    for lb in LB:
        tr=np.array([rec[name][f][lb['nm']] for f in range(N+1)])
        zmin=tr[:,2].min()
        for f in range(N):
            if tr[f,2]<zmin+0.004 and tr[f+1,2]<zmin+0.004:
                sp.append(np.hypot(*(tr[f+1,:2]-tr[f,:2]))*30)
    G[name]=dict(stance_speed=float(np.median(sp)) if sp else 0, N=N, slip_max=0)
    # slip: in legged IK the contact foot should move at constant speed; report spread
    if sp: G[name]['spread']=float(np.percentile(sp,90)-np.percentile(sp,10))
print('GAIT',json.dumps(G))
for pb in P:
    for c in list(pb.constraints): pb.constraints.remove(c)
reset()
bpy.ops.object.mode_set(mode='OBJECT')
for im in D.images:
    if im.size[0]>1024: im.scale(1024,1024)
setact(D.actions['idle'])
for o in D.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT,use_selection=True,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=85,
 export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_skins=True,export_def_bones=True,
 export_apply=False,export_yup=True,export_optimize_animation_size=False)
json.dump(dict(gait=G,H=float(H)),open(f'/workspace/batch9/out/{ID}.json','w'))
print('DONE',OUT,os.path.getsize(OUT))
