"""Robust perspective fit for a stadium rim, centered drawer and two pairs of thin posts.
The fit is used only if disjoint edge samples corroborate the improvement.
Coordinates and initial regions come from the current model and its original photo.
"""
import cv2 as cv
import numpy as np

def fit_stadium(img, dims, candidates):
 h,w=img.shape
 W,Dp,H=dims
 parts={k:{**p,'size':p['box'][3]} for k,p in candidates.items()}
 legids=['fl','fr','rl','rr']
 def path(key):
  return np.array(parts[key]['outline'], dtype=float)
 def bounds(key):
  return np.array(parts[key]['photo'],dtype=float)
 if any(len(path(key))<3 for key in parts):return None
 if not W>Dp>0 or min(img.shape)<150:return None
 if any(np.min(bounds(k)[:2])<3 or bounds(k)[2]>w-4 or bounds(k)[3]>h-4 for k in parts):return None
 if any(bounds(k)[2]-bounds(k)[0]<4 for k in legids):return None
 def rx(v):
  k=np.argmax(v); n=len(v)
  if k<=0 or k>=n-1:return k
  return k+np.clip((v[k-1]-v[k+1])/(2*(v[k-1]-2*v[k]+v[k+1])-1e-9),-.5,.5)
 def linefit(a):
  a=np.float32(a);vx,vy,x,y=cv.fitLine(a,cv.DIST_HUBER,0,0.001,0.001).ravel()
  return np.array([vx/vy,x-vx*y/vy],float)
 level=(bounds('top')[1]+bounds('top')[3])/2
 base_level=np.mean([bounds(k)[3] for k in legids])-level
 def find(sigma=.75):
  gray=cv.GaussianBlur(img.astype(np.float32),(0,0),sigma)
  gx=cv.Scharr(gray,cv.CV_32F,1,0)/32
  gy=cv.Scharr(gray,cv.CV_32F,0,1)/32
  valley=cv.morphologyEx(gray,cv.MORPH_BLACKHAT,np.ones((1,9),np.uint8))
  def xpeak(row,x,band,arr,sign):
   i=int(round(x));val=sign*arr[row,i-band:i+band+1]
   if arr is gx:
    maxima=np.where((val[1:-1]>=val[:-2])&(val[1:-1]>=val[2:])&(val[1:-1]>max(10,.34*val.max())))[0]+1
    if len(maxima):
     q=maxima[0 if sign<0 else -1]
     return i-band+q-1+rx(val[q-1:q+2])
   return i-band+rx(val)
  legs={};seams={};sides={};edge={}
  for k in legids:
   l,t,r,b=bounds(k);bb=round((r-l)*.47)
   v=[]
   for y in range(round(t+.09*(b-t)),round(b-.1*(b-t))):
    xl=xpeak(y,l,bb,gx,-1);xr=xpeak(y,r,bb,gx,1)
    if .6*(r-l)<xr-xl<1.5*(r-l):v.append([(xl+xr)/2,y,xr-xl])
   legs[k]=np.array(v)
  for j in [0,1]:
   l,t,r,b=bounds('drawer_front')
   seams[j]=np.array([[xpeak(y,[l,r][j],round(.18*(b-t)),valley,1),y] for y in range(round(t+.17*(b-t)),round(b-.23*(b-t)))])
   p=path('apron');l,t,r,b=bounds('apron')
   g=p[np.abs(p[:,0]-[l,r][j])<.01*(r-l),1]
   sides[j]=np.array([[xpeak(y,[l,r][j],round(.17*np.ptp(g)),gx,2*j-1),y] for y in range(round(g.min()+.2*np.ptp(g)),round(g.max()-.2*np.ptp(g)))])
  for name,k,pol in [('rear','top',-1),('bottom','apron',1)]:
   mask=np.zeros_like(img)
   cv.fillPoly(mask,[np.rint(path(k)).astype(np.int32)],255)
   if name=='bottom':
    cv.fillPoly(mask,[np.int32(path('drawer_front'))],255)
   l,t,r,b=bounds(k); z=[]
   for x in range(round(l)+3,round(r)-2):
    yy=np.where(mask[:,x]>0)[0]
    if not yy.size:continue
    seed=yy.min() if pol<0 else yy.max()
    rad=round(.018*(r-l));g=pol*gy[seed-rad:seed+rad+1,x]; yi=rx(g)
    if max(g)>5 and 0<yi<2*rad:z.append([x,seed-rad+yi])
   edge[name]=np.array(z)
  return legs,seams,sides,edge

 def solve(fun, init,iterations=50):
  p=np.array(init,float);lam=.01
  for it in range(iterations):
   residual=fun(p)
   jac=np.stack([(fun(p+e)-fun(p-e))/2e-5 for e in np.eye(len(p))*1e-5],axis=1)
   A=jac.T@jac
   step=np.linalg.solve(A+lam*np.diag(np.maximum(np.diag(A),1e-7)),-jac.T@residual)
   new=p+step
   if (fun(new)**2).sum()<(residual**2).sum():
    p=new;lam=max(lam/3,1e-10)
    if np.linalg.norm(step)<1e-6:break
   else:lam*=7.
  return p
 def fitproj(legs,seams,sides,edge,split=0,drawer_offset=0):
  def cut(arr):return arr if not split else np.array_split(arr,2)[split-1]
  def mid(v):
   a=cut(v);return np.median(a[:,:2],axis=0)
  # Derive one vanishing direction model du/dv = alpha + beta*u from vertical edges.
  mids=np.array([mid(v) for v in legs.values()])
  slopes=np.array([linefit(cut(v)[:,:2])[0] for v in legs.values()])
  ab=np.polyfit(mids[:,0],slopes,1)
  def ux(a):return a[:,0]-(a[:,1]-level)*np.polyval(ab,a[:,0])
  def avg(a):return np.median(ux(cut(a)))
  ext=np.array([avg(v) for v in sides.values()]);seam=np.array([avg(v) for v in seams.values()])
  cols=np.array([avg(v) for v in legs.values()]).reshape((2,2))
  def unpack(p):
   u,s,ang,ko=p
   return u,s,np.cos(ang),np.sin(ang),ko/1000
  def pos(p,pair,Y=None):
   u,s,c,sn,k=unpack(p);q=pair-u
   a=q/(s*c+q*k*sn);b=(s*sn-q*k*c)/(s*c+q*k*sn)
   if Y is None:Y=-a.sum()/b.sum()
   return a+b*Y,Y
  def residual(p):
   u,s,c,sn,k=unpack(p)
   q=ext-u;eps=np.array([-1,1])
   side=q-(s*c+q*k*sn)*(W-Dp)*.5*eps-eps*Dp/2*np.sqrt(s*s+(q*k)**2)
   f,yf=pos(p,cols[0]);r,yr=pos(p,cols[1]);d,_=pos(p,seam,Dp/2)
   return np.r_[side, (d.mean()-drawer_offset)*s, (np.ptp(f)-np.ptp(r))*s]
  s0=np.ptp(ext)/W
  a0=np.arcsin(np.clip((ext.mean()-seam.mean())/(s0*Dp/2),-.8,.8))
  p=solve(residual,[ext.mean(),s0,a0,.1])
  f,yf=pos(p,cols[0]);r,yr=pos(p,cols[1]);drawer,_=pos(p,seam,Dp/2)
  return p,ab,cols,seam,ext,np.ptp(f),np.ptp(drawer),yf,yr
 def norms(p):
  u,s,a,k=p
  return u,s,np.cos(a),np.sin(a),k/1000.
 def project_x(p,X,Y):
  u,s,c,sn,k=norms(p)
  return u+s*(c*X-sn*Y)/(1-k*(sn*X+c*Y))
 def inverse_x(p,x,Y):
  u,s,c,sn,k=norms(p)
  q=x-u
  return (q+(s*sn-q*k*c)*Y)/(s*c+q*k*sn)
 def project_body(p,x,back=False):
  u,s,c,sn,k=norms(p);q=x-u
  # Intersect the inverse viewing ray with a straight or semicircular part of the stadium in the horizontal plane.
  R=Dp/2;B=(W-Dp)/2
  sign=-1 if back else 1
  X=inverse_x(p,x,sign*R)
  a=q/s;b=-a*k
  ctr=np.sign(X)*B
  g=a-ctr*c;h0=ctr*sn
  disc=np.maximum(0,(1+b*b)*R**2-(g+b*h0)**2)
  d=(h0-b*g+sign*np.sqrt(disc))/(1+b*b)
  d=np.where(abs(X)>B,d,X*sn+sign*c*R)
  return d/(1-k*d)
 def vertical(p,ab,edge,split=0):
  # Robust fit the visible upper rear and lower near silhouette together. No feet in this fit.
  mat=[];val=[]
  for i,v in enumerate(edge.values()):
   x,y=(v[(split-1)::2] if split else v).T
   x=x-(y-level)*np.polyval(ab,x)
   d=project_body(p,x,back=(i==0))
   mat.append(np.stack([np.ones_like(x),x-p[0],d,i*(1+p[3]/1000*d)],axis=1));val.append(y)
  A=np.vstack(mat);y=np.concatenate(val);wt=np.ones_like(y)
  for _ in range(12):
   par=np.linalg.lstsq(A*wt[:,None],y*wt,rcond=None)[0]
   wt=1/np.sqrt(1+((A@par-y)/1.25)**2)
  return par,np.median(abs(A@par-y))

 def floor_points(p,ab,v,X,Y,z):
  u,s,c,sn,k=norms(p)
  d=X*sn+Y*c;x=project_x(p,X,Y)
  y=v[0]+v[1]*(x-u)+(v[2]*d+z)/(1-k*d)
  b=np.polyval(ab,x)
  return np.stack([x+(y-level)*b,y],axis=-1)
 def foot_data(p,ab,v,span,th=0,step=6):
  # local regions come entirely from the Gemini bounding boxes; clip away the posts
  l,t,r,b=bounds('base_frame')
  half=(l+r)/2
  obs=[]; dirs=[]; cuts=[]; thresholds=[]
  for j,key in enumerate(legids[:2]):
   xl,yt,xr,yb=bounds(key);wid=xr-xl
   x0=round([l-wid,half][j]); x1=round(xl-.17*wid); y0=round(yb-.85*wid); y1=round(b+.8*wid)
   im=img[y0:y1,x0:x1]
   gray=cv.resize(im,None,fx=step,fy=step,interpolation=cv.INTER_LINEAR)
   # threshold from metal and floor in the end window
   cut,_=cv.threshold(gray,0,255,cv.THRESH_BINARY_INV+cv.THRESH_OTSU)
   thresh=cut+th
   cts,_=cv.findContours(np.uint8(gray<thresh),cv.RETR_EXTERNAL,cv.CHAIN_APPROX_NONE)
   ct=max(cts,key=cv.contourArea).reshape(-1,2)
   xy=(ct+.5)/step+np.array([x0-.5,y0-.5])
   # only consider outward normals for which floor contact is visible
   vec=floor_points(p,ab,v,span*(j-.5),Dp/2,base_level)-floor_points(p,ab,v,span*(j-.5),0,base_level)
   ang=np.arctan2(vec[1],vec[0]);angles=np.linspace(ang-np.pi/2+.055,np.pi,57)
   normals=np.stack([np.cos(angles),np.sin(angles)],axis=1)
   a=xy@normals.T
   obs.append(a.max(axis=0));dirs.append(normals);cuts.append(xy);thresholds.append(thresh)
  return np.array(obs),np.array(dirs),cuts,thresholds
 def predict(p,ab,v,span,radius,yc,z,ds,returnpoints=False):
  angles=np.linspace(0,np.pi*2,241)
  xy=floor_points(p,ab,v,span*np.array([[-.5],[.5]])+radius*np.cos(angles),yc+radius*np.sin(angles),z)
  if returnpoints:return xy
  return (xy@ds.transpose(0,2,1)).max(axis=1)
 def measure(p,ab,v,span,th=0,subset=None):
  obs,ds,cuts,thresholds=foot_data(p,ab,v,span,th)
  def residual(params):
   z,yc,radius=params
   err=predict(p,ab,v,span,radius,yc,z,ds)-obs
   if subset is not None:err=err[:,subset]
   return np.ravel(err)
  init=[base_level,Dp/3,parts[legids[0]]['size']/2]
  par=solve(residual,init)
  z,yc,r=par
  return (span+2*r,par,np.mean(abs(residual(par))),thresholds)

 A=np.array([abs(parts['fr']['box'][0]-parts['fl']['box'][0]), parts['base_frame']['box'][3],parts['drawer_front']['box'][3]])
 def run(sigma=.75,th=0,split=0,drawer_offset=0,obs=None):
  if obs is None:obs=find(sigma)
  p,ab,cols,seam,ext,span,dw,yf,yr=fitproj(*obs,split=split,drawer_offset=drawer_offset)
  v,contour_med=vertical(p,ab,obs[-1],split)
  sub=slice(split-1,None,2) if split else None
  bw,par,fitmed,thresholds=measure(p,ab,v,span,th,sub)
  return dict(values=[span,bw,dw],p=p,ab=ab,cols=cols,seam=seam,ext=ext,yf=yf,yr=yr,v=v,foot=par,profile_median_px=contour_med,foot_thresholds=thresholds)
 def holdout():
  obs=find()
  res=[[],[],[]]
  for split in [1,2]:
   a=run(split=split,obs=obs);z,cy,r=a['foot'];p=a['p'];v=a['v'];ab=a['ab']
   footobs,ds,_,_=foot_data(p,ab,v,a['values'][0])
   def held(values):
    span,bw,dw=values
    pred=predict(p,ab,v,span,(bw-span)/2,cy,z,ds)
    dev=np.abs((pred-footobs)[:,(2-split)::2]).ravel()
    cols=[];seams=[]
    for i,vv in enumerate([*obs[0].values(),*obs[1].values()]):
     x,y=np.array_split(vv,2)[2-split][:,:2].T
     proj=project_x(p,(i%2-.5)*(span if i<4 else dw),[a['yf'],a['yr'],Dp/2][i//2])
     fitted=proj+(y-level)*np.polyval(ab,proj)
     (cols if i<4 else seams).extend(abs(fitted-x))
    return [np.array(cols),dev,np.array(seams)]
   for j,(u,vv) in enumerate(zip(held(A),held(a['values']))):
    res[j].append(np.c_[u,vv])
  return [dict(n=len(np.vstack(r)),mae_px=np.vstack(r).mean(axis=0),p95_px=np.quantile(np.vstack(r),.95,axis=0)) for r in res]

 with np.errstate(all='raise'):
  res=run()
  err=holdout()
  out={}
  for idx,(name,mm) in enumerate(zip(['post_span','base_width','drawer_width'],res['values'])):
   old,new=err[idx]['mae_px']
   if not (0 < mm < W and 0.6 < mm/A[idx] < 1.45 and new < old and new < 2 and err[idx]['n'] >= 12): continue
   out[name]=dict(value=round(float(mm)),original=float(A[idx]),n=err[idx]['n'],before_px=round(float(old),3),after_px=round(float(new),3))
  return out
