# toes-v2: reachable stride (crouched hips), untwisted leg chain (arc rotations, sagittal),
# stance toes world-flat with measured underside pitch, hallux weighted to the toe bone.
import bpy, math, sys, os, bmesh
from mathutils import Vector, Matrix, Quaternion
from collections import defaultdict
D=bpy.data; C=bpy.context; V=Vector
argv=sys.argv[sys.argv.index('--')+1:]
CHAR=argv[0]
HALLUX = 'nohallux' not in argv
CFG={
 'red_junglefowl':dict(blend='/workspace/redescubre-models/gallus-geon-v1.blend',out='/workspace/toes-v2/out4/red_junglefowl.glb',walk_N=24,run_N=16,walk_H=0.05,run_H=0.08,dz_walk=0.07,dz_run=0.08),
 'asteriornis':dict(blend='/workspace/redescubre-models/asteriornis-geon-v1.blend',out='/workspace/toes-v2/out4/asteriornis.glb',walk_N=24,run_N=16,walk_H=0.05,run_H=0.08,dz_walk=0.07,dz_run=0.08),
 'archaeopteryx':dict(blend='/workspace/redescubre-models/archaeopteryx-geon-v3.blend',out='/workspace/toes-v2/out4/archaeopteryx.glb',walk_N=30,run_N=18,walk_H=0.04,run_H=0.065,dz_walk=0.03,dz_run=0.04),
}
cfg=CFG[CHAR]; os.makedirs('/workspace/toes-v2/out4',exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=f'/workspace/toes-v2/sym/foot-{CHAR}.blend')
sc=C.scene; sc.render.fps=30
arm=[o for o in D.objects if o.type=='ARMATURE'][0]
mesh=max([o for o in D.objects if o.type=='MESH'],key=lambda o:len(o.data.vertices))

# ---------- mesh cleanup (webs between tail/wing and lower leg, loose islands)
def clean_mesh():
    bpy.ops.object.mode_set(mode='OBJECT')
    def main_bone(i):
        best=(0.0,'?')
        for g in mesh.vertex_groups:
            try: w=g.weight(i)
            except RuntimeError: continue
            if w>best[0]: best=(w,g.name)
        return best[1]
    mains=[main_bone(i) for i in range(len(mesh.data.vertices))]
    bm=bmesh.new(); bm.from_mesh(mesh.data); bm.faces.ensure_lookup_table()
    low=lambda n:n.startswith(('shin.','meta.','toe.'))
    oth=lambda n:n.startswith(('tail','humerus.','ulna.','primaries.','radius.','carp.','hand.'))
    kill=[f for f in bm.faces if any(oth(mains[v.index]) for v in f.verts) and any(low(mains[v.index]) for v in f.verts)]
    if kill: bmesh.ops.delete(bm,geom=kill,context='FACES')
    bmesh.ops.delete(bm,geom=[e for e in bm.edges if not e.link_faces],context='EDGES')
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    # keep largest face island
    bm.faces.ensure_lookup_table()
    seen=set(); isl=[]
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
    drop=[f for c in isl[1:] for f in c]
    if drop: bmesh.ops.delete(bm,geom=drop,context='FACES')
    bmesh.ops.delete(bm,geom=[e for e in bm.edges if not e.link_faces],context='EDGES')
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    bm.to_mesh(mesh.data); mesh.data.update(); bm.free()
    print('clean: web faces',len(kill),'islands dropped',len(drop),'faces now',len(mesh.data.polygons))

C.view_layer.objects.active=arm
bpy.ops.object.mode_set(mode='POSE')
P=arm.pose.bones
def reset_pose():
    for pb in P:
        pb.location=(0,0,0); pb.scale=(1,1,1)
        if pb.rotation_mode=='QUATERNION': pb.rotation_quaternion=(1,0,0,0)
        else: pb.rotation_euler=(0,0,0)
def wh(n): return arm.matrix_world@P[n].head
def wt(n): return arm.matrix_world@P[n].tail
def set_action(act):
    arm.animation_data_create(); arm.animation_data.action=act
    if hasattr(arm.animation_data,'action_slot') and act.slots:
        try: arm.animation_data.action_slot=act.slots[0]
        except Exception: pass
reset_pose(); C.view_layer.update()
bind={}
for n in ['thigh.L','thigh.R','shin.L','shin.R','meta.L','meta.R','pelvis']+[n for n in P.keys() if n.startswith(('toeA','toeB','toeC','hal.','toe.'))]:
    bind[n]=dict(head=wh(n).copy(),tail=wt(n).copy())
rest_rot={}   # armature-space rest rotation of each leg bone
for n in bind:
    if n!='pelvis': rest_rot[n]=P[n].bone.matrix_local.to_3x3().copy()
footB={S:bind[f'meta.{S}']['tail'].copy() for S in 'LR'}
hipB={S:bind[f'thigh.{S}']['head'].copy() for S in 'LR'}
avg_foot=(footB['L']+footB['R'])/2
avg_hip=(hipB['L']+hipB['R'])/2
cyc_c=avg_hip.y+0.3*(avg_foot.y-avg_hip.y)
bind_dir={n:(bind[n]['tail']-bind[n]['head']).normalized() for n in bind if n!='pelvis'}
chainlen={S:sum(P[f'{j}.{S}'].length for j in ('thigh','shin','meta')) for S in 'LR'}
print('CHAR',CHAR,'chain',{k:round(v,3) for k,v in chainlen.items()})

# ---------- digits and ground offset (rest is already flat per digit)
vg={g.index:g.name for g in mesh.vertex_groups}
DIG={S:[n for n in P.keys() if n.endswith('.'+S) and n.startswith(('toeA','toeB','toeC','hal.','toe.'))] for S in 'LR'}
gz={}
for S in 'LR':
    names=set(DIG[S])-{f'toe.{S}'}
    zs=[v.co.z for v in mesh.data.vertices if any(vg[g.group] in names and g.weight>0.5 for g in v.groups)]
    gz[S]=footB[S].z-min(zs)
    print('foot',S,'digits',sorted(DIG[S]),'ankle height above pad',round(gz[S],4),'pad verts',len(zs))
# ---------- IK rig
def ensure_empty(name,loc):
    o=D.objects.get(name) or D.objects.new(name,None)
    if o.name not in sc.collection.objects: sc.collection.objects.link(o)
    o.empty_display_size=0.04; o.location=loc; return o
for S in 'LR':
    for c in list(P[f'meta.{S}'].constraints): P[f'meta.{S}'].constraints.remove(c)
for n in ('thigh.L','thigh.R','shin.L','shin.R','meta.L','meta.R'): P[n].ik_stretch=0.0
tgt={};pole={}
for S,s in (('L',1),('R',-1)):
    tgt[S]=ensure_empty(f'WL_tgt.{S}',footB[S])
    pole[S]=ensure_empty(f'WL_pole.{S}',bind[f'shin.{S}']['head']+V((s*0.18,-0.08,0.02)))
    ik=P[f'meta.{S}'].constraints.new('IK'); ik.name='WL_IK'; ik.target=tgt[S]; ik.chain_count=3
    ik.use_tail=True; ik.pole_target=pole[S]; ik.iterations=200; ik.weight=1; ik.pole_angle=0
    if hasattr(ik,'use_stretch'): ik.use_stretch=False
def err_hold():
    return sum((wt(f'meta.{S}')-footB[S]).length for S in 'LR')
best=(1e9,0)
for ang in range(0,360,15):
    for S in 'LR': P[f'meta.{S}'].constraints['WL_IK'].pole_angle=math.radians(ang)
    reset_pose()
    for S in 'LR': tgt[S].location=footB[S]
    C.view_layer.update()
    e=err_hold()
    if e<best[0]: best=(e,ang)
for S in 'LR': P[f'meta.{S}'].constraints['WL_IK'].pole_angle=math.radians(best[1])
print('pole angle',best[1],'bind err',round(best[0],4))

hw=0.5*(abs(hipB['L'].x)+abs(hipB['R'].x))
FW=hw*1.3            # foot track half width (hip-width apart, a bit toward midline)
hipY=0.5*(hipB['L'].y+hipB['R'].y); hipZ=0.5*(hipB['L'].z+hipB['R'].z)
HS={'L':hipB['L'].copy(),'R':hipB['R'].copy()}
SHIFT=0.35*hw   # lateral pelvis shift toward stance leg
print('hw',hw,'FW',FW,'hip common',hipY,hipZ)
def hip_target(t,S,dz):
    b=HS[S]; return V((b.x,b.y,b.z-dz))
def foot_ground(S): return V((footB[S].x,0,gz[S]))
def ease(x): return x*x*(3-2*x)
BETA=0.5
def foot_target(t,S,amp,H):
    sgn=1 if S=='L' else -1
    u=(t+(0 if S=='L' else 0.5))%1.0
    if u<BETA: fwd=amp*(1-2*u/BETA); sw=0.0                 # stance: linear (no skate)
    else:
        s_=(u-BETA)/(1-BETA); fwd=amp*(-1+2*ease(s_)); sw=s_
    lift=H*(math.sin(math.pi*sw)**0.85) if sw>0 else 0.0
    lat=0.5*hw*math.sin(math.pi*sw) if sw>0 else 0.0   # swing bows outward -> clears stance leg
    return V((sgn*(FW+lat),cyc_c-fwd,gz[S]+lift)),sw
def pick_amp(dz):
    R=0.95*min(chainlen.values())
    for ai in range(100,29,-2):
        amp=ai/100*0.16; ok=True
        for k in range(64):
            t=k/64
            for S in 'LR':
                ft,_=foot_target(t,S,amp,0); ht=hip_target(t,S,dz)
                if (ft-ht).length>R: ok=False
        if ok: return amp
    return 0.05
def swing_curl_deg(sw):  # toes close slightly mid-swing, reopen (=0) at lift-off and before contact
    return 28.0*math.sin(math.pi*min(1,sw))**1.5 if sw>0 else 0.0

def arm_mat_rot(R):  # 3x3 armature-space rotation -> 4x4
    return R.to_4x4()
def aim_bone(name,head_world,dir_world,bind_d):
    """Pose bone so its axis points along dir_world with only the shortest-arc rotation from
    bind (no roll about its own axis), head kept at head_world."""
    pb=P[name]
    arc=bind_d.rotation_difference(dir_world.normalized())
    Rm=arc.to_matrix()@rest_rot[name]
    M=Rm.to_4x4(); M.translation=head_world
    pb.matrix=arm.matrix_world.inverted()@M
def untwist_leg(S,ht,toe_dir):
    # joints from the IK result
    thead=ht
    kn=wh(f'shin.{S}'); an=wh(f'meta.{S}'); ba=wt(f'meta.{S}')
    P[f'thigh.{S}'].rotation_mode='QUATERNION'
    dirs=[('thigh',thead,kn),('shin',kn,an),('meta',an,ba)]
    for j,h,t in dirs:
        n=f'{j}.{S}'
        aim_bone(n,h,(t-h),bind_dir[n]); C.view_layer.update()
        if P[n].bone.use_connect: P[n].location=(0,0,0)
        C.view_layer.update()
    aim_bone(f'toe.{S}',wt(f'meta.{S}'),toe_dir,bind_dir[f'toe.{S}']); P[f'toe.{S}'].location=(0,0,0)
    C.view_layer.update()

LEG=[f'{j}.{S}' for S in 'LR' for j in ('thigh','shin','meta')]+[n for S in 'LR' for n in DIG[S]]
def bake_clip(act_name,N,H,dz):
    global BETA
    BETA=0.45 if act_name=='walk' else 0.38
    amp=pick_amp(dz+0.03)
    print(act_name,'dz',dz,'stride amp',amp)
    act=[a for a in D.actions if a.name==act_name][0]; set_action(act)
    for S in 'LR': P[f'meta.{S}'].constraints['WL_IK'].mute=False
    root=P['root']
    # keep original root keys, add crouch dz via location (armature-space z)
    root_off=root.bone.matrix_local.to_3x3().inverted()@V((0,0,-dz))
    bases={}
    for f in range(N+1):
        sc.frame_set(f); C.view_layer.update(); bases[f]=root.location.copy()
    for f in range(N+1):
        t=f/N; sc.frame_set(f); C.view_layer.update()
        bob=(0.014 if act_name=='walk' else 0.018)*cfg.get('bobk',1.0)
        sh=SHIFT*math.cos(2*math.pi*(t-BETA/2))
        root.location=root.bone.matrix_local.to_3x3().inverted()@V((sh,0,-dz+bob*math.cos(4*math.pi*(t-BETA/2))-bob)); root.keyframe_insert('location',frame=f)
        C.view_layer.update()
        for S in 'LR':
            ht=hip_target(t,S,0.0)   # dz already applied via root crouch; hip shift relative
            P[f'thigh.{S}'].location=(P[f'thigh.{S}'].bone.matrix_local.to_3x3().inverted()@(to_arm(ht)-to_arm(hipB[S])))
            ft,sw=foot_target(t,S,amp,H); tgt[S].location=ft
            sgn=1 if S=='L' else -1
            hw=wh(f'thigh.{S}')
            pole[S].location=V((hw.x+sgn*0.12,(hw.y+ft.y)*0.5-0.10,hw.z-0.05))
        C.view_layer.update()
        for n in ('thigh.L','thigh.R'): P[n].keyframe_insert('location',frame=f)
        for S in 'LR':
            tgt[S].keyframe_insert('location',frame=f); pole[S].keyframe_insert('location',frame=f)
    bpy.ops.pose.select_all(action='DESELECT')
    for n in LEG[:0]+[f'{j}.{S}' for S in 'LR' for j in ('thigh','shin','meta')]: P[n].select=True
    arm.data.bones.active=arm.data.bones['thigh.L']
    bpy.ops.nla.bake(frame_start=0,frame_end=N,step=1,only_selected=True,visual_keying=True,clear_constraints=False,use_current_action=True,bake_types={'POSE'})
    # untwist + toes, keyed on the baked pose
    for S in 'LR': P[f'meta.{S}'].constraints['WL_IK'].mute=True
    for f in range(N+1):
        t=f/N; sc.frame_set(f); C.view_layer.update()
        # IK-solved joints are stored by the bake: read them, then rebuild without roll
        pre={S:(wh(f'thigh.{S}').copy(),wh(f'shin.{S}').copy(),wh(f'meta.{S}').copy(),wt(f'meta.{S}').copy()) for S in 'LR'}
        for S in 'LR':
            ft,sw=foot_target(t,S,amp,H)
            q=Quaternion(V((1,0,0)),math.radians(swing_curl_deg(sw)))
            th,kn,an,ba=pre[S]
            for j,h,tl in (('thigh',th,kn),('shin',kn,an),('meta',an,ba)):
                n=f'{j}.{S}'
                aim_bone(n,h,(tl-h),bind_dir[n]); C.view_layer.update()
                if P[n].bone.use_connect: P[n].location=(0,0,0)
                C.view_layer.update()
            for n in DIG[S]:
                dwant=(q@bind_dir[n]) if not n.startswith('toe.') else bind_dir[n]
                aim_bone(n,ba,dwant,bind_dir[n]); P[n].location=(0,0,0); C.view_layer.update()
        for n in LEG:
            P[n].rotation_mode='QUATERNION'
            P[n].keyframe_insert('rotation_quaternion',frame=f)
            if not P[n].bone.use_connect: P[n].keyframe_insert('location',frame=f)
    close(act)
def to_arm(v): return arm.matrix_world.inverted()@v
def close(act):
    f0=int(act.frame_range[0]); f1=int(act.frame_range[1])
    sc.frame_set(f0); C.view_layer.update()
    st={pb.name:(pb.location.copy(),pb.rotation_quaternion.copy() if pb.rotation_mode=='QUATERNION' else None) for pb in P}
    sc.frame_set(f1)
    for pb in P:
        l,q=st[pb.name]; pb.location=l
        pb.keyframe_insert('location',frame=f1)
        if q is not None: pb.rotation_quaternion=q; pb.keyframe_insert('rotation_quaternion',frame=f1)

bake_clip('walk',cfg['walk_N'],cfg['walk_H'],cfg['dz_walk'])
bake_clip('run',cfg['run_N'],cfg['run_H'],cfg['dz_run'])
for S in 'LR':
    for c in list(P[f'meta.{S}'].constraints): P[f'meta.{S}'].constraints.remove(c)
for o in list(D.objects):
    if o.name.startswith('WL_'): D.objects.remove(o,do_unlink=True)
set_action([a for a in D.actions if a.name=='walk'][0]); sc.frame_set(0); C.view_layer.update()
bpy.ops.object.mode_set(mode='OBJECT')
for a in list(D.actions):
    if a.name.startswith('ctrl_'): D.actions.remove(a)
for o in D.objects: o.select_set(False)
mesh.select_set(True); arm.select_set(True); C.view_layer.objects.active=arm
for img in list(D.images):
    if img.size[0]>1024 or img.size[1]>1024: img.scale(1024,1024)
out=cfg['out']
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=1,export_anim_slide_to_zero=True,export_optimize_animation_size=True,export_def_bones=False,export_yup=True,export_apply=False)
print('exported',out,os.path.getsize(out))
bpy.ops.wm.save_as_mainfile(filepath=out.replace('.glb','.blend'))
