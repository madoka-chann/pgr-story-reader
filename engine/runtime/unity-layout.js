// Unity UI uses y-up, pivot-relative positions. Exported rects are [centerX, centerY, width, height].
(() => {
  'use strict';
  const design = Object.freeze([0, 0, 1920, 1080]);
  const middle = Object.freeze({x:.5, y:.5});

  // The origin is the parent's pivot, not necessarily the center of its rect.
  function canvas([cx,cy,width,height] = design, pivot = middle) {
    return {
      width, height, pivot, x:cx+width*(pivot.x-.5), y:cy+height*(pivot.y-.5),
      ux:1, uy:0, vx:0, vy:1
    };
  }

  // Keep the full two-dimensional basis for descendants. Multiplying just the scales
  // loses the parent rotation and the sign of a mirrored image (stage_map_geometry.ui_axes).
  function resolve(transform, parent = canvas()) {
    const {m_AnchorMin:lo, m_AnchorMax:hi, m_Pivot:pivot, m_SizeDelta:delta,
      m_AnchoredPosition:at, m_LocalRotation:q = {x:0,y:0,z:0,w:1}, m_LocalScale:s = {x:1,y:1}} = transform;
    const spanX = hi.x-lo.x, spanY = hi.y-lo.y;
    const width = delta.x + parent.width*spanX, height = delta.y + parent.height*spanY;
    const dx = at.x + parent.width*(lo.x + spanX*pivot.x - parent.pivot.x);
    const dy = at.y + parent.height*(lo.y + spanY*pivot.y - parent.pivot.y);
    const x = parent.x + parent.ux*dx + parent.vx*dy;
    const y = parent.y + parent.uy*dx + parent.vy*dy;
    const a = 1-2*(q.y*q.y+q.z*q.z), b = 2*(q.x*q.y+q.z*q.w);
    const c = 2*(q.x*q.y-q.z*q.w), d = 1-2*(q.x*q.x+q.z*q.z);
    const ux = (parent.ux*a+parent.vx*b)*s.x, uy = (parent.uy*a+parent.vy*b)*s.x;
    const vx = (parent.ux*c+parent.vx*d)*s.y, vy = (parent.uy*c+parent.vy*d)*s.y;
    const cx = x + ux*width*(.5-pivot.x) + vx*height*(.5-pivot.y);
    const cy = y + uy*width*(.5-pivot.x) + vy*height*(.5-pivot.y);
    return {
      width, height, pivot, x, y, ux, uy, vx, vy,
      rect:[cx, cy, Math.hypot(ux,uy)*width, Math.hypot(vx,vy)*height],
      angle:Math.atan2(uy,ux)*180/Math.PI, flipY:ux*vy-uy*vx < 0
    };
  }

  // Detailed panels use the top-left corner. Centered sprites already translate(-50%,-50%) in CSS.
  function relative(rect, frame = design, centered = false) {
    const [cx,cy,width,height] = frame;
    const [x,y,w,h] = Array.isArray(rect) ? rect : resolve(rect, canvas(frame)).rect;
    return {
      left:((x-cx-(centered ? 0 : w/2))/width+.5)*100,
      top:((cy-y-(centered ? 0 : h/2))/height+.5)*100,
      width:w/width*100, height:h/height*100
    };
  }

  // Chapter 13's extractor has already resolved the anchors and inverted the Y axis.
  function topLeft([x,y,w,h], width = design[2], height = design[3]) {
    const result = {left:x/width*100, top:y/height*100};
    if (w != null) result.width = w/width*100;
    if (h != null) result.height = h/height*100;
    return result;
  }

  // Keep map framing and scrolling policy in the chapter. The same transform must project
  // stage centers, line endpoints, decoration sizes and their hit targets.
  function projection(originX, originY, scale, referenceX = 0) {
    const left = x => originX + (x-referenceX)*scale;
    const top = y => originY - y*scale;
    const box = ([x,y,w,h]) => ({left:left(x), top:top(y), width:w*scale, height:h*scale});
    return {left, top, box};
  }

  // CSS rotates clockwise in screen coordinates. A reflected basis needs one more axis flip.
  function centeredTransform({angle,flipY}) {
    return 'translate(-50%, -50%) rotate('+(-angle || 0)+'deg)'+(flipY ? ' scaleY(-1)' : '');
  }

  function place(node, box, unit = '%', prefix = '') {
    for (const [key,value] of Object.entries(box)) node.style.setProperty(prefix+key, value+unit);
  }

  const layout = Object.freeze({design, canvas, resolve, relative, topLeft, projection, centeredTransform, place});
  if (typeof window !== 'undefined') window.PGRUnityLayout = layout;
  if (typeof module !== 'undefined' && module.exports) module.exports = layout;
})();
