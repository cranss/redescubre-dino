# birdwalk-v3: replace the weaker foot (meta+toes+hallux) with the mirror of the source foot.
import bpy, bmesh, sys, math
from mathutils import Vector as V
D=bpy.data
CHAR,SRC=sys.argv[sys.argv.index("--")+1:][:2]
DST='R' if SRC=='L' else 'L'
bpy.ops.wm.open_mainfile(filepath=f'/workspace/toes-v2/foot-{CHAR}.blend')
arm=[o for o in D.objects if o.type=='ARMATURE'][0]
mesh=max([o for o in D.objects if o.type=='MESH'],key=lambda o:len(o.data.vertices))
FOOT=lambda S:{f'{n}.{S}' for n in ('thigh','shin','meta','toe','toeA','toeB','toeC','hal')}
# bones (rest, armature space == world here)
eb_names=sorted(FOOT(SRC))
rest={n:(arm.data.bones[n].head_local.copy(),arm.data.bones[n].tail_local.copy(),arm.data.bones[n].parent.name,arm.data.bones[n].use_connect) for n in eb_names if n in arm.data.bones}
M=lambda p:V((-p.x,p.y,p.z))
off=V((0,0,0))
T=lambda p:M(p)+off
bm=bmesh.new(); bm.from_mesh(mesh.data); bm.verts.ensure_lookup_table(); V0=list(bm.verts)
dl=bm.verts.layers.deform.active
vg={g.index:g.name for g in mesh.vertex_groups}
def main(v):
    d=v[dl]
    return vg[max(d.keys(),key=lambda k:d[k])] if len(d) else ''
sets={S:{v.index for v in bm.verts if main(v) in FOOT(S)} for S in 'LR'}
fsrc=[f for f in bm.faces if any(v.index in sets[SRC] for v in f.verts)]
DIL=int(sys.argv[-1]) if sys.argv[-1].isdigit() else 0
for _ in range(DIL):
    cur=set(fsrc); vs={v for f in fsrc for v in f.verts if v.co.z>0.2}
    fsrc=list(cur|{f for v in vs for f in v.link_faces})
    for f in fsrc:
        for v in f.verts: pass
fdst=[f for f in bm.faces if any(v.index in sets[DST] for v in f.verts)]
# copy verts: all verts of fsrc
cv=sorted({v.index for f in fsrc for v in f.verts})
sw=lambda n:(n[:-1]+DST) if n.endswith('.'+SRC) else n
gidx={g.name:g.index for g in mesh.vertex_groups}
uv=bm.loops.layers.uv.active
newv={}
for i in cv:
    o=V0[i]; n=bm.verts.new(T(o.co))
    nd=n[dl]
    for k,w in o[dl].items(): nd[gidx[sw(vg[k])]]=w
    newv[i]=n
srcring={i for i in cv if i not in sets[SRC]}
newf=[]
for f in fsrc:
    vs=[newv[v.index] for v in f.verts][::-1]
    try: nf=bm.faces.new(vs)
    except ValueError: continue
    # uv: reversed loop order
    lo=list(f.loops)[::-1]
    for l,ol in zip(nf.loops,lo):
        l[uv].uv=ol[uv].uv.copy()
    nf.material_index=f.material_index; nf.smooth=f.smooth
    newf.append(nf)
dring={v.index for f in fdst for v in f.verts if v.index not in sets[DST]}
dring_v=[V0[i] for i in dring]
bmesh.ops.delete(bm,geom=fdst,context='FACES_ONLY')
bmesh.ops.delete(bm,geom=[V0[i] for i in sets[DST] if V0[i].is_valid and not V0[i].link_faces],context='VERTS')
# bridge
def ring_edges(vs):
    s=set(vs); return list({e for v in vs if v.is_valid for e in v.link_edges if e.verts[0] in s and e.verts[1] in s and (len(e.link_faces)==1)})
e1=ring_edges(dring_v); e2=ring_edges([newv[i] for i in srcring])
print('rings',len(dring),len(srcring),'edges',len(e1),len(e2))
def loops(es):
    from collections import defaultdict
    adj=defaultdict(list)
    for e in es:
        a,b=e.verts; adj[a].append(b); adj[b].append(a)
    seen=set();n=0;sz=[]
    for v in adj:
        if v in seen: continue
        st=[v];seen.add(v);c=0
        while st:
            x=st.pop();c+=1
            for y in adj[x]:
                if y not in seen: seen.add(y);st.append(y)
        n+=1;sz.append(c)
    return sz
print('loops dst',loops(e1),'src',loops(e2))
bmesh.ops.triangle_fill(bm,use_beauty=True,edges=e1)
bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
bm.to_mesh(mesh.data); bm.free()
mesh.data.update()
# bones
bpy.context.view_layer.objects.active=arm
bpy.ops.object.mode_set(mode='EDIT')
E=arm.data.edit_bones
for n,(h,t,par,con) in rest.items():
    d=sw(n)
    if d not in E: continue
    E[d].head=T(h); E[d].tail=T(t)
    # mirror roll
    E[d].roll=-E[n].roll
bpy.ops.object.mode_set(mode='OBJECT')
print('tris',sum(len(p.vertices)-2 for p in mesh.data.polygons))
bpy.ops.wm.save_as_mainfile(filepath=f'/workspace/toes-v2/sym/foot-{CHAR}.blend')
