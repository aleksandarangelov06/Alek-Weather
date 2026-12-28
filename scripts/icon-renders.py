"""The weather icons' 3D parts, beside the clouds: soft toy shapes with one light from the upper
left and no gloss, to match them. Needs numpy and Pillow. From the repo root:
    python scripts/icon-renders.py [name ...]
Then run scripts/widget-icons.mjs, so the widgets match."""
import os, sys
os.environ.setdefault('OMP_NUM_THREADS','1'); os.environ.setdefault('OPENBLAS_NUM_THREADS','1')
import numpy as np
from PIL import Image
f=np.float32
def L(p): return np.sqrt((p*p).sum(1))
def ell(p,c,r):
    r=np.array(r,f); q=p-np.array(c,f); a=L(q/r); b=L(q/(r*r)); return a*(a-1)/np.maximum(b,1e-6)
def sph(p,c,r): return L(p-np.array(c,f))-r
def cap(p,a,b,r,r2=None):
    a=np.array(a,f); b=np.array(b,f); ba=b-a; pa=p-a
    h=np.clip(pa@ba/(ba@ba),0,1); return L(pa-h[:,None]*ba)-(r if r2 is None else r+(r2-r)*h)
def sm(a,b,k): h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*.25
def sub(a,b,k): return -sm(-a,b,k)
def many(ds,k):
    d=ds[0]
    for e in ds[1:]: d=sm(d,e,k)
    return d
def ring(p,n,off=0):  # folds the plane into one wedge
    a=np.arctan2(p[:,1],p[:,0])-off; w=2*np.pi/n; a=(a+w/2)%w-w/2; r=np.hypot(p[:,0],p[:,1])
    return np.stack([r*np.cos(a),r*np.sin(a),p[:,2]],1).astype(f)
Y=((232,140,24),(255,196,48),(255,226,112)); O=((222,92,30),(255,142,46),(255,180,86))
W=((170,166,214),(232,231,246),(255,255,255)); B=((62,122,222),(112,184,250),(190,228,255))
R=((176,30,62),(242,72,92),(255,142,146)); M=((214,134,44),(255,204,104),(255,238,178)); G=((140,134,176),(172,168,204),(206,204,228))
I=((78,146,222),(158,212,250),(236,250,255))
T=((168,128,84),(222,190,146),(250,230,196))
H=((160,18,40),(230,44,60),(255,118,122))
# each shape: list of (distance, colours). front=True lights from the viewer, so a turning part stays right.
def stub_rays(p): q=ring(p,8,np.pi/8); return [(cap(q,(.77,0,-.05),(.86,0,-.05),.118,.098),O)]
def stub_core(p): return [(ell(p,(0,0,0),(.59,.59,.52)),Y)]
def flake(p):
    q=ring(p,6,np.pi/2); q[:,1]=np.abs(q[:,1]); s=.09
    return [(many([sph(p,(0,0,0),.17),cap(q,(0,0,0),(.84,0,0),s),cap(q,(.44,0,0),(.66,.23,0),s*.9)],.09),B)]
def flake_small(p):
    q=ring(p,6,np.pi/2); return [(many([sph(p,(0,0,0),.26),cap(q,(0,0,0),(.76,0,0),.15),sph(q,(.76,0,0),.2)],.12),((128,158,226),(222,234,255),(255,255,255)))]
def bar(p): return [(cap(p,(-.8,0,0),(.8,0,0),.16),W)]
def therm(p):
    c,s=-np.cos(np.pi/4),np.sin(np.pi/4); q=np.stack([c*p[:,0]+s*p[:,1],-s*p[:,0]+c*p[:,1],p[:,2]],1).astype(f)
    # q.x runs up and to the left, the way the app's thermometer leans
    body=sm(cap(q,(-.55,0,0),(.78,0,0),.21),sph(q,(-.58,0,0),.38),.14)
    red=sm(sph(q,(-.58,0,.2),.27),cap(q,(-.5,0,.2),(.4,0,.17),.095),.16)
    t=np.minimum.reduce([cap(q,(x,.17,.12),(x,.12,.17),.03) for x in (.1,.34,.58)])
    return [(body,W),(red,R),(t,G)]
def drop(p):  # a fat bead with a soft point
    d=np.minimum.reduce([sph(p,(0,-.2+.7*t,0),.72-.4*t) for t in np.linspace(0,1,28)])
    return [(d,((40,92,214),(84,150,250),(160,206,255)))]
def ice_drop(p): return [(drop(p)[0][0],I)]  # the drop, frozen
def shard(p):  # a chip of it: a thick three-cornered piece
    e=[p[:,0]*np.cos(a,dtype=f)+p[:,1]*np.sin(a,dtype=f)-r for a,r in ((.35,.24),(2.3,.28),(4.45,.32))]
    d=np.maximum.reduce([*e,np.abs(p[:,2])-.2+p[:,0]*.18])
    return [(sm(d,d+.05,.12)*.8-.2,I)]
def moon(p):
    d=sub(ell(p,(0,0,0),(.86,.86,.5)),cap(p,(-.42,.40,-1.),(-.42,.40,1.),.70),.2)
    for x,y,z,r in ((.36,-.46,.47,.17),(-.16,-.68,.36,.12),(.68,-.02,.41,.11)): d=sub(d,sph(p,(x,y,z),r),.1)
    return [(d*.6,M)]
def moon_behind(p):  # the moon leaning like the other one, to look out from behind a cloud
    d=sub(ell(p,(0,0,0),(.86,.86,.5)),cap(p,(0.51,0.18,-1.),(0.51,0.18,1.),.66),.2)
    for x,y,z,r in ((-0.56,0.1,0.42,0.15),(-0.42,0.47,0.38,0.11),(-0.51,-0.46,0.4,0.1)): d=sub(d,sph(p,(x,y,z),r),.1)
    return [(d*.6,M)]
def pellet(p):  # sleet: a lumpy bead of ice
    return [(many([sph(p,(0,0,0),.6),sph(p,(-.3,.3,.2),.32),sph(p,(.34,-.1,.25),.34),sph(p,(-.12,-.36,.2),.3)],.16),I)]
def hailstone(p):  # hail: a round white stone, a little uneven
    return [(many([sph(p,(0,0,0),.74),sph(p,(-.34,.34,.3),.4),sph(p,(.38,-.22,.3),.42)],.2),((150,168,208),(228,236,250),(255,255,255)))]
def haze_bar(p): return [(bar(p)[0][0],T)]
def gust(p,way=1):  # a breath of wind: a long line that curls over at its end
    q=p*np.array((1,way,1),f); t=np.linspace(-np.pi/2,np.pi*.95,13); r=.27
    pts=[(-.84,-.2,0),(.42,-.2,0)]+[(.42+r*np.cos(a),-.2+r+r*np.sin(a),0) for a in t[1:]]
    return [(np.minimum.reduce([cap(q,a,b,.1) for a,b in zip(pts,pts[1:])]),((132,156,206),(218,232,252),(255,255,255)))]
def gust_low(p): return gust(p,-1)
def santa_hat(p):
    # a fat cone that flops over to the right, a fluffy band and a bobble
    cone=many([cap(p,(-.08,-.42,0),(.0,.22,0),.5,.33),cap(p,(.0,.22,0),(.3,.48,.02),.33,.21),cap(p,(.3,.48,.02),(.62,.2,.06),.21,.12)],.14)
    # cut flat under the band, which rings the head and dips toward the viewer
    y=p[...,1]+.56+.16*p[...,2]
    cone=np.maximum(cone,-y)
    band=np.sqrt((np.sqrt((p[...,0]+.07)**2+p[...,2]**2)-.44)**2+y**2)-.2
    return [(cone,H),(band,W),(sph(p,(.7,.0,.12),.2),W)]
S={'santa-hat':(santa_hat,0,320),'sun-rays':(stub_rays,1,400),'sun-core':(stub_core,0,400),'snowflake':(flake,0,320),'flake':(flake_small,0,320),'fog-bar':(bar,0,320),'therm':(therm,0,320),'moon':(moon,0,320),'drop':(drop,0,160),'ice-drop':(ice_drop,0,160),'shard':(shard,0,64),
   'moon-behind':(moon_behind,0,320),'pellet':(pellet,0,128),'hailstone':(hailstone,0,128),'haze-bar':(haze_bar,0,320),'gust':(gust,0,320),'gust-low':(gust_low,0,320)}
def render(name,ss=2):
    fn,front,size=S[name]; n=size*ss; g=((np.arange(n)+.5)/n*2-1).astype(f); X,Yy=np.meshgrid(g,-g)
    P=np.stack([X.ravel(),Yy.ravel(),np.full(n*n,.75,f)],1); dist=lambda q:np.minimum.reduce([d for d,_ in fn(q)])
    act=np.arange(n*n); hit=np.zeros(n*n,bool)
    for _ in range(90):
        d=dist(P[act]); h=d<.0025; hit[act[h]]=True; act=act[~h]; d=d[~h]
        P[act,2]-=np.maximum(d*.85,.002); act=act[P[act,2]>-.8]
        if not len(act): break
    p=P[hit]; e=.004; N=np.zeros_like(p)
    for k in ((1,-1,-1),(-1,-1,1),(-1,1,-1),(1,1,1)): k=np.array(k,f); N+=k*dist(p+k*e)[:,None]
    N/=np.maximum(L(N),1e-6)[:,None]
    ao=np.zeros(len(p),f)
    for i,s in enumerate((.04,.1,.18,.28)): ao+=np.maximum(s-dist(p+N*s),0)/s*(.42,.3,.2,.12)[i]
    ao=np.clip(1-ao,0,1)
    l=np.array((0,0,1) if front else (-.42,.72,.62),f); l/=np.sqrt((l*l).sum())
    t=np.clip((N@l+.45)/1.45,0,1)**(1.5 if front else 1.1)*(.35+.65*ao)
    ds=fn(p); m=np.argmin(np.stack([d for d,_ in ds]),0); C=np.array([c for _,c in ds],f)[m]
    u=np.clip(t/.62,0,1)[:,None]; v=np.clip((t-.62)/.38,0,1)[:,None]; u=u*u*(3-2*u)
    c=C[:,0]*(1-u)+C[:,1]*u; c=c*(1-v)+C[:,2]*v
    rim=((1-np.clip(N[:,2],0,1))**3*np.clip(N[:,1]*.5+.5,0,1)*.22)[:,None]; c=c*(1-rim)+C[:,2]*rim
    out=np.zeros((n*n,4),f); out[hit,:3]=c; out[hit,3]=255; out=out.reshape(size,ss,size,ss,4).mean((1,3))
    a=out[...,3:]/255; out[...,:3]/=np.maximum(a,1e-4); return Image.fromarray(np.clip(out,0,255).astype('uint8'))
def heavy(name):
    """The white cloud again in slate, for heavy rain."""
    a=np.asarray(Image.open(f'src/assets/clouds/{name}.webp').convert('RGBA')).astype(f)
    l=np.clip((a[...,:3].mean(2,keepdims=True)-165)/90,0,1)
    a[...,:3]=np.array([104,118,152])*(1-l)+np.array([188,200,222])*l
    return Image.fromarray(a.clip(0,255).astype('uint8'))
if __name__=='__main__':
    for name in sys.argv[1:] or [*S,'cloud-heavy','puff-heavy']:
        im=heavy(name[:-6]) if name.endswith('-heavy') else render(name)
        im.save(f'src/assets/icons/{name}.webp',quality=92 if name.endswith('-heavy') else 90)
        print('wrote',name)
