// 왼쪽 성도 (PC판 은하 좌표 성도). 지구에 서서 하늘을 본다
//   투영: 스테레오 (넓은 화각에서도 모양이 덜 늘어난다). 모든 그리기는 같은 셰이더 식(STEREO_GLSL)과 JS 식(project)을 쓴다
//   배경: 은하수 파노라마 (은위 ±40도까지, 경계는 서서히 검게)
//   별: data\stars.bin (9등급 미만 45,269개, 밝은 별부터 정렬)  별자리선: data\clines.bin (PC판 g_ConLine 764개)
//   상태 = { l, b: 화면 가운데 (은경, 은위 도), fov: 가로 화각 (도) }
import * as THREE from 'three';
import { D2R, dirLB, shortAngle, ease } from './coords.js';
import { createLabels } from './labels.js';

// 화각에 따른 한계 등급: 60도 이상 6등급, 5도 이하 9등급 (로그 보간). 작은 창은 별이 빽빽해 보이므로 줄인다
export function limitMag(fovDeg, widthPx) {
  const t = (Math.log(60) - Math.log(fovDeg)) / (Math.log(60) - Math.log(5));
  const base = 6 + 3 * THREE.MathUtils.clamp(t, -0.4, 1);
  const small = 0.9 * Math.log2(Math.min(1, widthPx / 700));     // 700px보다 좁으면 낮춘다
  return THREE.MathUtils.clamp(base + small, 3.5, 9);
}

// 방향 d (은하 좌표 단위 벡터) -> 화면. uF = 화면 가운데 방향, uR = 오른쪽, uU = 위쪽, uRmax = 화면 반폭의 투영 반지름
const STEREO_GLSL = `
  uniform vec3 uR, uU, uF; uniform float uRmax, uAspect;
  vec4 stereo(vec3 d) {
    float c = dot(d, uF);
    float k = 2.0 / (1.0 + max(c, -0.999));
    vec2 p = vec2(dot(d, uR), dot(d, uU)) * k;
    return vec4(p.x / uRmax, p.y * uAspect / uRmax, c < -0.5 ? 2.0 : 0.0, 1.0);   // 뒤쪽 반구는 z 밖으로 (잘림)
  }`;

async function loadBin(url, magic) {
  const buf = await (await fetch(url)).arrayBuffer();
  if (String.fromCharCode(...new Uint8Array(buf, 0, 4)) !== magic) throw new Error(url + ' 형식이 아님');
  return { n: new DataView(buf).getUint32(8, true), buf };
}

export function createSkyMap(wrap, canvas, labelBox, labelList) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);     // 셰이더가 직접 화면 좌표를 낸다
  const U = {   // 모든 재질이 같이 쓰는 투영 값
    uR: { value: new THREE.Vector3() }, uU: { value: new THREE.Vector3() }, uF: { value: new THREE.Vector3() },
    uRmax: { value: 1 }, uAspect: { value: 1 },
  };
  const add = (obj, order) => { obj.frustumCulled = false; obj.renderOrder = order; scene.add(obj); return obj; };

  // ---------------------------------------------------------------- 은하수 (화면 전체 사각형, 화소마다 거꾸로 투영)
  //   assets\sky_pano.jpg = ESO eso0932a를 PC판 보정 표(G_MilkyWayPhotoWarp.h)로 편 은하 좌표 정방형 그림
  //   (STARFLOWER\TestScripts\univ_tour_prep_assets.py make_sky_pano): 가운데 l = 0, 왼쪽으로 l 증가, 위아래 ±45도, 끝은 검게
  //   모자이크 바깥쪽 회색 바탕은 검은 수준을 빼서 누른다
  const panoTex = new THREE.TextureLoader().load('assets/sky_pano.jpg?v=2');   // 그림을 다시 만들면 v를 올린다 (브라우저 캐시)
  panoTex.generateMipmaps = false;          // 경도 ±180도 이음매에서 밉맵 줄이 생기지 않게
  panoTex.minFilter = THREE.LinearFilter;
  add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { ...U, map: { value: panoTex }, uDim: { value: 0.65 } },
    vertexShader: `varying vec2 vNdc; void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float uDim; uniform vec3 uR, uU, uF; uniform float uRmax, uAspect; varying vec2 vNdc;
      void main(){
        vec2 p = vec2(vNdc.x * uRmax, vNdc.y * uRmax / uAspect);
        float r2 = dot(p, p);
        vec3 d = normalize(4.0 * p.x * uR + 4.0 * p.y * uU + (4.0 - r2) * uF);
        float l = atan(d.y, d.x), b = degrees(asin(d.z));
        vec2 uv = vec2(0.5 - l / 6.2831853, 0.5 + b / 90.0);
        vec3 c = abs(b) < 45.0 ? texture2D(map, uv).rgb : vec3(0.0);
        c = max(c - 0.07, 0.0) / 0.93;
        gl_FragColor = vec4(c * uDim, 1.0);
      }`,
  })), 0);

  // ---------------------------------------------------------------- 별자리선
  const lineMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { ...U, uColor: { value: new THREE.Color(0x5f86c8) }, uAlpha: { value: 0.55 } },
    vertexShader: STEREO_GLSL + `void main(){ gl_Position = stereo(normalize(position)); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; void main(){ gl_FragColor = vec4(uColor, uAlpha); }`,
  });
  const lineGeo = new THREE.BufferGeometry();
  const lines = add(new THREE.LineSegments(lineGeo, lineMat), 1);
  lines.visible = false;
  loadBin('data/clines.bin', 'SFCL').then(({ n, buf }) => {
    lineGeo.setAttribute('position', new THREE.BufferAttribute(new Int16Array(buf, 16, n * 6), 3, true));
    lines.visible = true;
  });

  // ---------------------------------------------------------------- 별
  const starMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...U, uLimit: { value: 6 }, uPx: { value: renderer.getPixelRatio() } },
    vertexShader: STEREO_GLSL + `attribute float aMag; uniform float uLimit, uPx; varying float vAlpha;
      void main(){
        float m = aMag / 20.0 - 2.0;
        float d = max(uLimit - m, 0.0);                 // 한계 등급보다 얼마나 밝은가
        gl_PointSize = min(1.6 + d * 1.15, 11.0) * uPx;
        vAlpha = clamp(0.3 + d * 0.3, 0.0, 1.0);
        gl_Position = stereo(normalize(position));
      }`,
    fragmentShader: `varying float vAlpha;
      void main(){
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = vAlpha * (1.0 - smoothstep(0.45, 1.0, r));
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.92) * a, a);
      }`,
  });
  const starGeo = new THREE.BufferGeometry();
  const starPts = add(new THREE.Points(starGeo, starMat), 2);
  starPts.visible = false;
  let mags = null;
  const ready = loadBin('data/stars.bin', 'SFST').then(({ n, buf }) => {
    // 별마다 8 B: int16 x, y, z, uint8 등급, uint8 예비 -> 같은 버퍼를 두 속성으로 본다
    const inter = new THREE.InterleavedBuffer(new Int16Array(buf, 16, n * 4), 4);
    starGeo.setAttribute('position', new THREE.InterleavedBufferAttribute(inter, 3, 0, true));
    const magInter = new THREE.InterleavedBuffer(new Uint8Array(buf, 16, n * 8), 8);
    starGeo.setAttribute('aMag', new THREE.InterleavedBufferAttribute(magInter, 1, 6, false));
    const u8 = new Uint8Array(buf, 16);
    mags = new Float32Array(n);
    for (let i = 0; i < n; i++) mags[i] = u8[i * 8 + 6] / 20 - 2;
    starPts.visible = true;
    return n;
  });
  // 밝은 별부터 정렬되어 있으므로 한계 등급까지의 개수 = 이분 탐색
  const countBrighter = lim => { let lo = 0, hi = mags.length; while (lo < hi) { const m = (lo + hi) >> 1; if (mags[m] <= lim) lo = m + 1; else hi = m; } return lo; };

  // ---------------------------------------------------------------- deep-sky 사진 (data\deepsky.json images, PC판 g_ImageDrawInfo)
  //   그림 판을 하늘에 붙인다: 방향 = C + tan(가로각) right + tan(세로각) top (그림 가운데에서 잰 각)
  //   PC판 페이드 GoTo처럼: 지난 사진은 엷게 감추고, 도착한 뒤 새 사진이 서서히 나타난다
  let images = {};
  const photoLoader = new THREE.TextureLoader();
  const photos = new Map();          // 번호 -> { mesh, alpha, target, t0 }
  let photoNow = null;
  function photoMesh(k) {
    const im = images[k];
    const tex = photoLoader.load(im.file);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { ...U, map: { value: tex }, uAlpha: { value: 0 }, uBg: { value: new THREE.Vector3(...(im.bg || [0, 0, 0])) },
        uC: { value: new THREE.Vector3(...im.C) }, uTop: { value: new THREE.Vector3(...im.top) },
        uRight: { value: new THREE.Vector3(...im.right) },
        uW: { value: im.widthDeg * D2R }, uH: { value: im.heightDeg * D2R } },
      vertexShader: STEREO_GLSL + `uniform vec3 uC, uTop, uRight; uniform float uW, uH; varying vec2 vUv;
        void main(){
          vUv = uv;
          gl_Position = stereo(normalize(uC + tan(position.x * uW) * uRight + tan(position.y * uH) * uTop));
        }`,
      // 사진의 하늘 바탕(uBg)을 빼고 더하기로 그린다: 바탕은 사라지고 성운·은하 빛만 성도에 얹힌다
      fragmentShader: `uniform sampler2D map; uniform float uAlpha; uniform vec3 uBg; varying vec2 vUv;
        void main(){
          float e = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x)
                  * smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.96, vUv.y);     // 가장자리를 부드럽게
          vec3 c = max(texture2D(map, vUv).rgb - uBg * 1.05, 0.0) / (1.0 - uBg);
          gl_FragColor = vec4(c * uAlpha * e, 1.0);
        }`,
    });
    return add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 24, 24), mat), 3);
  }
  function showPhoto(k, startAt) {
    if (photoNow === k) return;
    if (photoNow != null) { const p = photos.get(photoNow); p.target = 0; p.t0 = performance.now(); p.from = p.alpha; }
    photoNow = k;
    if (k == null) return;
    if (!photos.has(k)) photos.set(k, { mesh: photoMesh(k), alpha: 0 });
    Object.assign(photos.get(k), { target: 1, t0: startAt, from: photos.get(k).alpha });
  }
  function updatePhotos(now) {
    for (const p of photos.values()) {
      const dur = p.target > p.from ? 1200 : 500;
      const u = THREE.MathUtils.clamp((now - p.t0) / dur, 0, 1);
      p.alpha = p.from + (p.target - p.from) * u;
      p.mesh.material.uniforms.uAlpha.value = p.alpha;
      p.mesh.visible = p.alpha > 0.005;
    }
    if (creditEl) {
      const p = photoNow != null ? photos.get(photoNow) : null;
      const on = p && p.alpha > 0.3 && images[photoNow].credit;
      creditEl.textContent = on ? '사진: ' + images[photoNow].credit : '';
      creditEl.style.opacity = on ? 1 : 0;
    }
  }
  // 사진이 성도에 들어오는 화면 (가로 화각): 사진 세로가 화면 세로에 들어가게, 조금 여유
  function photoView(k) {
    const im = images[k], c = new THREE.Vector3(...im.C);
    const fov = Math.max(im.widthDeg, im.heightDeg * U.uAspect.value) * 1.15;
    return { l: Math.atan2(c.y, c.x) / D2R, b: Math.asin(c.z) / D2R, fov };
  }
  const creditEl = wrap.querySelector('.skyCredit');

  const placeLabels = createLabels(labelBox, labelList);

  // ---------------------------------------------------------------- 별자리 이름 (data\cnames.json = CNAME.BIN 위치 + hCName)
  //   글자 가운데가 위치. 주요 33개는 늘, 나머지는 화각이 좁을 때만 작게 (PC판 별하늘 성도처럼). 겹치면 주요 이름이 이긴다
  let cnames = [];
  fetch('data/cnames.json').then(r => r.json()).then(list => {
    list.sort((a, b) => b.major - a.major);
    cnames = list.map(c => {
      const el = document.createElement('div');
      el.className = 'cname' + (c.major ? '' : ' minor');
      el.textContent = c.ko;
      labelBox.prepend(el);                   // 천체 이름보다 아래에
      return { el, pos: new THREE.Vector3(...c.v), major: c.major };
    });
  });
  function placeCNames() {
    const w = wrap.clientWidth, h = wrap.clientHeight, placed = [];
    const showMinor = state.fov < 100 && w >= 300;
    const showAll = state.fov < 160;
    for (const c of cnames) {
      let ok = showAll && (c.major || showMinor);
      let x = 0, y = 0;
      if (ok) {
        const p = project(c.pos);
        x = (p.x + 1) / 2 * w; y = (1 - p.y) / 2 * h;
        ok = p.ok && x > 20 && x < w - 20 && y > 10 && y < h - 10
          && !placed.some(q => Math.abs(q.y - y) < 14 && Math.abs(q.x - x) < 70);
      }
      c.el.style.display = ok ? '' : 'none';
      if (!ok) continue;
      placed.push({ x, y });
      c.el.style.left = x + 'px';
      c.el.style.top = y + 'px';
    }
  }

  // ---------------------------------------------------------------- 투영 값과 날기
  const R = U.uR.value, Uv = U.uU.value, F = U.uF.value;
  function project(pos) {   // STEREO_GLSL과 같은 식
    const d = pos.clone().normalize(), c = d.dot(F), k = 2 / (1 + Math.max(c, -0.999));
    return { x: d.dot(R) * k / U.uRmax.value, y: d.dot(Uv) * k * U.uAspect.value / U.uRmax.value, ok: c > -0.5 };
  }
  let state = { l: 0, b: 0, fov: 120 }, fly = null, shown = { limit: 0, count: 0 };
  function apply(s) {
    F.copy(dirLB(s.l, THREE.MathUtils.clamp(s.b, -89.5, 89.5)));
    R.crossVectors(F, new THREE.Vector3(0, 0, 1)).normalize();     // 은하 북극이 위. 오른쪽으로 l 감소 (하늘을 안에서 본 모습)
    Uv.crossVectors(R, F);
    const fov = Math.min(s.fov, 200);
    U.uRmax.value = 2 * Math.tan(fov * D2R / 4);
    if (mags) {
      const lim = limitMag(Math.min(fov, 100), wrap.clientWidth);
      starMat.uniforms.uLimit.value = lim;
      shown = { limit: lim, count: countBrighter(lim) };
      starGeo.setDrawRange(0, shown.count);
    }
  }
  function set(s) { state = { ...s }; fly = null; }
  // s1 = { l, b, fov } 또는 { photo: 사진 번호 } (사진에 맞춰 가고, 도착하면 사진이 나타난다)
  function flyTo(s1, dur) {
    const now = performance.now();
    const k = s1.photo != null && images[s1.photo] ? s1.photo : null;
    if (k != null) s1 = photoView(k);
    showPhoto(k, now + dur);
    fly = { t0: now, dur, s0: { ...state }, s1: { ...s1, l: shortAngle(state.l, s1.l) } };
  }
  function resize() {
    renderer.setSize(wrap.clientWidth, wrap.clientHeight, false);
    U.uAspect.value = wrap.clientWidth / Math.max(1, wrap.clientHeight);
  }
  function render(now) {
    if (fly) {
      const u = Math.min(1, (now - fly.t0) / fly.dur), e = ease(u), { s0, s1 } = fly;
      state = { l: s0.l + (s1.l - s0.l) * e, b: s0.b + (s1.b - s0.b) * e,
                fov: Math.exp(Math.log(s0.fov) + (Math.log(s1.fov) - Math.log(s0.fov)) * e) };
      if (u >= 1) fly = null;
    }
    apply(state);
    updatePhotos(now);
    renderer.render(scene, camera);
    placeCNames();
    placeLabels(project, wrap);
  }
  return { set, flyTo, resize, render, ready, setImages: im => { images = im; },
           info: () => ({ ...state, ...shown, photo: photoNow }) };
}
