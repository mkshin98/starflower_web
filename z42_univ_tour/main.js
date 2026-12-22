// 우주여행 웹 - 시작과 화면 연결
//   js\universe3d.js  오른쪽 3D 우주        js\skymap.js       왼쪽 성도 (별, 은하수)
//   js\galaxy_tour.js 은하단 여행 단계 표    js\coords.js       좌표 도우미
import * as THREE from 'three';
import { DATA } from './assets/data.js';
import { centerToSkyDir } from './js/coords.js';
import { createUniverse } from './js/universe3d.js';
import { createSkyMap } from './js/skymap.js';
import { loadGalaxyTour } from './js/galaxy_tour.js';

const $ = id => document.getElementById(id);
const mainWrap = $('mainWrap'), skyWrap = $('skyWrap');

const universe = createUniverse(mainWrap, $('mainCanvas'), $('mainLabels'), DATA);
const sky = createSkyMap(skyWrap, $('skyCanvas'), $('skyLabels'), [
  { pos: new THREE.Vector3(1, 0, 0), text: '은하 중심' },
  { pos: centerToSkyDir(new THREE.Vector3(...DATA.galaxies.lmc.C)), text: '대마젤란', cls: 'gal' },
  { pos: centerToSkyDir(new THREE.Vector3(...DATA.galaxies.smc.C)), text: '소마젤란', cls: 'gal' },
]);

function resize() { universe.resize(); sky.resize(); }
new ResizeObserver(resize).observe(mainWrap);
new ResizeObserver(resize).observe(skyWrap);

// ---------------------------------------------------------------- 단계 UI
const { steps: STEPS, images } = await loadGalaxyTour();
sky.setImages(images);
let stepIdx = 0;
$('dots').innerHTML = STEPS.map(() => '<i></i>').join('');
function showStep(i, dur = 5000) {
  stepIdx = i;
  const st = STEPS[i];
  $('stepTitle').textContent = st.title;
  $('stepText').textContent = st.text;
  $('stepNo').textContent = `${i + 1} / ${STEPS.length}`;
  $('btnPrev').disabled = i === 0;
  $('btnNext').disabled = i === STEPS.length - 1;
  [...$('dots').children].forEach((d, k) => d.classList.toggle('on', k === i));
  $('sheet').classList.remove('open');
  universe.flyTo(st.cam, dur);
  if (st.sky) sky.flyTo(st.sky, dur);
}
$('btnPrev').onclick = () => stepIdx > 0 && showStep(stepIdx - 1);
$('btnNext').onclick = () => stepIdx < STEPS.length - 1 && showStep(stepIdx + 1);
$('stepText').onclick = () => $('sheet').classList.toggle('open');
{   // 시트 옆으로 밀기 = 단계 넘기기
  let x0 = null;
  $('sheet').addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  $('sheet').addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (dx < -50) $('btnNext').click(); else if (dx > 50) $('btnPrev').click();
  });
}
// 작은 창을 누르면 하늘과 3D 자리를 바꾼다 (넓은 화면에서는 나란히 있으므로 바꾸지 않는다)
for (const w of [skyWrap, mainWrap])
  w.addEventListener('click', () => { if (getComputedStyle(w).zIndex === '5') document.body.classList.toggle('swap'); });
// 두 번 누르면 이 단계의 처음 시점
$('mainCanvas').addEventListener('dblclick', () => universe.flyTo(STEPS[stepIdx].cam, 1500));
setTimeout(() => $('hint').classList.add('hide'), 6000);

// ---------------------------------------------------------------- 시작: 멀리서 들어온다
resize();
universe.applyState({ T: new THREE.Vector3(0, 0, 0), az: 240, el: 55, widthKly: 900 });
sky.set({ l: 0, b: 0, fov: 200 });
showStep(0, 4000);

function frame(now) {
  universe.render(now);
  sky.render(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__tour = { universe, sky, STEPS, showStep };   // 확인용
