# Minimal, from aster-cut: cap shin holes (no bridge), fill modest crotch holes,
# force hanging skirt to pelvis-only weights. No cylinders, no patch delete.
import bpy, bmesh
from mathutils import Vector as V, kdtree
D=bpy.data; C=bpy.context
bpy.ops.wm.open_mainfile(filepath='/workspace/toes-v2/joinfix/aster-cut.blend')
arm=[o for o in D.objects if o.type=='ARMATURE'][0]
mesh=max([o for o in D.objects if o.type=='MESH'],key=lambda o:len(o.data.vertices))
if arm.animation_data: arm.animation_data.action=None
for pb in arm.pose.bones:
    pb.location=(0,0,0); pb.scale=(1,1,1)
    if pb.rotation_mode=='QUATERNION': pb.rotation_quaternion=(1,0,0,0)
    else: pb.rotation_euler=(0,0,0)
C.view_layer.update()
vg={g.index:g.name for g in mesh.vertex_groups}
gix={g.name:g.index for g in mesh.vertex_groups}
BODY_N={'pelvis','spine_01','spine_02','spine_03','root','tail_01','tail_02','tail_03'}
WING_P=set('humerus ulna radius primaries carp hand'.split())

bm=bmesh.new(); bm.from_mesh(mesh.data)
bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table(); bm.faces.ensure_lookup_table()
dl=bm.verts.layers.deform.active
uvl=bm.loops.layers.uv.active
def main(v):
    d=v[dl]
    return vg[max(d.keys(),key=lambda k:d[k])] if d else '?'

uv_co=[]; uv_uv=[]
for f in bm.faces:
    if all(main(v) in BODY_N for v in f.verts):
        for lp in f.loops:
            uv_co.append(lp.vert.co.copy()); uv_uv.append(lp[uvl].uv.copy())
kduv=kdtree.KDTree(len(uv_co))
for i,c in enumerate(uv_co): kduv.insert(c,i)
kduv.balance()
shin_uv_co=[]; shin_uv_uv=[]
for f in bm.faces:
    if all(main(v).startswith('shin') for v in f.verts):
        for lp in f.loops:
            shin_uv_co.append(lp.vert.co.copy()); shin_uv_uv.append(lp[uvl].uv.copy())
kds=kdtree.KDTree(len(shin_uv_co));
for i,c in enumerate(shin_uv_co): kds.insert(c,i)
kds.balance()
def assign_uv(face, shin=False):
    tree,uvs=(kds,shin_uv_uv) if shin else (kduv,uv_uv)
    for lp in face.loops:
        _,i,_=tree.find(lp.vert.co)
        lp[uvl].uv=uvs[i].copy()

def get_loops():
    bed=set(e for e in bm.edges if e.is_valid and len(e.link_faces)==1)
    used=set(); out=[]
    for e0 in list(bed):
        if e0 in used or not e0.is_valid: continue
        loop=[e0]; used.add(e0)
        cur=e0; v=e0.verts[1]; guard=0
        while guard<10000:
            guard+=1
            nxt=None
            for e in v.link_edges:
                if e is not cur and e in bed and e not in used and e.is_valid:
                    nxt=e; break
            if nxt is None: break
            loop.append(nxt); used.add(nxt)
            v = nxt.verts[0] if nxt.verts[1] is v else nxt.verts[1]
            cur=nxt
            if v in e0.verts and len(loop)>2: break
        vs=[]
        a,b=loop[0].verts; vs=[a,b]
        for e in loop[1:]:
            if not e.is_valid: continue
            vs.append(e.verts[0] if e.verts[1] is vs[-1] else e.verts[1])
        if vs and vs[-1] is vs[0]: vs=vs[:-1]
        mid=sum((x.co for x in vs if x.is_valid), V((0,0,0)))/max(1,len(vs))
        out.append((loop,vs,mid))
    return out

def fan_fill(vs, target, group, shin=False):
    if len(vs)<3: return 0
    c=bm.verts.new(target)
    d=c[dl]; d.clear(); d[gix[group]]=1.0
    n=0
    for i in range(len(vs)):
        a,b=vs[i], vs[(i+1)%len(vs)]
        try:
            f=bm.faces.new([a,b,c])
            assign_uv(f, shin=shin)
            n+=1
        except ValueError:
            pass
    return n

# 1. cap shin holes at their own midpoints
loops=get_loops()
print('initial loops',len(loops))
for _,vs,mid in loops:
    nshin=sum(main(v).startswith('shin') for v in vs)
    if nshin>=len(vs)*0.7 and 3<len(vs)<=24:
        S='L' if mid.x>=0 else 'R'
        n=fan_fill(vs, mid, f'shin.{S}', shin=True)
        print('shin cap',S,n)

bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table(); bm.faces.ensure_lookup_table()

# 2. modest crotch/hip fills. Also fill leftover mid-leg pelvis rings by capping them
#    AT their mid (don't pull them into the body — they sit on the skirt).
loops=get_loops()
print('loops after shin cap',len(loops))
for i,(_,vs,mid) in enumerate(loops):
    kinds=sorted(set(main(v) for v in vs))
    wing=sum(main(v).split('.')[0] in WING_P for v in vs)
    print(f' L{i} n={len(vs)} mid',tuple(round(x,3) for x in mid),'wing',wing,'kinds',kinds)
    if len(vs)<4 or len(vs)>28:
        print('  skip size'); continue
    if wing>len(vs)*0.45:
        print('  skip wing'); continue
    # mid-leg leftover pelvis rings: cap in place (close the hole in the skirt)
    if 0.22<=mid.z<=0.36 and abs(mid.x)>0.04 and all(main(v) in BODY_N or main(v)=='pelvis' for v in vs):
        n=fan_fill(vs, mid, 'pelvis')
        print('  skirt cap',n)
        continue
    if mid.z<0.36 or mid.z>0.55:
        print('  skip z'); continue
    target=mid.lerp(V((0.0, 0.0, 0.46)), 0.4)
    n=fan_fill(vs, target, 'pelvis')
    print('  crotch cap',n)

# 3. force skirt/belly verts to drop thigh weights
#    (any vert mainly on the body, or far from both thigh shafts)
Mw=mesh.matrix_world.inverted()
hip={}; ax={}; leng={}
for S in 'LR':
    b=arm.pose.bones[f'thigh.{S}']
    hip[S]=Mw@(arm.matrix_world@b.head)
    kn=Mw@(arm.matrix_world@b.tail)
    ax[S]=(kn-hip[S]).normalized(); leng[S]=(kn-hip[S]).length

def trad(co,S):
    w=max(0.0,min(1.0,(co-hip[S]).dot(ax[S])/max(leng[S],1e-6)))
    return (co-(hip[S]+ax[S]*w*leng[S])).length

cleaned=0
for v in bm.verts:
    if not v.is_valid: continue
    d=v[dl]
    m=main(v)
    for S in 'LR':
        gi=gix[f'thigh.{S}']
        if gi not in d: continue
        if m in BODY_N or trad(v.co,S)>0.07:
            del d[gi]
            if len(d)==0: d[gix['pelvis']]=1.0
            cleaned+=1
print('cleared thigh weights',cleaned)

bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v.is_valid], dist=0.0004)
bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f.is_valid])
print('final verts',len([v for v in bm.verts if v.is_valid]),
      'faces',len([f for f in bm.faces if f.is_valid]))
bm.to_mesh(mesh.data); mesh.data.update(); bm.free()
bpy.ops.wm.save_as_mainfile(filepath='/workspace/toes-v2/joinfix/foot-asteriornis.blend')
print('saved')
