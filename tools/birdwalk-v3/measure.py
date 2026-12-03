import bpy,sys,math,json
from mathutils import Vector as V
D=bpy.data;C=bpy.context
glb,fit,scale,vwalk,vrun=sys.argv[sys.argv.index('--')+1:][:5]
fit=float(fit);scale=float(scale);vwalk=float(vwalk);vrun=float(vrun)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
arm=[o for o in D.objects if o.type=='ARMATURE'][0]
mesh=max([o for o in D.objects if o.type=='MESH'],key=lambda o:len(o.data.vertices))
arm.data.pose_position='REST'; C.view_layer.update()
pts=[mesh.matrix_world@v.co for v in mesh.data.vertices]
sx=max(p.x for p in pts)-min(p.x for p in pts); sz=max(p.y for p in pts)-min(p.y for p in pts); sy=max(p.z for p in pts)-min(p.z for p in pts)
k=fit/max(sx,sz); 
if sy*k>fit*1.25: k=fit*1.25/sy
arm.data.pose_position='POSE'
sc=C.scene
res={'k':round(k,4),'size':[round(sx,3),round(sz,3),round(sy,3)]}
for clip,v in (('walk',vwalk),('run',vrun)):
    act=[a for a in D.actions if a.name==clip][0]
    arm.animation_data.action=act
    if hasattr(arm.animation_data,'action_slot') and act.slots:
        try: arm.animation_data.action_slot=act.slots[0]
        except Exception: pass
    f0,f1=act.frame_range; T=(f1-f0)/sc.render.fps
    n=int(round(f1-f0)); data={'L':[],'R':[]}
    for i in range(n):
        sc.frame_set(int(f0)+i); C.view_layer.update()
        for S in 'LR':
            pb=arm.pose.bones['meta.'+S]; p=arm.matrix_world@pb.tail
            data[S].append((i/n*T,p.y,p.z))
    zmin=min(p[2] for S in 'LR' for p in data[S])
    out={}
    for S in 'LR':
        flags=[p[2]<zmin+0.006 for p in data[S]]
        i0=next(i for i in range(n) if flags[i] and not flags[i-1])
        st=[]
        for j in range(n):
            i=(i0+j)%n
            if not flags[i]: break
            t,y,z=data[S][i]; st.append((t+(T if i<i0 else 0),y,z))
        # forward = -y in blender (character faces -Y): foot moves +y in stance relative body
        ts=[p[0] for p in st]; ys=[p[1] for p in st]
        m=len(st)
        # linear fit
        tm=sum(ts)/m; ym=sum(ys)/m
        # handle wrap: unwrap times
        slope=sum((t-tm)*(y-ym) for t,y in zip(ts,ys))/max(1e-9,sum((t-tm)**2 for t in ts))
        res_=[y-(ym+slope*(t-tm)) for t,y in zip(ts,ys)]
        out[S]=(slope,max(res_)-min(res_),m/n,max(p[2] for p in st)-min(p[2] for p in st))
    slope=sum(abs(out[S][0]) for S in 'LR')/2
    gait=slope*k*scale
    slip=max(out[S][1] for S in 'LR')*k*scale
    tsn=v/gait
    res[clip]={'T':T,'slope_model':round(slope,3),'gait':round(gait,3),'speed':v,'ts':round(tsn,2),'cycles_per_s':round(tsn/T,2),'stance_frac':round(sum(out[S][2] for S in 'LR')/2,2),
      'slip_cm_world(1u=1m)':round(slip*100,2),'slipL':round(out['L'][1]*k*scale*100,2),'slipR':round(out['R'][1]*k*scale*100,2),'padLift_cm':round(max(out[S][3] for S in 'LR')*k*scale*100,2),'slopeL':round(out['L'][0],3),'slopeR':round(out['R'][0],3)}
print('RESULT',json.dumps(res))
