// 은하단 여행 단계 (data\galaxy_tour.json = PC판 g_GalaxyTourStep[], data\deepsky.json = g_DeepSkyInfo[] + 사진 배치)
//   둘 다 STARFLOWER\TestScripts\univ_tour_export_data.py로 뽑는다
import { galToCenter, equToGal } from './coords.js';

// 아직 웹에서 그릴 수 없는 단계는 뺀다 (3D 은하 자료, g_DeepSkyInfo 카메라가 필요): 2단계 로드맵에서 늘린다
export const READY_STEPS = 2;

export async function loadGalaxyTour() {
  const [j, ds] = await Promise.all([
    fetch('data/galaxy_tour.json').then(r => r.json()),
    fetch('data/deepsky.json').then(r => r.json()),
  ]);
  const steps = j.steps.slice(0, READY_STEPS).map(s => {
    const cam = {
      T: galToCenter(s.dLookL_deg || 0, s.dLookB_deg || 0, (s.dLookD_ly || 0) / 1000),
      az: s.dViewAz_deg, el: s.dViewEl_deg, widthKly: s.dWidth_ly / 1000,
    };
    // 왼쪽 성도: g_DeepSkyInfo 줄(사진)로 가거나 (PC판 OnDeepSkyPhoto_GoTo), 적경/적위/화각으로 간다 (SkyMap_Goto)
    let sky = null;
    if (s.szSkyRow) {
      const row = ds.list.find(d => d.szName === s.szSkyRow);
      if (row && row.iImageIdx) sky = { photo: row.iImageIdx };
      else console.warn('성도 대상 없음 (사진 없는 g_DeepSkyInfo 줄은 아직 못 감):', s.szSkyRow);
    } else if (s.dSkyField_deg > 0) {
      sky = { ...equToGal(s.dSkyRA_deg, s.dSkyDec_deg), fov: s.dSkyField_deg };
    }
    return { title: s.szTitle, text: s.szText, cam, sky };
  });
  return { steps, images: ds.images };
}
