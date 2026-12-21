"""Resume la luz horneada en N ángulos en unos pocos mapas + curvas por ángulo.

  luz(x, giro) = fija(x) + sum_k r_k(x) * Bk(giro)        (fija y B en RGB; r_k en gris)

Uso: python comprimir.py [MAPAS]      (necesita numpy, scipy y pillow)
Lee trabajo/datos y deja los .webp y luz.json en src/assets/columna.
"""
import numpy as np, json, os, sys
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt
AQUI=os.path.dirname(os.path.abspath(__file__)); D=AQUI+'/trabajo/datos/'; OUT=AQUI+'/../src/assets/columna/'
N=len([f for f in os.listdir(D) if f.startswith('ind_')]); K=int(sys.argv[1]) if len(sys.argv)>1 else 16       # K = MAPAS_LUZ en sombreador.ts
mas=np.load(D+'mascara.npy'); R=mas.shape[0]; idx=np.flatnonzero(mas.ravel()); n=len(idx)
lee=lambda f:np.load(D+f+'.npy').reshape(-1,3)[idx].astype('f4')
M=np.empty((n,N,3),'f2')
for i in range(N): M[:,i]=lee('ind_%03d'%i)+lee('rel_%03d'%i)
med=np.stack([M[...,c].astype('f4').mean(1) for c in range(3)],1); fija=lee('cielo')+med; g=fija.mean(1)
vale=g>0.035                                      # el resto son caras tapadas por otras piezas
e=np.where(vale,1/np.maximum(g,0.15),0)
ii=np.flatnonzero(vale); sub=np.random.default_rng(1).choice(ii,250000,replace=False)
X=(M[sub].astype('f4')-med[sub,None]).reshape(len(sub),-1); Xe=X*e[sub,None]
val,vec=np.linalg.eigh(Xe.T@Xe); V=vec[:,::-1][:,:K]
T=X.reshape(-1,N,3)+fija[sub,None]; er=(X@V@V.T-X).reshape(-1,N,3)
print('validos %.2f'%vale.mean(),'| error/brillo: %.4f'%(np.sqrt((er**2).mean())/T.mean()),'croma %.4f'%np.abs(er[...,0]-er[...,2]).mean(),'| sin girar %.4f'%(np.sqrt((X**2).mean())/T.mean()))
A=np.empty((n,K),'f4')
for a in range(0,n,200000): A[a:a+200000]=(M[a:a+200000].astype('f4')-med[a:a+200000,None]).reshape(-1,N*3)@V
lim=np.percentile(np.abs(A[vale]),99.8,axis=0)
# las zonas tapadas toman el valor del punto visible más cercano: así no se cuelan bordes negros
bueno=np.zeros(R*R,bool); bueno[idx]=vale; bueno=bueno.reshape(R,R)
cerca=distance_transform_edt(~bueno,return_distances=False,return_indices=True)
lejos=distance_transform_edt(~(bueno|mas))>12
def mapa(v,s=1.1):
    c=v.shape[1] if v.ndim>1 else 1; im=np.zeros((R*R,c),'f4'); im[idx]=v.reshape(n,c); im=im.reshape(R,R,c); im=im[cerca[0],cerca[1]]
    if s: im=np.stack([gaussian_filter(im[...,j],s) for j in range(c)],-1)      # la translucidez del mármol
    im[lejos]=v.reshape(n,c)[vale].mean(0); return im[::-1]
def guarda(im,nombre,lado,q):
    b=(np.clip(im,0,1)*255+0.5).astype('u1'); p=Image.fromarray(b[...,0] if b.shape[2]==1 else b)
    if lado!=b.shape[0]: p=p.resize((lado,lado),Image.BOX)
    f=f'{OUT}{nombre}_{lado}.webp'; p.save(f,quality=q,method=6); print(nombre,lado,os.path.getsize(f)//1024,'KB')
tope=float(np.percentile(fija,99.95)); m=np.sqrt(np.clip(mapa(fija)/tope,0,1))
guarda(m,'luz0',2048,82); guarda(m,'luz0',1024,88)
for k in range(K): guarda(mapa(np.clip(A[:,k]/lim[k],-1,1)*0.5+0.5),'luz%d'%(k+1),1024,82)
B=[V[:,k].reshape(N,3)*lim[k] for k in range(K)]
json.dump({'angulos':N,'tope':round(tope,5),'curvas':np.round(np.stack(B),4).tolist()},open(OUT+'luz.json','w'),separators=(',',':'))
guarda(mapa(np.load(D+'ao.npy')[...,0].ravel()[idx].astype('f4')),'hueco',1024,80)
alb=np.load(D+'albedo4k.npy').astype('f4'); mk=np.load(D+'mascara4k.npy'); alb[~mk]=alb[mk].mean(0); alb=alb[::-1]
s=np.where(alb<=0.0031308,alb*12.92,1.055*np.maximum(alb,1e-6)**(1/2.4)-0.055)
for lado,q in ((4096,80),(2048,86),(1024,88)): guarda(s,'marmol',lado,q)
