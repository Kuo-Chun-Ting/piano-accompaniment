"""Convert g0v/twgeojson json/twCounty2010.geo.json (CC0) and Natural Earth
ne_10m_admin_1_states_provinces.geojson (public domain) into local boundaries.
Run from the project root with the two source files in .data/{tw,world}.geo.json.
"""
import json, math
from pathlib import Path

def simplify(line, tolerance=.00027):
    if len(line)<3:return line
    (a,b),(x,y)=line[0],line[-1]
    u,v=x-a,y-b
    denom=u*u+v*v or 1
    def distance(p):
        i,j=p[0]-a,p[1]-b
        t=min(1,max(0,(i*u+j*v)/denom))
        return (i-u*t)**2+(j-v*t)**2
    k=max(range(len(line)),key=lambda i:distance(line[i]))
    if distance(line[k])<=tolerance*tolerance:return [line[0],line[-1]]
    return simplify(line[:k+1])[:-1]+simplify(line[k:])

def features(file):
    return json.loads(Path('.data/'+file+'.geo.json').read_text())['features']

def add(label,en,geometry):
    parts=geometry['coordinates']
    if geometry['type']=='Polygon':parts=[parts]
    for part in parts:
        rings=[]
        for ring in part:
            points=simplify([(round(x,5),round(y,5)) for x,y,*_ in ring])
            if len(points)>3:rings.append(points)
        if not rings:continue
        xx,yy=zip(*rings[0])
        places.append(dict(label=label,en=en,bounds=[min(xx),max(xx),min(yy),max(yy)],rings=rings))

places=[]
names='Taitung|Yilan|Taipei|Yunlin|Taoyuan|Pingtung|Taichung|Tainan|Keelung|Lienchiang|Nantou|Penghu|Miaoli|Chiayi City|Hsinchu County|New Taipei|Hualien|Kaohsiung|Changhua|Chiayi County|Kinmen|Hsinchu City'.split('|')
for item,name in zip(features('tw'),names):
    add(item['properties']['name'].replace('桃園縣','桃園市'),name,item['geometry'])
extra={'Wien':'維也納','Tokyo':'東京','Paris':'巴黎','Berlin':'柏林','Seoul':'首爾','London':'倫敦','Shanghai':'上海','Beijing':'北京','Delhi':'德里','Madrid':'馬德里','Hamburg':'漢堡','Moscow':'莫斯科','Bangkok':'曼谷','Taipei City':'台北市'}
for item in features('world'):
    info=item['properties']
    name=info.get('name') or info.get('name_en')
    if not name or info['adm0_a3']=='TWN':continue
    if name in extra or 'city' in (info.get('type_en') or '').lower():
        add(extra.get(name,name),'Vienna' if name=='Wien' else name,item['geometry'])
print(len(places),'local city polygons')
Path('shared/salon/boundaries.json').write_text(json.dumps(places,ensure_ascii=False,separators=(',',':'))+'\n')
