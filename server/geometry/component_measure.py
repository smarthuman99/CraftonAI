"""Read-only, one photo per process. Match contour normals on the original (never on generated line art)."""
import sys
import json
import base64
import cv2 as cv
import numpy as np
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from desk_fit import fit_stadium

cv.setNumThreads(1)

def audit(gray, gx, gy, edge, part):
    poly = np.asarray(part.get("outline") or [], dtype=np.float64)
    if poly.ndim != 2 or poly.shape[1]!=2 or not 3<=len(poly)<=100 or not np.isfinite(poly).all():
        return {"status":"hidden"}
    h,w = gray.shape
    if (poly<0).any() or (poly>[w,h]).any():return {"status":"review"}
    span = np.ptp(poly,axis=0)
    # Fit the edge offset on alternating samples, evaluate it only on the other samples.
    radius = int(np.clip(.04*min(span),3,12))
    distances = np.arange(-radius,radius+1)
    all_errors=[]
    offsets = [[],[],[],[]]
    low=poly.min(axis=0)
    high=poly.max(axis=0)
    samples=0
    for a,b in zip(poly, np.roll(poly,-1,axis=0)):
        length = np.linalg.norm(b-a)
        if length<6:continue
        n = np.array([a[1]-b[1],b[0]-a[0]])/length
        axis = int(abs(n[1])>abs(n[0]))
        center = (a+b)/2
        xy = a+(b-a)*np.linspace(.15,.85,min(44,max(8,int(length/3))))[:,None]
        q = np.rint(xy[:,None,:]+n*distances[:,None]).astype(int)
        ok=((q[:,:,0]>=0)&(q[:,:,0]<w)&(q[:,:,1]>=0)&(q[:,:,1]<h)).all(1)
        if ok.sum()<6:continue
        x,y=q[ok,:,0],q[ok,:,1]
        mag = abs(gx[y,x]*n[0]+gy[y,x]*n[1])
        score=mag*(edge[y,x]>0)/(1+abs(distances)*.11)
        peak=score.argmax(1)
        good=score.max(1)>8
        samples+=len(peak)
        train=distances[peak[::2][good[::2]]]
        test=distances[peak[1::2][good[1::2]]]
        if len(train)<2 or len(test)<2:continue
        shift=np.median(train)
        all_errors.extend(zip(abs(test),abs(test-shift)))
        if abs(n[axis])>.985 and np.median(abs(test-shift))<=1.25 and good.mean()>.55:
            for side,extreme in enumerate([low,high]):
                if abs(center[axis]-extreme[axis])<=max(1.5,.03*span[axis]):
                    offsets[axis*2+side].append(shift*n[axis])
    r={"status":"review","n":len(all_errors),"coverage":round(min(1,2*len(all_errors)/max(1,samples)),3)}
    if all_errors:
        old,new=np.mean(all_errors,axis=0)
        r.update(before_px=round(float(old),3),after_px=round(float(new),3))
        if len(all_errors)>=10 and r['coverage']>.4 and new<=1.6:r["status"]="matched"
    if r['status']=="matched":
        for i,key in enumerate(["width","height"]):
            left,right=offsets[i*2:i*2+2]
            if not left or not right or span[i]<18:continue
            change=(np.median(right)-np.median(left))/span[i]
            if abs(change)<.085 and r['after_px']<r['before_px']:
                r[key]=round(float(1+change),5)
    return r

def main(req):
    gray=cv.imdecode(np.frombuffer(base64.b64decode(req["png"]),np.uint8),cv.IMREAD_GRAYSCALE)
    blurred=cv.GaussianBlur(gray,(5,5),.8)
    gx=cv.Scharr(blurred,cv.CV_32F,1,0)/32
    gy=cv.Scharr(blurred,cv.CV_32F,0,1)/32
    edge=cv.Canny(blurred,24,72,L2gradient=True)
    checks={}
    for part in req['parts']:
        try:checks[part['id']]=audit(gray,gx,gy,edge,part)
        except (TypeError,ValueError,IndexError):checks[part['id']]={'status':'review'}
    out=dict(method="opencv_contour",checks=checks)
    if req.get("stadium"):
        try:
            out["stadium"]=fit_stadium(gray,req['dims'],req['stadium'])
        except (cv.error,ValueError,KeyError,IndexError,ArithmeticError,np.linalg.LinAlgError,TypeError):
            out["stadium"]={}
    return out
if __name__=="__main__":
    print(json.dumps(main(json.load(sys.stdin)),allow_nan=False))
