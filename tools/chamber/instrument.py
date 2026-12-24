# Coordinates use Y vertical, Z towards pianist. The glTF exporter restores this convention.
import math
from mathutils import Vector
from mathutils.geometry import tessellate_polygon
from random import Random
rng=Random(747)
def surface(g,m,name,pts,faces,uv=None,smooth=True):
    obj=mesh(g,m,pts,faces,0,smooth)
    obj.name=name
    if uv:
        tex=obj.data.uv_layers.new()
        for loop in obj.data.loops:tex.data[loop.index].uv=uv[loop.vertex_index]
    return obj
def grid(g,m,name,n,k,point):
    xy=[(i/n,j/k) for j in range(k+1) for i in range(n+1)]
    faces=[(a,a+1,a+n+2,a+n+1) for j in range(k) for i in range(n) for a in [j*(n+1)+i]]
    return surface(g,m,name,[point(*p) for p in xy],faces,xy)
def lathe_line(g,m,a,b,r,n=10):
    p=Vector(a); d=Vector(b)-p
    u=d.orthogonal().normalized()*r
    w=d.normalized().cross(u)
    points=[tuple(p+d*t+u*cos(2*pi*i/n)+w*sin(2*pi*i/n)) for t in (0,1) for i in range(n)]
    faces=[(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)]
    return mesh(g,m,points,faces,0,True)

# Laminated bent rim, soundboard, folded lip and a contoured lift lid.
def profile(q,front):
    pts=[(-.762+q,front-q),(.762-q,front-q),(.762-q,.435)]
    for b,c,d in [((.761-q,-.208),(.28-q,.006),(.224-q,-.75+q)),
                  ((.159-q,-1.52+q),(-.762+q,-1.44+q),(-.762+q,-.96+q))]:
        a=pts[-1]
        for j in range(1,57):
            t=j/56;u=1-t
            pts.append(tuple(a[i]*u**3+3*b[i]*t*u*u+3*c[i]*u*t*t+d[i]*t**3 for i in (0,1)))
    return pts
def section(g,m,y,h,q,inside=None,front=.884,dx=0,bevel=.0015):
    a=profile(q,front);n=len(a)
    outline=[(x+dx,z) for x,z in a]
    v=[(x,y+s,z) for s in (0,h) for x,z in outline]
    f=[]
    for i in range(n):
        j=(i+1)%n; f.append((i,j,j+n,i+n))
    if inside is None:
        triangles=tessellate_polygon([[Vector((x,0,z)) for x,z in outline]])
        f.extend(tuple(k+n for k in tri) for tri in triangles)
        f.extend(tuple(reversed(tri)) for tri in triangles)
    else:
        v.extend((x+dx,y+s,z) for s in (0,h) for x,z in profile(inside,front))
        for i in range(n):
            j=(i+1)%n
            f.extend([(i+2*n,i+3*n,j+3*n,j+2*n),(i+n,j+n,j+3*n,i+3*n),(j,i,i+2*n,j+2*n)])
    return mesh(g,m,v,f,bevel)
maple=finish('Spruce',(.36,.175,.073),.51)
lining=finish('Rosewood',(.12,.034,.017),.37)
section(case,black,.608,.399,0,.059,bevel=.004)
section(case,lining,.775,.221,.054,.069)
section(case,trim,.633,.002,-.001,.009,bevel=.0006)
section(case,black,.608,.165,.045)
section(case,maple,.784,.024,.04)
section(case,bronze,.826,.031,.069,.108)
section(case,trim,.987,.002,-.0006,.01,bevel=.0004)
lid=node('Lid',(-.762,1.018,0),case)
section(lid,black,0,.038,-.012,None,.509,.762,.004)
section(lid,trim,.011,.0018,-.0125,-.008,.509,.762,.0004)
section(lid,black,-.002,.004,.005,.025,.509,.762,.0007)
block(lid,black,(1.24,-.01,.366),(.095,.019,.078),.005)
block(lid,trim,(1.24,-.02,.366),(.064,.004,.051))
block(case,black,(0,1.033,.715),(1.54,.036,.37),.006)
for z in [-.88,-.42,.04,.384]:
    for i in range(5):
        start=z+i*.019
        lathe_line(case if i%2 else lid,brass,(-.766,1.016,start) if i%2 else (-.004,-.002,start),
                   (-.766,1.016,start+.018) if i%2 else (-.004,-.002,start+.018),.007,18)
    for y in [.998,1.032]:
        part=case if y<1 else lid
        x,h=(-.764,y) if y<1 else (-.013,y-1.018)
        block(part,trim,(x,h,z+.042),(.003,.026,.093))
        for t in [.011,.073]:lathe_line(part,satin,(x-.002,h,z+t),(x-.004,h,z+t),.003)
prop=node('Prop',(.67,.964,.366),case)
turned(prop,black,0,0,[(0,.014),(.067,.017),(.13,.014),(.694,.012),(.753,.014),(.78,.009)],28)
for h in [.012,.057,.726,.749]:band(prop,brass,0,0,h,.016,.005)
block(case,trim,(.676,.949,.366),(.052,.026,.055),.005)

# Wire choir and individually placed tuning pins.
wire=finish('MusicWire',(.54,.481,.38),.34,.81)
copper=finish('BassWindings',(.51,.229,.097),.43,.71)
harp=node('StringBed',(0,0,0),case)
block(harp,bronze,(0,.854,.735),(1.38,.065,.137),.008)
block(harp,wool,(0,.879,.628),(1.33,.012,.022))
for i in range(88):
    t=i/87;x=-.609+1.221*t
    z=-1.123+1.39*t**1.3
    end=x+(.27 if i<24 else -.46*(1-t))
    if i>=24:end-=.055
    h=.911 if i<24 else .882
    count=1 if i<9 else 2 if i<28 else 3
    for j in range(count):
        u=(j-(count-1)*.5)*.00335
        lathe_line(harp,copper if i<24 else wire,(x+u,h,.69),(end+u,h,z),.00122 if i<24 else .00054,6)
        pinz=.69+.018*j
        lathe_line(harp,satin,(x+u,.88,pinz),(x+u,.919,pinz),.0029,9)
        lathe_line(harp,wire,(x+u,.918,pinz),(x+u,.924,pinz),.00215,4)
    lathe_line(harp,trim,(end,.806,z),(end,h+.005,z),.0035)
    if i>0 and i!=24:lathe_line(harp,lining,prev,(end,h-.023,z),.018)
    prev=(end,h-.023,z)
join_materials(harp)
# Reflective key cheeks and felt fallboard.
bed=node('KeyRail',(0,0,0),case)
for xyz,sz,r in [((0,.653,.969),(1.515,.093,.337),.01),((0,.701,1.017),(1.34,.024,.194),.005),
                 ((0,.84,.913),(1.39,.172,.062),.009)]:
    block(bed,black,xyz,sz,r)
block(bed,wool,(0,.755,.952),(1.31,.009,.01))
block(bed,trim,(0,.916,.944),(1.38,.002,.005))
for s in [-1,1]:
    block(bed,black,(s*.688,.724,1.007),(.101,.063,.228),.007)
    block(bed,black,(s*.732,.731,.997),(.065,.161,.255),.012)
    block(bed,black,(s*.712,.829,.913),(.105,.193,.098),.019)
    for j in range(3):block(bed,black,(s*.687,.716+j*.009,1.12),(.095,.006,.004),.002)
join_materials(bed)
bone=finish('Ivories',(.848,.792,.665),.29)
ebony=finish('Ebony',(.004,.003,.004),.34)
column=-25.5
for midi in range(21,109):
    sharp=midi%12 in (1,3,6,8,10)
    x=(column-.5 if sharp else column)*1.268/52
    if sharp:
        # A narrowed, satin top with a raked front.
        ob=block(case,ebony,(0,.019,.053),(.0136,.021,.107),.0017,.91)
    else:
        ob=block(case,bone,(0,0,.087),(.02342,.025,.174),.0014)
        column+=1
    ob.name='key'+str(midi)
    ob.location=(x,-.952,.726)
lyre=node('Lyre',(0,0,0),case)
block(lyre,black,(0,.571,.761),(.344,.073,.163),.009)
block(lyre,black,(0,.111,.781),(.298,.09,.159),.012)
block(lyre,trim,(0,.147,.781),(.296,.004,.157))
for x in [-.114,.114]:
    turned(lyre,black,x,.76,[(.15,.028),(.17,.03),(.21,.023),(.46,.019),(.52,.028),(.55,.032)],40,10,.05)
    for h in [.16,.185,.516]:band(lyre,brass,x,.76,h,.028)
    lathe_line(lyre,black,(x,.158,.74),(x*2,.619,.229),.01)
for i in [-1,0,1]:
    x=i*.066
    lathe_line(lyre,brass,(x,.15,.764),(x,.575,.764),.005)
    pedal=node('Sustain' if i==1 else 'UnaCorda',(x,.112,.829),lyre)
    block(pedal,trim,(0,0,.051),(.023,.019,.105),.006)
    block(pedal,brass,(0,0,.133),(.043,.022,.101),.009)
    for k in range(6):block(pedal,trim,(0,.011,.116+k*.009),(.027,.0007,.001),0)
    join_materials(pedal)
join_materials(lyre)

# Two articulated wings carry the books and the lamp beyond the lid.
for s in [-1,1]:
    wing=node('WingRight' if s>0 else 'WingLeft',(0,0,0),desk)
    for z in [.594,.826]:
        block(desk,trim,(s*.696,1.039,z),(.134,.019,.019),.004)
        block(wing,brass,(s*.533,1.043,z),(.429,.011,.014),.003)
    block(wing,nut,(s*.585,1.065,.722),(.332,.023,.353),.005)
    block(wing,dark,(s*.585,1.074,.884),(.33,.019,.013),.004)
    for ob in ([lamp,met] if s>0 else []):ob.parent=wing
    join_materials(wing)
left=bpy.data.objects['WingLeft']
# A thumb wheel on the front rim of the lamp, pointer and engraved ticks.
knob=node('Knob',(.015,.054,.082),lamp)
knob.rotation_euler[0]=-pi/2
turned(knob,brass,0,0,[(0,.014),(.018,.018),(.02,.025),(.044,.025),(.046,.023),(.046,0)],96,32,.035)
band(knob,dark,0,0,.046,.021,.002)
block(knob,paper,(0,.048,-.012),(.003,.002,.014))
for i in range(-5,6):
    a=i*.23
    block(lamp,brass,(.015+.032*sin(a),.054+.032*cos(a),.083),(.0014,.003,.004),0)
# Index strip, scale markings are overprinted by the browser.
grid(face,paper,'MetreScale',1,1,lambda u,v:((u-.5)*.045,.021+.176*v,.00994))
for h in [.007,.011]:block(slide,brass,(0,h,.006),(.03,.001,.013),.0004)
# Bore, ferrule and eraser.
band(p,dark,0,0,-.11,.006,.002)
band(p,trim,0,0,-.103,.0064,.002)
band(p,trim,0,0,-.099,.0064,.002)
band(p,crimson,0,0,-.118,.0057,.008)
# Octavo editions and hand sewn folio.
album=node('StandBook',(0,1.103,.813),desk);album.rotation_euler[0]=-.177
for j,s in enumerate([-1,1]):
    side=node('back' if j==0 else 'next',(0,0,0),album)
    block(side,lining,(s*.201,.264,-.005),(.402,.539,.01),.003)
    for i in range(9):
        block(side,paper,(s*.196,.264,.001+i*.00198),(.393-i*.0007,.527-i*.00028,.00186),.00047)
    join_materials(side)
    def fold(u,v):
        a=u if s==1 else 1-u
        return (s*.195+(u-.5)*.389,.264+(v-.5)*.525,.0185+.016*max(0,sin(a*pi))**.7+.007*sin(a*pi*2))
    grid(side,paper,'Paper'+str(j),64,20,fold)
tape=finish('Grosgrain',(.26,.011,.018),.81)
grid(album,tape,'ribbon',6,10,lambda u,v:(.318+u*.026,.447+.09*v+.015*(1-v)**7*(1-abs(2*u-1)),.039+.003*sin(pi*u)))
rack=node('BookRack',(-.555,1.078,.796),left)
for i in range(3):
    book=node('book'+str(i),(-i*.035,.013*i,-i*.052),rack)
    cloth=finish('Buckram'+str(i),(.09,.046,.024),.77)
    for s in [-1,1]:block(book,cloth,(.004,.153,.014*s),(.207,.305,.005),.0018)
    turned(book,cloth,-.098,0,[(0,.015),(.003,.017),(.3,.017),(.305,.015)],32)
    for y in [.017,.024,.256,.282]:band(book,trim,-.098,0,y,.0174,.002)
    for j in range(6):block(book,paper,(.005,.153,-.01+j*.004),(.199-.0006*cos(j),.299,.0039),.0006)
    join_materials(book)
    grid(book,paper,'Art'+str(i),1,1,lambda u,v:(.009+(u-.5)*.193,.002+.302*v,.01695))
    marker=grid(rack,tape,'Bookmark'+str(i),6,18,lambda u,v:((u-.5)*.023,.134*v-.009*abs(u-.5)*2,.005*sin(v*pi*2)))
    marker.location=(-i*.041,-.086,.006)
