# paints the whole surface of every ball as six square faces (colour on top, seam height below)
import numpy as np,colorsys,sys
from PIL import Image
S=256;SS=2;n=S*SS;rng=np.random.default_rng(4)
g=(np.arange(n)+.5)/n*2-1;u,v=np.meshgrid(g,g);o=np.ones_like(u)
# must match the lookup in ball.js: +x -x +y -y +z -z
D=np.concatenate([np.stack(f,-1) for f in [(o,v,u),(-o,v,-u),(u,o,v),(u,-o,-v),(-u,v,o),(u,v,-o)]],1).astype(np.float32);D/=np.linalg.norm(D,axis=-1,keepdims=True)
p=(1+5**.5)/2;V=np.array([(a,b*1.,c*p) for a in [0.] for b in (1,-1) for c in (1,-1)]);V=np.concatenate([V,V[:,[1,2,0]],V[:,[2,0,1]]]);V/=np.linalg.norm(V[0])
H=[];
for i in range(12):
    for j in range(i):
        for k in range(j):
            if min(V[i]@V[j],V[j]@V[k],V[i]@V[k])>.4:H.append(V[i]+V[j]+V[k])
H=np.array(H);H/=np.linalg.norm(H,axis=1,keepdims=True);assert len(H)==20
# a slight turn so that no seam lies along a face edge
A=np.linalg.qr(rng.normal(size=(3,3)))[0];V=V@A;H=H@A
C=np.concatenate([V/2.3274,H/2.2672]);F=D@C.T.astype(np.float32);ix=np.argsort(F,-1)[...,-2:];top=np.take_along_axis(F,ix,-1);pan=ix[...,1];edge=(top[...,1]-top[...,0])/np.linalg.norm(C[ix[...,1]]-C[ix[...,0]],axis=-1);pent=pan<12
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def noise(q,seed):
    q=q+100;i=np.floor(q).astype(int);f=(q-i).astype(np.float32);f=f*f*(3-2*f);t=np.random.default_rng(seed).random(4096).astype(np.float32);r=0
    for a in (0,1):
        for b in (0,1):
            for c in (0,1):r=r+t[((i[...,0]+a)*73+(i[...,1]+b)*179+(i[...,2]+c)*283)&4095]*np.where(a,f[...,0],1-f[...,0])*np.where(b,f[...,1],1-f[...,1])*np.where(c,f[...,2],1-f[...,2])
    return r
def fbm(q,s,k=4):
    r=0;a=.5
    for i in range(k):r=r+a*noise(q*2**i,s+i);a/=2
    return r/(1-.5**k)
def rgb(*c):return np.array(c,np.float32)
def mixc(a,b,k):return a+(b-a)*k[...,None]
def ramp(t,cs):
    cs=np.array(cs,np.float32);t=np.clip(t,0,1)*(len(cs)-1);i=np.minimum(t.astype(int),len(cs)-2);return cs[i]+(cs[i+1]-cs[i])*(t-i)[...,None]
def hsv(h,s,v):
    h=(h%1)*6;f=lambda k:v-v*s*np.clip(np.minimum((k+h)%6,4-(k+h)%6),0,1);return np.stack([f(5),f(3),f(1)],-1)*255
flat=lambda c:np.broadcast_to(rgb(*c),D.shape).copy()
seam=1-sm(.006,.03,edge);groove=1-sm(.004,.022,edge)
warp=lambda k,s,a,o=2:D+a*(np.stack([fbm(D*k,s+j*10,o) for j in range(3)],-1)-.5)
# distance to the 12 five-pointed areas and the angle round them
def star(R,ri):
    d=D@V.T.astype(np.float32);i=d.argmax(-1);c=V[i];ang=np.arccos(np.clip(d.max(-1),-1,1));N=V@V.T;ref=np.array([V[np.argsort(N[k])[-2]] for k in range(12)])[i];ref=ref-(ref*c).sum(-1,keepdims=True)*c;ref/=np.linalg.norm(ref,axis=-1,keepdims=True);w=np.cross(c,ref);th=np.arctan2((D*w).sum(-1),(D*ref).sum(-1))
    t=np.abs((th+np.pi/5)%(2*np.pi/5)-np.pi/5);a=np.pi/5;x,y=ri*np.cos(a),ri*np.sin(a);X,Y=ang*np.cos(t),ang*np.sin(t);L=np.hypot(x-R,y);return ((X-R)*(-y)-(Y-0)*(R-x))/L*np.sign(1),ang,i,th
def shards(k,seed):
    r=np.random.default_rng(seed);P=r.normal(size=(k,3));P/=np.linalg.norm(P,axis=1,keepdims=True);off=r.uniform(-.55,.55,k);f=D@P.T.astype(np.float32)-off;b=((f>0)*(2**np.arange(k))).sum(-1);h=np.random.default_rng(seed+1).random(2**k).astype(np.float32);return h[b],np.abs(f).min(-1),b
grain=(noise(D*70,5)-.5)*.10
out={}
def put(name,col,h):out[name]=(np.clip(col,0,255),np.clip(h,0,1))
base=1-.75*groove+grain
put('gold',mixc(flat((226,170,58)),flat((120,78,14)),seam*.75)*(.94+.12*fbm(D*3,1))[...,None],1-.9*groove)
s,ang,i,th=star(.553,.235);inside=sm(-.006,.006,s);rim=1-sm(.008,.024,np.abs(s))
iri=ramp((np.sin(i*2.1+th*1.0+ang*5)+1)/2,[(38,70,190),(96,60,214),(60,170,226),(40,196,180),(150,90,230)]);put('prism',mixc(mixc(flat((240,242,246)),iri,inside),flat((70,96,140)),rim*.55),1-.75*rim+grain)
q=warp(1.25,20,.55,1);ax=np.abs(q);k=ax.argmax(-1);sg=np.take_along_axis(q,k[...,None],-1)[...,0]>0;r=np.arccos(np.clip(ax.max(-1)/np.linalg.norm(q,axis=-1),-1,1));c=flat((244,244,240));A2=np.array([(20,140,88),(200,30,52),(30,64,170)],np.float32);B2=np.array([(30,64,170),(20,140,88),(200,30,52)],np.float32)
c=mixc(c,A2[k],sm(.50,.53,r)*(1-sm(.66,.69,r)));c=mixc(c,B2[(k+sg)%3],sm(.20,.23,r)*(1-sm(.36,.39,r)));c=mixc(c,flat((226,190,90)),sm(.69,.695,r)*(1-sm(.71,.72,r)));put('wave',mixc(c,c*.55,seam*.5),base)
w=fbm(D*4,30);m=pent*sm(.02,.10,edge+(w-.5)*.12);warm=ramp(fbm(D*3,33)*1.6-.3,[(255,190,60),(250,110,60),(226,50,110)]);cool=ramp(fbm(D*3,36)*1.6-.3,[(120,210,130),(50,170,200),(70,80,200)]);c=mixc(flat((243,236,216)),np.where((pan%3==0)[...,None],cool,warm),m*.92);put('original',mixc(c,c*.6,seam*.45),base)
q=warp(1.4,40,1.2,2);t=np.sin((q@rgb(.6,.75,.3))*8.5+1.2*np.sin(q[...,0]*4));c=ramp((t+1)/2,[(12,8,24),(24,12,48),(92,34,170),(140,40,190),(226,40,140),(30,14,60)]);c=mixc(c,flat((205,190,240)),(1-sm(.0,.05,np.abs(t-.12)))*.8);put('night',mixc(c,c*.5,seam*.4),base)
put('metal',flat((196,200,206))*(.97+.06*noise(D*np.array([4,90,4]),50))[...,None],np.ones(edge.shape)*.98)
w=fbm(D*9,60,5);hot=1-sm(.004,.034+.02*w,edge);c=ramp(w,[(16,15,16),(44,42,43),(78,74,74)]);c=mixc(c,flat((255,96,24)),hot);c=mixc(c,flat((255,206,110)),1-sm(.0,.012,edge));put('lava',c,1-.8*hot+(w-.5)*.6)
put('pearl',mixc(hsv(.86+.16*fbm(D*1.6,70),np.full(edge.shape,.10,np.float32),np.full(edge.shape,.96,np.float32)),flat((186,164,190)),seam*.7),base)
c=flat((176,226,22))*(.9+.2*noise(D*46,80))[...,None];wide=1-sm(.018,.036,edge);put('volt',mixc(c,flat((20,26,10)),wide),1-.8*wide+grain*2.2)
h,f,b=shards(7,9);c=np.where((h<.36)[...,None],flat((26,27,30)),np.where((h<.72)[...,None],flat((196,198,203)),flat((128,131,138))));c=mixc(c,flat((236,238,242)),1-sm(.004,.014,f));put('chrome',mixc(c,c*.6,seam*.5),base)
h,f,b=shards(8,23);c=ramp(h,[(244,250,255),(236,246,253),(150,212,244),(52,142,222),(16,58,160),(228,242,252)]);c=c*(.9+.2*fbm(D*5,90))[...,None];c=mixc(c,flat((255,255,255)),(1-sm(.003,.012,f))*.8);put('arctic',mixc(c,c*.65,seam*.45),base)
s1,_,_,_=star(.60,.30);l1=1-sm(.012,.022,np.abs(s1));l2=1-sm(.006,.012,np.abs(s1-.06));glow=np.exp(-(s1/.05)**2)*.35;dots=(noise(D*34,95)>.80)*sm(.02,.08,s1);c=flat((15,18,16));c=mixc(c,flat((64,255,70)),np.clip(l1+l2+glow+dots*.4,0,1));put('neon',c,1-.5*groove-.2*l1+grain)
h,f,b=shards(6,31);tex=.5+.5*np.sin((D@rgb(.7,.2,.68))*150);c=flat((40,41,44))*(np.where(h<.45,.55+.35*tex,1.0)[...,None]);put('stealth',mixc(c,c*.4,seam*.6),base-(h<.45)*.12*tex)
def swoosh(seed,ax,fr,lo):q=warp(1.3,seed,1.0,1);t=np.sin((q@rgb(*ax))*fr);m=fbm(D*1.5,seed+7,1);return t-(lo+(m-.5)*2.4)
a=swoosh(100,(.8,.3,.5),7,.55);b=swoosh(130,(.75,.4,.5),7,.80);c=mixc(flat((243,242,242)),flat((206,18,44)),sm(0,.05,a));c=mixc(c,flat((24,20,24)),sm(0,.05,b));put('crimson',mixc(c,c*.55,seam*.5),base)
tri=lambda x:2*np.abs(2*(x-np.floor(x+.5)))-1
th2=np.arctan2(D[...,2],D[...,0]);la=np.arcsin(D[...,1]);z=la*3.0+.42*tri(th2/(2*np.pi)*7)+.3*(fbm(D*1.4,140)-.5);m=np.abs(tri(z*.55));e=.62-.25*np.abs(tri(th2/(2*np.pi)*7+.25));c=mixc(flat((244,241,234)),ramp(fbm(D*6,143),[(150,106,34),(196,150,62),(222,184,98)]),sm(e,e+.04,m));put('elite',mixc(c,c*.55,seam*.5),base)
q=warp(1.6,150,1.1);a=fbm(q*2.1,151,5);b=fbm(q*1.8+5,157,5);c=flat((8,7,26));c=mixc(c,flat((36,60,200)),sm(.42,.72,a));c=mixc(c,flat((176,36,214)),sm(.48,.74,b)*.9);c=mixc(c,flat((150,210,255)),sm(.60,.80,a)*sm(.45,.65,b));st=noise(D*60,160);c=mixc(c,flat((255,255,255)),sm(.90,.97,st));put('galaxy',c,np.ones(edge.shape)-.25*groove)
c=flat((244,244,244))
for j,(co,sd,th0) in enumerate([((20,190,232),170,.56),((238,24,140),180,.58),((255,214,30),190,.60),((16,16,18),200,.60)]):q=warp(2.4,sd,.6);w=fbm(q*1.9,sd+3,3)+.10*(noise(D*24,sd+5)-.5);c=mixc(c,flat(co),sm(th0,th0+.015,w))
c=mixc(c,flat((16,16,18)),(noise(D*22,210)>.86)*1.);put('street',mixc(c,c*.6,seam*.45),base)
q=warp(1.2,220,.8,1);t=(q@rgb(.85,.35,.4));w=np.sin(t*5.2);c=mixc(flat((242,243,247)),ramp((np.sin(t*2.6+D[...,1]*1.5)+1)/2,[(88,30,226),(60,80,240),(30,170,220),(30,206,170)]),sm(.30,.42,w));c=mixc(c,flat((200,206,230)),(1-sm(.0,.05,np.abs(w-.1)))*.8);put('aurora',mixc(c,c*.6,seam*.5),base)
s2,_,_,_=star(.62,.20);ins=sm(-.005,.005,s2);ln=1-sm(.012,.02,np.abs(s2+.03));c=mixc(flat((244,244,243)),flat((22,24,26)),ins);c=mixc(c,flat((60,214,184)),ln);put('classic',mixc(c,c*.55,seam*.5),base)
import os
for k,(c,h) in out.items():
    f=lambda a:np.asarray(Image.fromarray(a.astype(np.uint8)).resize((S*6,S),Image.BOX));Image.fromarray(np.concatenate([f(c),np.repeat(f(h*255)[...,None],3,-1)],0)).save(f'a/skin_{k}.webp',quality=88,method=6)
print(len(out),sum(os.path.getsize(f'a/skin_{k}.webp') for k in out)//1024,'KB')
