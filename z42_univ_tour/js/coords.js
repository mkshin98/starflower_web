// 좌표 도우미
//   우주(3D): 은하 중심 좌표, 단위 천 광년(kly). x = 태양에서 은하 중심 쪽, y = 은경 90도, z = 은하 북극. 태양 = (-26.673, 0, 0)
//   하늘(성도): 지구에서 본 방향 단위 벡터, 같은 은하 좌표 축
import * as THREE from 'three';

export const D2R = Math.PI / 180;
export const SUN_DIST_KLY = 26.673;          // HEADER\SKYDATA.H c_iDistance_fromEarth2Center

// (경도, 위도) 도 -> 단위 벡터. 시점 (az, el)에도 같은 식을 쓴다 (PC판 U3D_ViewPointChanged)
export function dirLB(l, b) {
  return new THREE.Vector3(Math.cos(b * D2R) * Math.cos(l * D2R), Math.cos(b * D2R) * Math.sin(l * D2R), Math.sin(b * D2R));
}

// 지구 중심 (은경, 은위, 거리 kly) -> 은하 중심 좌표 (kly)
export function galToCenter(l, b, dKly) {
  return dirLB(l, b).multiplyScalar(dKly).add(new THREE.Vector3(-SUN_DIST_KLY, 0, 0));
}

// 은하 중심 좌표 점 -> 지구에서 본 방향
export function centerToSkyDir(p) {
  return p.clone().add(new THREE.Vector3(SUN_DIST_KLY, 0, 0)).normalize();
}

// J2000 적도 (적경, 적위 도) -> 은하 (l, b 도). IAU 극 (PC판 LIB\WHERE.CPP Equa2Gala와 같다)
const R = [[-0.0548755604162154, -0.8734370902348850, -0.4838350155487132],
           [0.4941094278755837, -0.4448296299600112, 0.7469822444972189],
           [-0.8676661490190047, -0.1980763734312015, 0.4559837761750669]];
export function equToGal(raDeg, decDeg) {
  const e = dirLB(raDeg, decDeg);
  const g = [0, 1, 2].map(i => R[i][0] * e.x + R[i][1] * e.y + R[i][2] * e.z);
  let l = Math.atan2(g[1], g[0]) / D2R;
  if (l < 0) l += 360;
  return { l, b: Math.asin(g[2]) / D2R };
}

// 각도 a0에서 a1로 가까운 쪽으로 돌 때의 a1 (예: 350 -> 10 은 370)
export function shortAngle(a0, a1) {
  let d = (a1 - a0) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return a0 + d;
}

export const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
