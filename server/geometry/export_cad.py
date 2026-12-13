"""Generate design solids + 2D DXF. Only validated analytic primitives are accepted."""
from pathlib import Path
import json
import sys
from math import sqrt
from OCP.BRep import BRep_Builder
from OCP.BRepBuilderAPI import (BRepBuilderAPI_MakeWire, BRepBuilderAPI_MakeEdge,
    BRepBuilderAPI_MakeFace, BRepBuilderAPI_GTransform)
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepPrimAPI import (BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder,
    BRepPrimAPI_MakePrism, BRepPrimAPI_MakeSphere, BRepPrimAPI_MakeCone)
from OCP.GC import GC_MakeArcOfCircle
from OCP.TopoDS import TopoDS_Compound
from OCP.TopAbs import TopAbs_SOLID
from OCP.TopExp import TopExp_Explorer
from OCP.gp import gp_Pnt, gp_Dir, gp_Ax2, gp_Vec, gp_GTrsf
from OCP.STEPControl import STEPControl_Reader, STEPControl_Writer, STEPControl_AsIs
from OCP.IFSelect import IFSelect_RetDone
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib


def arch_profile(w, h, arch):
    r, i, s, c = arch
    def rounded(x, z, radius):
        k = radius*(1-1/sqrt(2))
        return [(x, 0), (x, z-radius), (x+k, z-k), (x+radius, z),
                (w-x-radius, z), (w-x-k, z-k), (w-x, z-radius), (w-x, 0)]
    return rounded(0, h, r)+rounded(s, h-c, i)[::-1]


def solid(node):
    x, y, z = node['pos']
    w, d, h = node['size']
    kind = node['part']['kind']
    if kind == 'box':
        return BRepPrimAPI_MakeBox(gp_Pnt(x, y, z), w, d, h).Shape()
    if kind == 'taper':
        axis = gp_Ax2(gp_Pnt(x+w/2,y+d/2,z),gp_Dir(0,0,1))
        return BRepPrimAPI_MakeCone(axis,w/2,node['narrow']/2,h).Shape()
    if kind == 'cylinder':
        return BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x+w/2, y+d/2, z), gp_Dir(0, 0, 1)), w/2, h).Shape()
    if kind == 'front_disc':
        return BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x+w/2, y, z+h/2), gp_Dir(0, 1, 0)), w/2, d).Shape()
    if kind == 'ellipsoid':
        sphere = BRepPrimAPI_MakeSphere(1.0).Shape()
        matrix = gp_GTrsf()
        for i, (size, pos) in enumerate(zip([w,d,h], [x,y,z]), 1):
            matrix.SetValue(i, i, size/2)
            matrix.SetValue(i, 4, pos+size/2)
        return BRepBuilderAPI_GTransform(sphere, matrix, True).Shape()
    if kind == 'arch':
        pts = [gp_Pnt(x+u, y, z+v) for u,v in arch_profile(w, h, node['arch'])]
        wire = BRepBuilderAPI_MakeWire()
        for j in (0,1,3,4,6,7,8,9,11,12,14,15):
            if j%8 in (1,4):
                arc = GC_MakeArcOfCircle(pts[j],pts[j+1],pts[j+2]).Value()
                edge = BRepBuilderAPI_MakeEdge(arc)
            else:
                other = pts[(j+1)%16]
                if pts[j].Distance(other)<1e-7:
                    continue
                edge = BRepBuilderAPI_MakeEdge(pts[j],other)
            wire.Add(edge.Edge())
        return BRepPrimAPI_MakePrism(BRepBuilderAPI_MakeFace(wire.Wire()).Face(),gp_Vec(0,d,0)).Shape()
    raise ValueError('Unsupported geometry')


def dxf(geo, path):
    output=[]
    def add(*items):
        output.extend(str(a) for a in items)
    add(0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1009',0,'ENDSEC',0,'SECTION',2,'ENTITIES')
    for item in geo['instances']:
        x,y,z=item['pos']
        w,d,h=item['size']
        kind=item['part']['kind']
        for view,u,v,b,a in [('FRONT',x,z,w,h),('PLAN',x,y+geo['H']+300,w,d),('RIGHT',geo['W']+300+y,z,d,h)]:
            layer=view+'_'+item['part']['id'].upper()[:20]
            if (kind=='front_disc' and view=='FRONT') or (kind in ('cylinder','taper') and view=='PLAN'):
                add(0,'CIRCLE',8,layer,10,u+b/2,20,v+a/2,40,b/2)
                continue
            if kind=='arch' and view=='FRONT':
                pts=arch_profile(b,a,item['arch'])
                for j in (0,3,6,7,8,11,14,15):
                    left,right=pts[j],pts[(j+1)%16]
                    if left!=right:
                        add(0,'LINE',8,layer,10,u+left[0],20,v+left[1],11,u+right[0],21,v+right[1])
                r,i,s,c=item['arch']
                for rad,dx,dz in [(r,0,0),(i,s,c)]:
                    for xc,angle in [(dx+rad,90),(b-dx-rad,0)]:
                        add(0,'ARC',8,layer,10,u+xc,20,v+a-rad-dz,40,rad,50,angle,51,angle+90)
                continue
            if kind=='taper':
                dx=(b-item['narrow'])/2
                pts=[(u,v),(u+b,v),(u+b-dx,v+a),(u+dx,v+a)]
            elif kind=='ellipsoid':
                from math import sin,cos,pi
                pts=[(u+b*(1+cos(j*pi/48))/2,v+a*(1+sin(j*pi/48))/2) for j in range(96)]
            else:
                pts=[(u,v),(u+b,v),(u+b,v+a),(u,v+a)]
            for left,right in zip(pts,pts[1:]+pts[:1]):
                add(0,'LINE',8,layer,10,left[0],20,left[1],11,right[0],21,right[1])
    add(0,'ENDSEC',0,'EOF')
    path.write_text('\n'.join(output)+'\n',encoding='ascii')


def export(geo, base):
    builder, compound = BRep_Builder(), TopoDS_Compound()
    builder.MakeCompound(compound)
    for node in geo['instances']:
        part=solid(node)
        if not BRepCheck_Analyzer(part).IsValid():
            raise ValueError('Invalid CAD body '+node['part']['id'])
        builder.Add(compound,part)
    writer=STEPControl_Writer()
    writer.Transfer(compound,STEPControl_AsIs)
    if writer.Write(str(base)+'.step')!=IFSelect_RetDone:
        raise ValueError('STEP write failed')
    reader=STEPControl_Reader()
    if reader.ReadFile(str(base)+'.step')!=IFSelect_RetDone:
        raise ValueError('STEP readback failed')
    reader.TransferRoots()
    shape=reader.OneShape()
    bodies=TopExp_Explorer(shape,TopAbs_SOLID)
    count=0
    while bodies.More():
        count+=1
        bodies.Next()
    bounds=Bnd_Box()
    BRepBndLib.AddOptimal_s(shape,bounds,False,False)
    coords=(*bounds.CornerMin().Coord(),*bounds.CornerMax().Coord())
    expected=[0,0,0,geo['W'],geo['D'],geo['H']]
    if count!=len(geo['instances']) or max(abs(a-b) for a,b in zip(coords,expected))>.08:
        raise ValueError('STEP readback differs from projection')
    dxf(geo,Path(str(base)+'.dxf'))
    print(json.dumps(dict(solids=count, bounds=coords)))


if __name__=='__main__':
    export(json.load(sys.stdin),Path(sys.argv[1]))
