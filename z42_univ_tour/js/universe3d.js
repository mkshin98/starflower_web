// 오른쪽 3D 우주 (PC판 UniverseView 3D)
//   카메라 상태 = { T: 화면 가운데(kly), az, el: 목표에서 카메라 쪽 방향(도), widthKly: 화면 가로 폭 }
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { D2R, SUN_DIST_KLY, dirLB, shortAngle, ease } from './coords.js';
import { createLabels, cameraProjector } from './labels.js';

export function createUniverse(wrap, canvas, labelBox, DATA) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 1e6);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 2;
  controls.maxDistance = 3000;
  controls.rotateSpeed = 0.6;

  const loader = new THREE.TextureLoader();
  const tex = url => {
    const t = loader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };
  // 검은 바탕 그림은 더하기 섞기 (깊이 정렬이 필요 없다)
  const addMat = map => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide });

  // 우리 은하 정면 그림: 그림 위쪽 = +x, 오른쪽 = -y (북극에서 본 모습, 태양은 아래쪽)
  const W = DATA.faceWidthKly;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W, W), addMat(tex('assets/mw_face.jpg')));
  face.rotation.z = -Math.PI / 2;
  scene.add(face);

  // 측면 그림 (경사각별): 은하 중심을 지나는 세로 판, 늘 카메라 쪽을 본다
  const sideTex = DATA.sideIncl.map(i => tex(`assets/mw_side_i${String(i).padStart(2, '0')}.jpg`));
  const sectionTex = tex('assets/mw_side_section.jpg');
  const makeSide = () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), addMat(null));
    m.matrixAutoUpdate = false;
    scene.add(m);
    return m;
  };
  const sideA = makeSide(), sideB = makeSide(), sideS = makeSide();

  // 국부 은하: 원반 평면에 텍스처. 텍스처 (a, b) in [-1,1], a 오른쪽 = +X, b 아래쪽 = +Y (PC판 U3D_Draw_LocalGalaxyImages)
  const localGalaxy = (g, url) => {
    const K = DATA.localTexExtent;
    const C = new THREE.Vector3(...g.C), X = new THREE.Vector3(...g.X), Y = new THREE.Vector3(...g.Y);
    const corner = (a, b) => C.clone().addScaledVector(X, K * a).addScaledVector(Y, K * b);
    const pts = [corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1)];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(p => [p.x, p.y, p.z]), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    geo.setIndex([0, 2, 1, 1, 2, 3]);
    scene.add(new THREE.Mesh(geo, addMat(tex(url))));
    return C;
  };
  const lmcPos = localGalaxy(DATA.galaxies.lmc, 'assets/local_lmc.png');
  const smcPos = localGalaxy(DATA.galaxies.smc, 'assets/local_smc.png');
  const sunPos = new THREE.Vector3(-SUN_DIST_KLY, 0, 0);

  {   // 태양 (둥근 점)
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(16, 16, 14, 0, 7); x.fill();
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(sunPos.toArray(), 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd25a, size: 8, sizeAttenuation: false,
      map: new THREE.CanvasTexture(c), transparent: true, depthTest: false })));
  }
  {   // 먼 배경 (어두운 점)
    const a = [];
    for (let i = 0; i < 3000; i++) a.push(...new THREE.Vector3().randomDirection().multiplyScalar(2e5).toArray());
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x8090a8, size: 1.2, sizeAttenuation: false, transparent: true, opacity: 0.6 })));
  }

  const placeLabels = createLabels(labelBox, [
    { pos: new THREE.Vector3(0, 0, 0), text: '우리 은하 중심' },
    { pos: sunPos, text: '태양 (지구)' },
    { pos: lmcPos, text: '대마젤란 은하', cls: 'gal' },
    { pos: smcPos, text: '소마젤란 은하', cls: 'gal' },
  ]);

  // ---------------------------------------------------------------- 카메라
  const hfov = () => 2 * Math.atan(Math.tan(camera.fov * D2R / 2) * camera.aspect);
  function applyState(s) {
    const dist = (s.widthKly / 2) / Math.tan(hfov() / 2);
    camera.position.copy(s.T).addScaledVector(dirLB(s.az, s.el), dist);
    camera.lookAt(s.T);
    controls.target.copy(s.T);
  }
  function currentState() {
    const off = camera.position.clone().sub(controls.target);
    const r = off.length();
    return { T: controls.target.clone(), az: Math.atan2(off.y, off.x) / D2R, el: Math.asin(off.z / r) / D2R,
             widthKly: 2 * r * Math.tan(hfov() / 2) };
  }
  let fly = null;
  function flyTo(s1, dur) {
    const s0 = currentState();
    s1 = { ...s1, az: shortAngle(s0.az, s1.az) };
    // 멀리 옮길 때는 중간에 조금 물러난다 (PC판 GalaxyTour_Fly: 먼저 축소)
    const wMid = Math.max(s0.widthKly, s1.widthKly, s0.T.distanceTo(s1.T) * 1.6);
    fly = { t0: performance.now(), dur, s0, s1, wMid };
    controls.enabled = false;
  }
  function updateFly(now) {
    if (!fly) return;
    const u = Math.min(1, (now - fly.t0) / fly.dur), e = ease(u);
    const { s0, s1, wMid } = fly;
    const lw = (1 - e) * (1 - e) * Math.log(s0.widthKly) + 2 * e * (1 - e) * Math.log(wMid) + e * e * Math.log(s1.widthKly);
    applyState({ T: s0.T.clone().lerp(s1.T, e), az: s0.az + (s1.az - s0.az) * e, el: s0.el + (s1.el - s0.el) * e, widthKly: Math.exp(lw) });
    if (u >= 1) { fly = null; controls.enabled = true; }
  }

  // ---------------------------------------------------------------- 측면 그림 섞기 (PC판 U3D_Draw_UniverseImage: 10도~6도, 단면 4도~2도)
  const tmpM = new THREE.Matrix4();
  function placeSide(mesh, texture, alpha, flip) {
    mesh.visible = alpha > 0.01 && !!texture.image;
    if (!mesh.visible) return;
    if (mesh.material.map !== texture) { mesh.material.map = texture; mesh.material.needsUpdate = true; }
    mesh.material.opacity = alpha;
    const aspect = texture.image.height / texture.image.width;
    const d = new THREE.Vector3(camera.position.x, camera.position.y, 0);
    if (d.lengthSq() < 1e-9) d.set(1, 0, 0);
    d.normalize();
    const A = new THREE.Vector3(-d.y, d.x, 0);
    tmpM.makeBasis(A, new THREE.Vector3(0, 0, 1), d).scale(new THREE.Vector3(W, W * aspect * (flip ? -1 : 1), 1));
    mesh.matrix.copy(tmpM);
  }
  function updateMilkyWay() {
    const el = Math.asin(camera.position.z / camera.position.length()) / D2R;   // 은하 중심에서 본 카메라 높이각
    const a = Math.abs(el), flip = el < 0;
    const sideAlpha = THREE.MathUtils.clamp((10 - a) / 4, 0, 1);
    const secAlpha = THREE.MathUtils.clamp((4 - a) / 2, 0, 1);
    face.material.opacity = 1 - sideAlpha;
    const inc = DATA.sideIncl;
    let i0 = inc.length - 1, i1 = -1, f = 0;
    for (let i = 0; i < inc.length - 1; i++) if (a < inc[i + 1]) { i0 = i; i1 = i + 1; f = (a - inc[i]) / (inc[i + 1] - inc[i]); break; }
    const s = sideAlpha * (1 - secAlpha);
    placeSide(sideA, sideTex[i0], s * (1 - f), flip);
    if (i1 >= 0) placeSide(sideB, sideTex[i1], s * f, flip); else sideB.visible = false;
    placeSide(sideS, sectionTex, sideAlpha * secAlpha, flip);
  }

  function resize() {
    const keep = fly ? null : currentState();
    renderer.setSize(wrap.clientWidth, wrap.clientHeight, false);
    camera.aspect = wrap.clientWidth / Math.max(1, wrap.clientHeight);
    camera.updateProjectionMatrix();
    if (keep && isFinite(keep.widthKly)) applyState(keep);
  }
  const project = cameraProjector(camera);
  function render(now) {
    updateFly(now);
    if (!fly) controls.update();
    updateMilkyWay();
    renderer.render(scene, camera);
    placeLabels(project, wrap);
  }
  return { camera, controls, applyState, currentState, flyTo, resize, render };
}
