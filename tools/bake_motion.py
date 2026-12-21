# SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL.
"""Blender 5: blender -b --factory-startup -P bake_motion.py -- FBX_FOLDER web/motion-bank.json"""
from pathlib import Path
import sys, math, json, array, base64, bpy
from mathutils import Matrix, Vector, Quaternion

SLOTS = dict(idle=['Breathing Idle'], walk=['Female Walk','Walking'],
             down=['Stand To Sit'], up=['Sit To Stand'], sit=['Sitting Idle'],
             talk=['Sitting Talking'], type=['Typing'], sleep=['Laying Idle','Sleeping Idle'],
             wave=['Waving'], stretch=['Stretching','Arm Stretching'])
NAMES = ['Hips','Spine','Head'] + [side+n for side in ('Left','Right') for n in
          ('Shoulder','Arm','ForeArm','Hand','Thigh','Calf','Foot')]
BASIS = Matrix.Rotation(-math.pi/2, 3, 'X')
DOWN = Vector((0,-1,0))
IDENTITY = Quaternion()
def normalized(v):
    return max(-32767, min(32767, round(v*32767)))

def convert(path, slot):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.fps=30
    bpy.ops.import_scene.fbx(filepath=str(path.resolve()), use_anim=True,
                             ignore_leaf_bones=False, automatic_bone_orientation=False)
    arm, = [o for o in scene.objects if o.type=='ARMATURE' and o.animation_data and o.animation_data.action]
    start,end=arm.animation_data.action.frame_range
    assert scene.render.fps==30 and 1 < end-start < 5400
    nodes={b.name.split(':')[-1]:b for b in arm.pose.bones}
    def space(mat):
        m=arm.matrix_world@mat
        return BASIS@m.translation, (BASIS@m.to_3x3()).to_quaternion()
    rest={n:space(b.bone.matrix_local) for n,b in nodes.items()}
    def position(n):
        return rest[n][0]
    length=sum((position(a)-position(b)).length for a,b in
               [('LeftUpLeg','LeftLeg'),('LeftLeg','LeftFoot')])
    # Directions are derived from joint centres, independent of FBX bone rolls.
    # The destination rig has vertical limbs and world-aligned local bases.
    axes={}
    for side in ['Left','Right']:
        for a,b in [('Arm','ForeArm'),('ForeArm','Hand'),('UpLeg','Leg'),('Leg','Foot')]:
            axes[side+a]=DOWN.rotation_difference((position(side+b)-position(side+a)).normalized())
        axes[side+'Hand']=axes[side+'ForeArm']
    lookup={n:n.replace('Thigh','UpLeg').replace('Calf','Leg') for n in NAMES}
    lookup['Spine']='Spine2'
    records=[]
    for i in range(round(start),round(end)+1):
        scene.frame_set(i)
        world={}
        for name,n in lookup.items():
            p,q=space(nodes[n].matrix)
            if n=='Hips': height=p.y
            world[name]=q@rest[n][1].inverted()@axes.get(n,IDENTITY)
        # Remove the world supine orientation. Bed alignment is a separate parent.
        if slot=='sleep':
            for n in world: world[n]=Quaternion((1,0,0),math.pi/2)@world[n]
        def rel(a,b): return world[a].inverted()@world[b]
        sample={'Hips':world['Hips'],'Spine':rel('Hips','Spine'),'Head':rel('Spine','Head')}
        for side in ['Left','Right']:
            sh,upper,fore,hand,leg,knee,foot=[side+n for n in ('Shoulder','Arm','ForeArm','Hand','Thigh','Calf','Foot')]
            sample[sh]=rel('Spine',sh)
            sample[upper]=rel(sh,upper)
            sample[fore]=rel(upper,fore)
            sample[hand]=rel(fore,hand)
            sample[leg]=rel('Hips',leg)
            sample[knee]=rel(leg,knee)
            sample[foot]=rel(knee,foot)
            # Resolve elbow flexion in a sagittal hinge. Do not inherit the T-pose's twist.
            u=world[upper]@DOWN
            v=world[fore]@DOWN
            bend=u.angle(v)
            if bend>.045:
                x=v.cross(u).normalized()
                plane=Matrix((x,-u,x.cross(-u))).transposed().to_quaternion()
                w=min(1,(bend-.045)/.35)
                flex=world[upper].slerp(plane,w)
                sample[upper]=world[sh].inverted()@flex
                sample[fore]=Quaternion((1,0,0),-bend)
                sample[hand]=(flex@sample[fore]).inverted()@world[hand]
        records.append((height,sample))
    n=len(records)
    mean=sum(h for h,_ in records)/n
    # Vertical samples only. Transfer to seat/bed and horizontal root motion belong to the room.
    data=array.array('h')
    for k,(h,s) in enumerate(records):
        ref=mean if slot not in ('up','down') else records[0][0]+(records[-1][0]-records[0][0])*k/(n-1)
        data.append(normalized((h-ref)/length))
        for name in NAMES:
            q=s[name].normalized()
            data.extend(normalized(f) for f in (q.x,q.y,q.z,q.w))
    if sys.byteorder!='little':data.byteswap()
    print('BAKED',slot,n,round(length,4),len(data)*2, 'angles',[(key,[round(math.degrees(v)) for v in records[n//2][1][key].to_euler('ZYX')]) for key in ['Hips','Spine','Head','LeftArm','LeftForeArm','LeftThigh','LeftCalf']])
    return dict(samples=n,frames=base64.b64encode(data.tobytes()).decode('ascii'))

if __name__=='__main__':
    src,dest=map(Path,sys.argv[sys.argv.index('--')+1:])
    files={p.stem.lower():p for p in src.glob('*.fbx')}
    bank=dict(schema=1,fps=30,joints=NAMES,clips={})
    for slot,names in SLOTS.items():
        for name in names:
            if name.lower() in files:
                bank['clips'][slot]=convert(files[name.lower()],slot)
                break
    if not bank['clips']: raise ValueError('No supported FBX clips')
    dest.parent.mkdir(parents=True,exist_ok=True)
    tmp=dest.with_suffix('.tmp')
    tmp.write_text(json.dumps(bank,separators=(',',':')),encoding='utf-8')
    tmp.replace(dest)
