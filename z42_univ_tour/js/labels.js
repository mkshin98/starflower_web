// 화면 위 글자 (HTML). 앞 항목이 우선: 겹치면 뒤의 것을 숨긴다. 오른쪽 끝에서는 점 왼쪽에 붙인다
//   project(pos) -> { x, y: NDC (-1..1), ok: 보이는 쪽인가 }
import * as THREE from 'three';

export function createLabels(box, list) {
  for (const it of list) {
    const el = document.createElement('div');
    el.className = 'label' + (it.cls ? ' ' + it.cls : '');
    el.textContent = it.text;
    box.appendChild(el);
    it.el = el;
  }
  return function place(project, wrap) {
    const w = wrap.clientWidth, h = wrap.clientHeight, placed = [];
    for (const it of list) {
      const p = project(it.pos);
      const x = (p.x + 1) / 2 * w, y = (1 - p.y) / 2 * h;
      let ok = p.ok && x > -4 && x < w + 4 && y > -4 && y < h + 4;
      if (ok && placed.some(q => Math.abs(q.y - y) < 16 && Math.abs(q.x - x) < 90)) ok = false;
      it.el.style.display = ok ? '' : 'none';
      if (!ok) continue;
      placed.push({ x, y });
      it.el.style.left = x + 'px';
      it.el.style.top = y + 'px';
      it.el.classList.toggle('left', x > w * 0.62);
    }
  };
}

// 원근 카메라용 project
export function cameraProjector(cam) {
  const v = new THREE.Vector3();
  return pos => { v.copy(pos).project(cam); return { x: v.x, y: v.y, ok: v.z < 1 }; };
}
