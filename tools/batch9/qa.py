import bpy, sys, math, os
from mathutils import Vector, Matrix
a=sys.argv[sys.argv.index('--')+1:]; SRC,ID=a[0],a[1]; CLIPS=a[2].split(',') if len(a)>2 else None
TMP=f'/tmp/b9qa/{ID}'; os.makedirs(TMP,exist_ok=True)
D=bpy.data; C=bpy.context
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm=[o for o in D.objects if o.type=='ARMATURE'][0]
ms=[o for o in D.objects if o.type=='MESH' and any(m.type=='ARMATURE' for m in o.modifiers)]
for o in D.objects:
    if o.type=='MESH' and o not in ms: o.hide_render=True
sc=C.scene; sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.color_type='TEXTURE'; sc.display.shading.light='STUDIO'
sc.render.resolution_x=240; sc.render.resolution_y=180
w=D.worlds.new('w'); sc.world=w; w.color=(0.8,0.82,0.85)
# ground grid plane for contact reading
bpy.ops.mesh.primitive_plane_add(size=6); gp=C.active_object
mat=D.materials.new('g'); mat.diffuse_color=(0.55,0.6,0.5,1); gp.data.materials.append(mat); gp.location.z=-0.0005
pts=[o.matrix_world@v.co for o in ms for v in o.data.vertices]
mn=Vector([min(p[i] for p in pts) for i in range(3)]); mx=Vector([max(p[i] for p in pts) for i in range(3)])
c=(mn+mx)/2; s=max(mx-mn); print("BB",mn,mx,[o.name for o in ms])
cd=D.cameras.new('c'); cam=D.objects.new('c',cd); sc.collection.objects.link(cam); sc.camera=cam; cd.type='ORTHO'; cd.ortho_scale=max(max(mx.x-mn.x,mx.y-mn.y),(mx.z-mn.z)*4/3)*1.08
def aim(d):
    loc=c+Vector(d)*3*s; z=(loc-c).normalized(); x=Vector((0,0,1)).cross(z).normalized(); y=z.cross(x)
    cam.matrix_world=Matrix(((x.x,y.x,z.x,loc.x),(x.y,y.y,z.y,loc.y),(x.z,y.z,z.z,loc.z),(0,0,0,1)))
acts={x.name.split('|')[-1].split('_')[0] if False else x.name: x for x in D.actions}
print('CLIPS',sorted(acts))
views=[('side',(1,0,0.12)),('front',(0,-1,0.12)),('back',(0,1,0.12))]
for an,act in acts.items():
    key=an.lower()
    if CLIPS and not any(k==key or key.startswith(k) for k in CLIPS): continue
    arm.animation_data.action=act
    if hasattr(arm.animation_data,'action_slot') and act.slots: arm.animation_data.action_slot=act.slots[0]
    f0,f1=act.frame_range; n=6
    for vn,d in views:
        aim(d)
        for i in range(n):
            f=int(round(f0+(f1-f0)*i/n)); sc.frame_set(f)
            sc.render.filepath=f'{TMP}/{key}_{vn}_{i}.png'; bpy.ops.render.render(write_still=True)
