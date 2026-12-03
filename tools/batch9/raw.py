import bpy, sys, math
from mathutils import Vector, Matrix
a=sys.argv[sys.argv.index('--')+1:]; SRC,OUT=a[0],a[1]
D=bpy.data; C=bpy.context
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ms=[o for o in D.objects if o.type=='MESH']
pts=[o.matrix_world@v.co for o in ms for v in o.data.vertices]
mn=Vector([min(p[i] for p in pts) for i in range(3)]); mx=Vector([max(p[i] for p in pts) for i in range(3)])
print('BBOX',[round(x,3) for x in mn],[round(x,3) for x in mx],'verts',len(pts),'faces',sum(len(o.data.polygons) for o in ms),'objs',len(ms), 'arm',[o.name for o in D.objects if o.type=='ARMATURE'])
c=(mn+mx)/2; s=max(mx-mn)
sc=C.scene; sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.color_type='TEXTURE'; sc.display.shading.light='STUDIO'
sc.render.resolution_x=480; sc.render.resolution_y=360
w=D.worlds.new('w'); sc.world=w; w.color=(0.75,0.77,0.8)
cd=D.cameras.new('c'); cam=D.objects.new('c',cd); sc.collection.objects.link(cam); sc.camera=cam; cd.type='ORTHO'; cd.ortho_scale=s*1.1
def aim(d,up=(0,0,1)):
    loc=c+Vector(d)*3*s; z=(loc-c).normalized(); x=Vector(up).cross(z)
    if x.length<.1: x=Vector((1,0,0)).cross(z)
    x.normalize(); y=z.cross(x); cam.matrix_world=Matrix(((x.x,y.x,z.x,loc.x),(x.y,y.y,z.y,loc.y),(x.z,y.z,z.z,loc.z),(0,0,0,1)))
for n,d,up in [('px',(1,0,0),(0,0,1)),('nx',(-1,0,0),(0,0,1)),('py',(0,1,0),(0,0,1)),('ny',(0,-1,0),(0,0,1)),('top',(0,0,1),(0,1,0)),('bot',(0,0,-1),(0,1,0))]:
    aim(d,up); sc.render.filepath=f'{OUT}_{n}.png'; bpy.ops.render.render(write_still=True)
