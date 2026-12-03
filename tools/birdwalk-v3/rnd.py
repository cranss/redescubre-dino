import bpy,sys,os,math
from mathutils import Vector as V, Matrix
D=bpy.data;C=bpy.context
glb,outdir,prefix,clip,nfr=sys.argv[sys.argv.index('--')+1:][:5]
nfr=int(nfr); os.makedirs(outdir,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
arm=[o for o in D.objects if o.type=='ARMATURE'][0]
for o in D.objects:
    if o.type=='MESH' and len(o.data.vertices)<100: o.hide_render=True
sc=C.scene
sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.light='STUDIO'; sc.display.shading.color_type='TEXTURE'
sc.render.resolution_x=int(os.environ.get("RW",360)); sc.render.resolution_y=int(os.environ.get("RW",360))
if not sc.world: sc.world=D.worlds.new('W')
sc.world.color=(0.62,0.62,0.64)
bpy.ops.mesh.primitive_plane_add(size=4,location=(0,0,-0.002)); pl=C.active_object
m=D.materials.new('g'); m.diffuse_color=(0.35,0.4,0.35,1); pl.data.materials.append(m)
cam=D.objects.new('C',D.cameras.new('C')); sc.collection.objects.link(cam); sc.camera=cam
cam.data.type='ORTHO'; cam.data.clip_end=100; cam.data.ortho_scale=float(os.environ.get("OS",0.9))
if clip!='rest':
    act=[a for a in D.actions if a.name==clip][0]
    arm.animation_data_create(); arm.animation_data.action=act
    if hasattr(arm.animation_data,'action_slot') and act.slots:
        try: arm.animation_data.action_slot=act.slots[0]
        except Exception: pass
    f0,f1=act.frame_range
else: f0=f1=0
# char faces -Y? views: front from -Y, back +Y, side from +X
R={'front':Matrix(((1,0,0),(0,0,-1),(0,1,0))).to_4x4(),
   'back':Matrix(((-1,0,0),(0,0,1),(0,1,0))).to_4x4(),
   'side':Matrix(((0,0,1),(1,0,0),(0,1,0))).to_4x4()}
Z_=float(os.environ.get("CZ",0.3)); Y_=float(os.environ.get("CY",0))
pos={"front":V((0,-3,Z_)),"back":V((0,3,Z_)),"side":V((3,Y_,Z_))}
views=sys.argv[-1].split(',') if False else ['front','back','side']
for k in range(nfr):
    fr=f0+(f1-f0)*k/max(nfr,1) if clip!='rest' else 0
    fi=int(math.floor(fr+1e-9)); sc.frame_set(fi); sc.frame_subframe=fr-fi
    for v in views:
        M=R[v].copy(); M.translation=pos[v]; cam.matrix_world=M
        sc.render.filepath=f'{outdir}/{prefix}-{clip}-{v}-{k:02d}.png'; bpy.ops.render.render(write_still=True)
