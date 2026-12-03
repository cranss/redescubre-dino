# Fix asteriornis thigh-belly webbing: cut spanning faces, close belly,
# add short thigh stumps that start inside the body, reweight cleanly.
import bpy, bmesh, math, sys, os
from mathutils import Vector as V, Matrix, kdtree
from collections import defaultdict
D=bpy.data; C=bpy.context

SRC='/workspace/toes-v2/sym/foot-asteriornis.blend'
OUT='/workspace/toes-v2/joinfix/foot-asteriornis.blend'
bpy.ops.wm.open_mainfile(filepath=SRC)
arm=[o for o in D.objects if o.type=='ARMATURE'][0]
mesh=max([o for o in D.objects if o.type=='MESH'],key=lambda o:len(o.data.vertices))
# rest pose
if arm.animation_data: arm.animation_data.action=None
for pb in arm.pose.bones:
    pb.location=(0,0,0); pb.scale=(1,1,1)
    if pb.rotation_mode=='QUATERNION': pb.rotation_quaternion=(1,0,0,0)
    else: pb.rotation_euler=(0,0,0)
C.view_layer.update()

# ---------- helpers
C.view_layer.objects.active=mesh
bpy.ops.object.mode_set(mode='OBJECT')
vg={g.index:g.name for g in mesh.vertex_groups}
gix={g.name:g.index for g in mesh.vertex_groups}
LEG_N=lambda S:{f'{n}.{S}' for n in ('thigh','shin','meta','toe','toeA','toeB','toeC','hal')}
ALL_LEG=LEG_N('L')|LEG_N('R')
BODY_N={'pelvis','spine_01','spine_02','spine_03','root','tail_01','tail_02','tail_03'}

bm=bmesh.new(); bm.from_mesh(mesh.data)
bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table(); bm.edges.ensure_lookup_table()
dl=bm.verts.layers.deform.active
uvl=bm.loops.layers.uv.active

def main(v):
    d=v[dl]
    return vg[max(d.keys(),key=lambda k:d[k])] if d else '?'

# thigh bone axes in mesh space (identity world)
thigh_axis={}
knee={}
hip={}
for S in 'LR':
    b=arm.pose.bones[f'thigh.{S}']
    h=arm.matrix_world@b.head; t=arm.matrix_world@b.tail
    # mesh is at identity typically
    Mw=mesh.matrix_world.inverted()
    hip[S]=Mw@h; knee[S]=Mw@t
    thigh_axis[S]=((Mw@t)-(Mw@h)).normalized()
    print('thigh',S,'hip',tuple(round(x,3) for x in hip[S]),'knee',tuple(round(x,3) for x in knee[S]))

def dist_to_thigh(co,S):
    h=hip[S]; ax=thigh_axis[S]; L=(knee[S]-h).length
    w=max(0.0,min(1.0,(co-h).dot(ax)/max(L,1e-6)))
    return (co-(h+ax*w*L)).length, w

# Classify verts:
#  - LEG if main is shin/meta/toes OR (thigh AND close to bone, radial < 0.045)
#  - WEB candidates: thigh verts far from bone, or pelvis verts very close to a thigh and connected to leg
#  - BODY otherwise
is_leg=set(); is_web_v=set()
for v in bm.verts:
    m=main(v)
    if m in ALL_LEG and not m.startswith('thigh'):
        is_leg.add(v.index); continue
    if m.startswith('thigh'):
        S=m[-1]
        d,w=dist_to_thigh(v.co,S)
        if d<=0.045:
            is_leg.add(v.index)
        else:
            is_web_v.add(v.index)

# faces that mix LEG and BODY/web, or are web-only spanning sheets in the hip region
web_faces=[]
for f in bm.faces:
    ids=[v.index for v in f.verts]
    nleg=sum(i in is_leg for i in ids)
    nweb=sum(i in is_web_v for i in ids)
    nbod=len(ids)-nleg-nweb
    # mixed leg+body
    if nleg and (nbod or nweb):
        # allow faces at a tight junction (all verts near a thigh bone)
        near=False
        for S in 'LR':
            if all(dist_to_thigh(v.co,S)[0]<0.05 for v in f.verts):
                near=True
        if not near:
            web_faces.append(f)
            continue
    # web-only or body faces that are slivers hanging in the crotch
    if nweb and not nleg:
        web_faces.append(f)

print('leg verts',len(is_leg),'web verts',len(is_web_v),'web faces',len(web_faces),
      'area',round(sum(f.calc_area() for f in web_faces),4))

# Also: long faces under the belly connecting the two thighs or a thigh to far belly
extra=[]
for f in bm.faces:
    if f in web_faces: continue
    c=f.calc_center_median()
    if not (0.28<=c.z<=0.50 and abs(c.x)<0.16): continue
    ev=[e.calc_length() for e in f.edges]
    # very long edge under belly = webbing
    if ev and max(ev)>0.07:
        # and spans in x or y a lot
        xs=[v.co.x for v in f.verts]; ys=[v.co.y for v in f.verts]
        if max(xs)-min(xs)>0.06 or max(ys)-min(ys)>0.08:
            extra.append(f)
print('extra long hip faces',len(extra),'area',round(sum(f.calc_area() for f in extra),4))
web_faces=list(set(web_faces)|set(extra))

# stash UVs of nearby body loops for later
body_uv_samples=[]  # (co, uv)
for f in bm.faces:
    if f in web_faces: continue
    if all(main(v) in BODY_N or main(v).startswith('spine') for v in f.verts):
        for lp in f.loops:
            body_uv_samples.append((lp.vert.co.copy(), lp[uvl].uv.copy()))
print('body uv samples',len(body_uv_samples))

# Delete web faces (faces only, keep verts for now)
bmesh.ops.delete(bm, geom=web_faces, context='FACES')
# delete loose verts
loose=[v for v in bm.verts if not v.link_faces]
print('loose verts deleted',len(loose))
bmesh.ops.delete(bm, geom=loose, context='VERTS')
bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table(); bm.edges.ensure_lookup_table()

# Find boundary loops
def boundary_loops():
    bed=[e for e in bm.edges if len(e.link_faces)==1]
    used=set(); loops=[]
    for e0 in bed:
        if e0 in used: continue
        loop=[e0]; used.add(e0)
        # walk
        cur=e0; v=e0.verts[1]
        guard=0
        while guard<10000:
            guard+=1
            nxt=None
            for e in v.link_edges:
                if e is cur or e not in bed or e in used: continue
                nxt=e; break
            if nxt is None:
                # try other direction from start if not closed
                break
            loop.append(nxt); used.add(nxt)
            v = nxt.verts[0] if nxt.verts[1] is v else nxt.verts[1]
            cur=nxt
            if v in e0.verts and len(loop)>2:
                break
        # ordered verts
        vs=[]
        # start
        a,b=loop[0].verts
        # pick direction
        vs=[a,b]
        for e in loop[1:]:
            vs.append(e.verts[0] if e.verts[1] is vs[-1] else e.verts[1])
        if vs[-1] is vs[0]: vs=vs[:-1]
        mid=sum((v.co for v in vs), V((0,0,0)))/len(vs)
        loops.append((loop, vs, mid))
    return loops

loops=boundary_loops()
print('boundary loops',len(loops))
for i,(_,vs,mid) in enumerate(loops):
    kinds=sorted(set(main(v) if v.is_valid else '?' for v in vs))
    print(f'  L{i} n={len(vs)} mid',tuple(round(x,3) for x in mid),'kinds',kinds)

bm.to_mesh(mesh.data); mesh.data.update()
# save intermediate for inspection
bpy.ops.wm.save_as_mainfile(filepath='/workspace/toes-v2/joinfix/aster-cut.blend')
print('saved cut, faces',len(mesh.data.polygons),'verts',len(mesh.data.vertices))
