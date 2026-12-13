"""Pixel evidence only. No model execution, network access, or access to project files."""
import base64
import json
import sys
import cv2 as cv
import numpy as np


def rectify(img, quad, w, h):
    q = np.asarray(quad, np.float32)
    if (q.shape != (4, 2) or not np.isfinite(q).all() or
            not cv.isContourConvex(q) or cv.contourArea(q) < .12*img.shape[0]*img.shape[1] or
            (q < 0).any() or (q >= img.shape[1::-1]).any()):
        return None
    scale = min(900/max(w, h), img.shape[1]/w)
    x, y = max(2, round(w*scale)), max(2, round(h*scale))
    if min(x, y) < 60:
        return None
    mat = cv.getPerspectiveTransform(q, np.float32([[0, 0], [x-1, 0], [x-1, y-1], [0, y-1]]))
    return cv.warpPerspective(img, mat, (x, y)), mat.tolist()


def fit_corner(xs, ys, length):
    # A quarter arc tangent to both straight sides has only one free variable.
    def error(r):
        return np.hypot(xs-r, ys-r)-r
    valid = (xs > 1.2) & (ys > 1.2) & (xs < length) & (ys < length)
    xs, ys = xs[valid], ys[valid]
    if len(xs) < 12:
        return None
    train = np.arange(len(xs)) % 4 != 0
    r = min(np.arange(3, length, .25), key=lambda t: np.median(abs(error(t)[train])))
    ang = np.arctan2(r-ys, r-xs)
    test = np.percentile(abs(error(r)[~train]), 85)
    if test > max(1.8, r*.065) or np.ptp(ang) < .68 or r >= length-.5:
        return None
    return dict(radius_px=float(r), holdout_px=round(float(test), 2), test_samples=int(sum(~train)))


def examine(req):
    img = cv.imdecode(np.frombuffer(base64.b64decode(req['png']), np.uint8), cv.IMREAD_COLOR)
    w, h = req['known'].get('width'), req['known'].get('height')
    r, values, evidence = req['routing'], {}, {}
    if not w or not h:
        return dict(values=values, evidence=evidence)
    def setval(key, val, method, **extra):
        if 0 < val < 100000:
            values[key] = round(float(val), 1)
            evidence[key] = dict(method=method, **extra)
    facade = req.get('facade') or {}
    if facade.get('axes') == ['width','height'] and r['family'] == 'casework' and not r['arched']:
        result = rectify(img, facade.get('corners'), w, h)
        if result:
            img, evidence['homography'] = result
    gray = cv.cvtColor(img, cv.COLOR_BGR2GRAY)
    bg = np.median(img[0], axis=0)
    mask = np.max(np.abs(img.astype(float)-bg), axis=2) > 35
    if 'homography' in evidence:
        mask[:] = True
    lower = np.flatnonzero(mask.sum(axis=1) > img.shape[1]*.08)
    if not len(lower):
        return dict(values={}, evidence=evidence)
    t,b = int(lower.min()), int(lower.max())
    left,right = np.argmax(mask,axis=1), mask.shape[1]-1-np.argmax(mask[:,::-1], axis=1)
    spans = np.where(mask.any(axis=1),right-left+1,0)
    if b-t < 60:
        return dict(values={}, evidence=evidence)
    size = float(spans.max())
    if r['family']=='pedestal':
        # For a square viewed near horizontally the projected width is the sum
        # of two foreshortened edges. Use the visible front corner, not the full diagonal.
        split = t+int((b-t)*.24)
        edge = np.flatnonzero(spans[t:split]>.7*size)+t
        base = np.flatnonzero(spans>np.median(spans[t+(b-t)//3:t+2*(b-t)//3])*1.35)
        base = base[base>t+(b-t)*.7]
        if len(edge) and len(base):
            lo,hi = edge.min(),edge.max()
            l,rt = left[edge].min(), right[edge].max()
            scale = w/size
            if not r['round_top']:
                top = np.argmax(mask[lo:hi+1,l:rt+1], axis=0)
                center = int(np.argmax(cv.blur(top.astype(float).reshape(1,-1),(7,1)).ravel()[6:-6])+6)
                if 0.12*size < center < .88*size and top[center]>4:
                    scale = w/np.hypot(center, size-center)
                else:
                    scale = None
            if scale:
                for k, px in [('foot_diameter',spans[base].max()),('post_diameter',np.median(spans[t+(b-t)//3:t+2*(b-t)//3]))]:
                    setval(k,px*scale,'silhouette_width',span_px=float(px),mm_per_px=float(scale))
            evidence['axis'] = [int(round((l+rt)/2)),int((lo+hi)//2),int((base.min()+base.max())//2)]
    if r['family'] in ('casework','arch_frame') and r['arched']:
        counter = req['intent'].get('countertop_height_mm',0)
        if counter:
            loc = np.flatnonzero(spans[t:b+1]>=size*.986)
            if not len(loc):
                return dict(values=values,evidence=evidence)
            end = t+int(loc.min())
        else:
            end = b
        if end-t > 40:
            band = np.arange(t,end)
            fw = np.percentile(spans[band],85)
            x0,x1 = np.median(left[band][spans[band]>=fw-2]),np.median(right[band][spans[band]>=fw-2])
            sx,sy = w/size,(h-counter)/(end-t)
            if counter and fw > .5*size:
                setval('frame_width',fw*sx,'facade_span',span_px=float(fw))
            corners = []
            for xs in (left[band]-x0,x1-right[band]):
                fit = fit_corner(xs,band-t,min(fw*.49,(end-t)*.85))
                if fit:
                    corners.append(fit)
            if len(corners)==2 and abs(corners[0]['radius_px']-corners[1]['radius_px'])<fw*.03:
                # Estimate using horizontal radius. Separate axis scales can indicate conflicting proportions.
                setval('outer_radius',np.mean([a['radius_px'] for a in corners])*sx,
                       'tangent_arc',corners=corners,axis_ratio=round(float(sy/sx),3))
            if counter and r['counts']['shelves']:
                cut = gray[t:end,int(x0+fw*.14):int(x1-fw*.14)].astype(float)
                gradient = np.median(cut[2:]-cut[:-2],axis=1)
                peaks = []
                for y in np.argsort(gradient):
                    if not .17*len(band)<y<.81*len(band) or gradient[y]>-9:
                        continue
                    stop = min(len(gradient), y+max(5,int(len(band)*.085)))
                    idx = y+2+np.argmax(gradient[y+2:stop])
                    if gradient[idx]>9 and all(abs(y-a)>.11*len(band) for a,_ in peaks):
                        peaks.append((int(y+1),int(idx+1)))
                    if len(peaks)==r['counts']['shelves']:
                        break
                if len(peaks)==r['counts']['shelves']:
                    for i,(y,z) in enumerate(sorted(peaks,reverse=True)):
                        setval('shelf_%d_height'%(i+1),h-y*sy,'upper_zone',bounds_px=[t,end],row=t+y,uncertainty_px=2)
                    setval('shelf_thickness',np.median([v-u for u,v in peaks])*sy,'paired_edges',pairs=peaks)
    return dict(values=values,evidence=evidence)


if __name__ == '__main__':
    cv.setNumThreads(1)
    print(json.dumps(examine(json.load(sys.stdin)),allow_nan=False))
