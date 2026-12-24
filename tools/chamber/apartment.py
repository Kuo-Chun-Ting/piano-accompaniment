# Walnut joinery in a limewashed apartment. All dimensions match navigation.ts.
room=node('Interior',(0,0,0))
plaster=finish('Limewash',(.29,.255,.195),.94)
oak=finish('Walnut',(.138,.072,.039),.49)
frame=finish('Stiles',(.067,.031,.019),.59)
mould=finish('Moulding',(.199,.118,.066),.46)
reveal=finish('Reveal',(.059,.038,.03),.88)
sill=finish('Window paint',(.348,.29,.202),.46)
crown=node('Crown',(0,0,0),room)
rear=-3.45
for s in [-1,1]:
    block(room,plaster,(s*4.4,2,.38),(.12,4.2,7.9),0)
    for i in range(7):
        z=-2.85+i*1.06
        block(room,frame,(s*4.322,.44,z),(.06,.88,1.064),0)
        block(room,oak,(s*4.28,.48,z),(.044,.65,.93),.008)
        for side in [-1,1]:
            for h,w in [(1.99,.452),(.48,.45)]:
                block(room,sill if h>1 else mould,(s*(4.327 if h>1 else 4.253),h,z+side*w),(.022,1.83 if h>1 else .604,.015),.003)
            for h in (1.08,2.90):block(room,sill,(s*4.327,h,z),(.022,.02,.915),.003)
    for h,r in [(.09,.125),(.82,.105),(.89,.139),(.919,.163),(3.31,.118),(3.39,.18)]:
        block(crown,oak if h<1 else sill,(s*4.31,h,.38),(r,.038,7.77),.007)
for x,z,w in [(0,4.2,8.8),(-1.795,rear,5.21),(3.81,rear,1.22)]:
    block(room,plaster,(x,1.8,z),(w,3.76,.115),0)
    for h,t,d in [(.08,.16,.19),(.47,.69,.137),(.859,.065,.18),(.91,.037,.215)]:
        block(room,frame if t>.2 else oak,(x,h,z),(w,t,d),.005)
for h in (3.32,3.385,3.46):
    for z in [rear,4.2]:block(crown,sill,(0,h,z),(8.78,.059,.19+(h-3.32)*1.19),.009)
block(room,plaster,(0,3.56,.38),(8.8,.14,7.9),0)
block(room,plaster,(2,3.37,rear),(2.41,.64,.115),0)
block(room,frame,(2,.155,rear),(2.41,.32,.11),0)
for x in [-.456,.598]:
    for h in [1.05,2.954]:block(room,sill,((-.456+.598)/2,h,rear+.058),(1.061,.022,.039),.005)
    block(room,sill,(x,2,rear+.058),(.026,1.924,.039),.006)
# Quarter-sawn floorboards, staggered joints and a bound rug with fringe.
floor=node('Floor',(0,0,0),room)
woods=[finish('Parquet'+str(i),(.12+.019*i,.061+.009*i,.029+.006*i),.47) for i in range(4)]
for i in range(52):
    z=-3.43+.15*i
    x=-5.82+rng.random()*1.39
    while x<4.38:
        block(floor,rng.choice(woods),(x+.78,-.016,z),(1.557,.03,.149),0)
        x+=1.56
join_materials(floor)
rug=grid(room,finish('Madder',(.84,.81,.78),.96),'Carpet',44,52,lambda u,v:((u-.5)*3,.002,(.5-v)*3.75))
fringe=node('Fringe',(0,0,0),room)
for sign in [-1,1]:
    for i in range(196):
        x=(i-97)*.015
        block(fringe,wool_throw,(x,.001,sign*(1.882+.01*rng.random())),(.008,.002,.033+rng.random()*.022),0)
join_materials(fringe)
# Panelled bookcases, inset volumes, rounded spines and blind tooling.
shelves=node('shelf',(0,0,0),room)
volumes=node('Spines',(0,0,0),shelves)
hues=[(.097,.026,.018),(.034,.067,.055),(.049,.042,.039),(.201,.086,.032),(.18,.124,.067),(.069,.031,.028),(.039,.049,.071)]
hides=[finish('Binding'+str(i),c,.73) for i,c in enumerate(hues)]
gilt=finish('BlindTooling',(.278,.167,.078),.54,.24)
for x0,z,s in [(-4.21,-3.152,1),(.49,3.789,-1)]:
    block(shelves,reveal,(x0+1.71,1.55,z-s*.21),(3.42,3.09,.036))
    for h,d,b in [(.11,.466,.216),(.244,.47,.035),(3.06,.473,.133),(3.14,.51,.029),(3.188,.549,.059)]:
        block(shelves,oak,(x0+1.71,h,z),(3.58,b,d),.006)
        block(shelves,mould,(x0+1.71,h+b*.35,z+s*d/2),(3.59,.012,.016),.003)
    for i in range(4):
        x=x0+1.14*i
        block(shelves,frame,(x,1.55,z),(.082,3.12,.44),.005)
        block(shelves,oak,(x,1.55,z+s*.231),(.09,3.13,.05),.006)
        for u in [-.024,0,.024]:block(shelves,mould,(x+u,1.65,z+s*.256),(.009,2.69,.009),.003)
        if i==3:continue
        for j in range(7):
            h=.25+j*.39
            block(shelves,frame,(x+.57,h,z),(1.09,.043,.425),.003)
            block(shelves,mould,(x+.57,h+.009,z+s*.215),(1.069,.009,.017),.003)
            edge=x+.047
            while edge<x+1.013:
                w=rng.uniform(.036,.085);height=rng.uniform(.21,.336)
                if edge+w>x+1.09:break
                cx=edge+w/2;cy=h+.023+height/2;cz=z+s*rng.uniform(.116,.185)
                colour=rng.choice(hides)
                block(volumes,colour,(cx,cy,cz-s*.12),(w-.002,height,.235),0)
                # A curved leather back with ridges and an inset label.
                pts=[]
                for y in [-height/2,height/2]:
                    for k in range(7):
                        a=(k/6-.5)*pi
                        pts.append((cx+(w/2-.001)*sin(a),cy+y,cz+s*(.011*cos(a)-.003)))
                mesh(volumes,colour,pts,[(k,k+1,k+8,k+7) for k in range(6)],0,True)
                for level in [.09,.75,.89]:
                    block(volumes,gilt,(cx,cy+height*(level-.5),cz+s*.008),(w*.79,.0028,.002),0)
                if rng.random()<.35:
                    block(volumes,reveal,(cx,cy+height*.085,cz+s*.008),(w*.72,.05,.002),0)
                    for q in range(3):block(volumes,gilt,(cx,cy+height*.085+q*.008,cz+s*.01),(w*rng.uniform(.26,.58),.002,.001),0)
                edge+=w+.002
join_materials(shelves);join_materials(volumes)
# Brass espagnolette, deep window returns, linen folds and sewn hems.
for s in [-1,1]:
    for inset,w in [(0,.124),(.067,.047),(.099,.017)]:
        block(room,sill,(2+s*(1.17+inset),1.68,rear+.048+inset/3),(w,2.95,.19),.005)
    block(room,sill,(2,1.68+s*1.392,rear+.04),(2.57,.101,.34),.009)
    block(room,oak,(2,1.68+s*1.39,rear+.1),(2.41,.034,.279),.005)
    lathe_line(room,trim,(2+1.4*s,3.18,-3.39),(2+1.4*s,3.18,-3),.013)
    for j in range(3):
        x=2+s*(1.48+j*.025)
        lathe_line(room,brass,(x,3.18,-3),(x+s*.025,3.18,-3),[.03,.044,.026][j],24)
lathe_line(room,trim,(.509,3.18,-3),(3.5,3.18,-3),.016,24)
sash=node('Sash',(.862,1.68,rear+.048),room)
for x in [0,.566,1.133,1.7,2.266]:
    block(sash,oak,(x,0,0),(.052 if x!=.566 and x!=1.7 else .023,2.72,.06),.004)
    block(sash,mould,(x,0,.028),(.01,2.69,.012),.003)
for y in [-1.342,-.55,.442,1.342]:
    block(sash,oak,(1.133,y,0),(2.285,.044,.062),.004)
block(sash,trim,(1.133,-.177,.043),(.037,.201,.022),.006)
lathe_line(sash,brass,(1.133,-.133,.057),(1.133,-.133,.126),.019,24)
lathe_line(sash,brass,(1.133,-.133,.126),(1.133,-.246,.126),.011,24)
join_materials(sash)
grid(sash,finish('Glass',(.5,.56,.62),.16),'Pane',1,1,lambda u,v:(2.265*u,(v-.5)*2.666,-.007))
for i in range(4):
    s=-1 if i%2==0 else 1
    thin=i>1
    fabric=finish('Gauze' if thin else 'Linen',(.74,.684,.553) if thin else (.195,.104,.066),.94)
    def pleat(u,v):
        t=u if s<0 else 1-u
        a=t*2*pi*(11 if thin else 7)+1.1*sin(v*3+t*5)+.36*sin(t*16+v*4)+.82*sin(t*9+v*2)*(1-v)**2
        hem=.0035*cos(v*322) if v<.04 or v>.94 else 0
        return (-s*t*(.81 if thin else .47)+.009*sin(v*7+t*2),.08+v*3.066+.012*cos(a)*(1-v)**5,
                (.032 if thin else .067)*(cos(a)+.17*cos(a*2+1.2))*(.77+.3*sin(v*4+t))+.04*(1-v)**3+hem)
    cloth=grid(room,fabric,'Drape'+str(i),112,48,pleat)
    cloth.location=(2+s*1.347,3.144 if thin else 2.982,0)
    for j in range(10):
        x=2+s*(1.347-j*.05)
        block(room,trim,(x,3.151,-3.0),(.012,.067,.022),.004)
# A ceramic olive pot and small, folded leaves. Each petiole is a pivot.
pot=node('Pot',(2.99,0,-2.39),room)
clay=finish('Celadon',(.094,.136,.112),.31)
turned(pot,clay,0,0,[(0,.14),(.026,.152),(.03,.131),(.055,.128),(.074,.123),(.31,.163),(.332,.168),(.334,.17),(.352,.171),(.356,.169),(.355,.147),(.33,.145)],64)
for y in [.071,.082,.321,.342]:band(pot,trim,0,0,y,.132 if y<.09 else .17,.002)
band(pot,reveal,0,0,.327,.147,.002)
leaf_colours=[finish('Olive'+str(j),c,.69) for j,c in enumerate([(.125,.155,.048),(.064,.098,.037),(.2,.23,.091)])]
count=0
for i in range(8):
    a=i*2.399
    last=(0,.32,0)
    for j in range(1,9):
        t=j/8
        r=(.132+i*.026)*t**1.4
        pt=(r*cos(a),.32+(.86-i*.078)*t,r*sin(a))
        lathe_line(pot,frame,last,pt,.0054-.0034*t,7)
        last=pt
        if j<3:continue
        angle=a+(-1)**j*.97
        def blade(u,v):
            along=u*.168
            across=(v-.5)*sin(pi*u)*.078
            return (along*cos(angle)-across*sin(angle),.082*u+.041*sin(pi*u)-.24*abs(across),along*sin(angle)+across*cos(angle))
        count+=1
        ob=grid(pot,leaf_colours[count%3],'leaf'+str(count),12,4,blade)
        ob.location=pt[0],-pt[2],pt[1]
# Do not merge separately animated parts.
def merge_static(group):
    for item in list(group.children):
        if item.name.startswith(('leaf','Drape','Carpet')):item.parent=None
    join_materials(group)
    for item in bpy.context.scene.objects:
        if item.parent is None and item.name.startswith(('leaf','Drape','Carpet')):item.parent=group
merge_static(pot)
merge_static(room)
join_materials(crown)
# Roof silhouettes, dormers and a nearer plane tree. Separate depths give parallax.
city=node('Skyline',(0,0,0),room)
roofs=finish('Slate',(.145,.161,.175),.78)
render=finish('Stucco',(.49,.345,.232),.82)
win=finish('LitWindow',(.60,.477,.31),.4)
pane=finish('GlassBlue',(.054,.095,.142),.4)
for i in range(-8,9):
    z=-10-rng.random()*3;h=rng.uniform(.75,2.2);x=2+i*2.21
    block(city,render,(x,h-2.6,z),(2.21,5.2,2.01),0)
    block(city,roofs,(x,h+.24,z),(2.33,.55,2.19),.018,.67)
    block(city,sill,(x,h,z),(2.32,.088,2.133),0)
    block(city,frame,(x+.67,h+.51,z),(.202,.51,.22),0)
    for j in range(5):
        a=x-.86+.43*j
        for k in range(4):
            y=h-.36-k*.714
            block(city,win if rng.random()<.27 else pane,(a,y,z+1.01),(.19,.394,.018),0)
            block(city,sill,(a,y-.216,z+1.021),(.26,.047,.049),0)
            block(city,frame,(a,y,z+1.028),(.009,.394,.009),0)
join_materials(city)
trees=node('Trees',(0,0,0),room)
foliage=[finish('Canopy'+str(i),v,.88) for i,v in enumerate([(.137,.166,.06),(.249,.245,.081),(.083,.12,.051),(.322,.298,.106)])]
for base in [(-.88,-2,-6.55),(4.72,-2,-5.65)]:
    def twig(a,length,direction,depth):
        end=tuple(a[i]+direction[i]*length for i in range(3))
        lathe_line(trees,frame,a,end,.005*1.91**depth,7)
        if depth:
            for k in [-1,1]:
                twig(end,length*.67,(direction[0]+k*rng.uniform(.22,.68),rng.uniform(.27,1),rng.uniform(-.66,.66)),depth-1)
        else:
            # Small sprays with paired, cupped blades pointing down the branch.
            for k in range(8):
                angle=rng.uniform(0,pi*2)
                vec=(cos(angle),rng.uniform(-.68,.84),sin(angle))
                r=rng.uniform(.17,.43)
                tip=tuple(end[i]+r*vec[i] for i in range(3))
                lathe_line(trees,frame,end,tip,.0022,4)
                for side in [-1,1]:
                    points=[];faces=[]
                    for j in range(4):
                        f=.4+j*.21
                        x,y,z=[end[i]+f*r*vec[i] for i in range(3)]
                        a=angle+side*(1.2-.15*j)
                        l=rng.uniform(.069,.166)
                        slope=rng.uniform(-.52,.49)
                        n=len(points)
                        for v,w in [(0,0),(.25,-.18),(.58,-.22),(1,0),(.58,.22),(.25,.18),(.46,0)]:
                            points.append((x+l*(cos(a)*v-sin(a)*w),y+l*(slope*v+.21*sin(pi*v)-.39*v*v+.05*abs(w)),z+l*(sin(a)*v+cos(a)*w)))
                        faces.extend((n+6,n+(i+1)%6,n+i) for i in range(6))
                    mesh(trees,rng.choice(foliage),points,faces,0,True)
    twig(base,1.808,(.08,1,0),5)
join_materials(trees)
