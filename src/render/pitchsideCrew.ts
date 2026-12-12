import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../core/rng';
import { GOAL_W, HALF_L } from '../sim/constants';
import type { Look } from '../sim/types';
import { CHAR_SCALE, HEAD_VOXELS, VU, headGrid } from './characters';
import { HAIR, SKIN, shade } from './palette';
import { BoxBuilder, meshVoxels, voxelMaterial } from './voxel';

const JACKET = 0x282f3c;
const TROUSERS = 0x353c4b;
const SHOES = 0x25252e;
const CASE = 0x292e39;
const CAMERA_GRIP = 0x393f4f;
const GLASS = 0x689eb6;
const MEDIA_BIBS = [0x32a0ea, 0xef8b39, 0x337db8, 0xc97835] as const;

/** A right-handed camera operator in player coordinates (front +x). Flip the gear on alternate stations. */
function operator(boxes: BoxBuilder, skin: number, bib: number, video: boolean, hand: number): THREE.Vector3 {
  const hips = video ? 0.43 : 0.35;
  const chest = video ? 0.75 : 0.59;
  const lean = video ? 0 : 0.09;

  // The right leg supports the kneeling photographer, with the far knee resting on the turf.
  if (video) {
    boxes.box(0.14, 0.07, -0.17, 0.29, 0.14, 0.24, SHOES);
    boxes.box(-0.14, 0.07, 0.17, 0.29, 0.14, 0.24, SHOES);
    boxes.box(0.06, 0.27, -0.17, 0.23, 0.32, 0.23, TROUSERS);
    boxes.box(-0.14, 0.27, 0.17, 0.23, 0.32, 0.23, TROUSERS);
    boxes.box(-0.045, hips, 0, 0.37, 0.22, 0.55, TROUSERS);
  } else {
    boxes.box(0.40, 0.07, -0.16, 0.30, 0.14, 0.23, SHOES);
    boxes.box(0.36, 0.25, -0.16, 0.23, 0.33, 0.23, TROUSERS);
    boxes.box(0.16, 0.37, -0.16, 0.39, 0.20, 0.22, shade(TROUSERS, 1.1));
    boxes.box(-0.37, 0.08, 0.16, 0.25, 0.16, 0.24, SHOES);
    boxes.box(-0.16, 0.14, 0.16, 0.42, 0.20, 0.22, TROUSERS);
    boxes.box(-0.065, hips - 0.04, 0.15, 0.22, 0.25, 0.22, TROUSERS);
  }

  // Press vest, pocket flaps, pale media badge, and a pack or headset cable at the back.
  boxes.box(lean - 0.015, chest, 0, 0.36, 0.43, 0.55, JACKET);
  for (const x of [lean - 0.188, lean + 0.16]) boxes.box(x, chest - 0.025, 0, 0.029, 0.35, 0.49, bib);
  boxes.box(lean + 0.026, chest + 0.187, 0, 0.37, 0.105, 0.47, shade(bib, 0.82));
  boxes.box(lean - 0.206, chest + 0.052, 0, 0.018, 0.087, 0.28, 0xf4eee1);
  boxes.box(lean + 0.185, chest + 0.03, -0.115, 0.024, 0.10, 0.14, 0xf4eee1);
  boxes.box(lean + 0.189, chest - 0.119, 0.13, 0.032, 0.09, 0.13, shade(bib, 0.70));
  if (!video) boxes.box(lean - 0.27, chest - 0.04, 0, 0.17, 0.29, 0.36, CASE);

  // Two bent arms attach visibly to the equipment, one on the grip and one under the lens.
  const gearZ = hand * (video ? 0.29 : 0.085);
  const bodyX = video ? 0.53 : 0.63;
  const lensY = video ? 1.36 : 1.19;
  for (const side of [-1, 1]) {
    const gripSide = side === hand;
    const shoulderZ = side * 0.33;
    const handZ = gearZ + side * (gripSide ? 0.125 : 0.017);
    const gripX = bodyX + (gripSide ? 0 : 0.18);
    const sleeveY = chest + 0.14;
    const wristY = lensY - (gripSide ? 0.078 : 0.155);
    boxes.box(lean + 0.048, sleeveY, shoulderZ, 0.28, 0.20, 0.176, JACKET);
    boxes.box((lean + gripX) / 2, sleeveY + 0.019, shoulderZ, gripX - lean + 0.1, 0.157, 0.15, JACKET);
    boxes.box(gripX, (sleeveY + wristY) * 0.5, shoulderZ, 0.14, wristY - sleeveY + 0.1, 0.155, JACKET);
    const wristZ = handZ + Math.sign(shoulderZ - handZ) * 0.07;
    boxes.box(gripX, wristY, (shoulderZ + wristZ) * 0.5, 0.132, 0.133, Math.abs(shoulderZ - wristZ) + 0.11, JACKET);
    boxes.box(gripX + 0.012, wristY + 0.017, handZ, 0.15, 0.145, 0.145, skin);
  }

  // Viewfinder, matte black camera, stepped lens and two raised reflection pixels.
  boxes.box(bodyX, lensY, gearZ, video ? 0.38 : 0.20, video ? 0.28 : 0.24, video ? 0.30 : 0.27, CASE);
  boxes.box(bodyX - 0.164, lensY + 0.047, gearZ, 0.14, 0.096, 0.124, CAMERA_GRIP);
  boxes.box(bodyX + 0.211, lensY - 0.002, gearZ, video ? 0.21 : 0.27, 0.174, 0.18, CAMERA_GRIP);
  boxes.box(bodyX + 0.335, lensY - 0.002, gearZ, 0.108, 0.218, 0.223, CASE);
  boxes.box(bodyX + 0.391, lensY - 0.002, gearZ, 0.018, 0.145, 0.15, GLASS);
  boxes.box(bodyX + 0.404, lensY + 0.028, gearZ + 0.022, 0.014, 0.052, 0.055, 0xa5d5e1);
  const flashY = lensY + (video ? 0.16 : 0.19);
  if (video) {
    boxes.box(bodyX - 0.017, lensY + 0.184, gearZ, 0.30, 0.063, 0.063, CAMERA_GRIP);
    boxes.box(bodyX - 0.067, lensY + 0.236, gearZ + 0.045, 0.24, 0.055, 0.048, CASE);
    boxes.box(bodyX + 0.12, flashY, gearZ, 0.047, 0.039, 0.06, 0xe34f42);
    const headY = 0.92;
    const earZ = hand * 0.405;
    boxes.box(0.03, headY + 0.36, earZ, 0.18, 0.22, 0.10, CASE);
    boxes.box(0.15, headY + 0.284, earZ, 0.18, 0.045, 0.047, CAMERA_GRIP);
    boxes.box(0.251, headY + 0.249, earZ - hand * 0.029, 0.08, 0.067, 0.071, CASE);
  } else {
    boxes.box(bodyX + 0.047, flashY, gearZ, 0.13, 0.095, 0.19, CAMERA_GRIP);
    boxes.box(bodyX + 0.116, flashY, gearZ, 0.017, 0.066, 0.15, 0xe2e4eb);
  }
  return new THREE.Vector3(bodyX + (video ? 0.405 : 0.136), flashY, gearZ);
}

/** Press positions behind both end lines, batched together so each crew still costs one draw call. */
export function buildPitchsideCrew(seed: number): { mesh: THREE.Mesh; flashSpots: THREE.Vector3[] } {
  const rng = new Rng(seed ^ 0xca4e7a);
  const parts: THREE.BufferGeometry[] = [];
  const flashSpots: THREE.Vector3[] = [];
  for (const end of [-1, 1]) {
    for (const flank of [-1, 1]) {
      for (let i = 0; i < MEDIA_BIBS.length; i++) {
        const x = end * (HALF_L + 3.25 + (i % 2) * 0.23);
        const z = flank * (GOAL_W / 2 + 2.44 + i * 1.69 + rng.next() * 0.18);
        const look: Look = { skin: rng.int(SKIN.length), hair: rng.int(8), hairColor: rng.int(HAIR.length - 1), beard: rng.int(3), boots: SHOES };
        const video = i === 1 || i === 3;
        const boxes = new BoxBuilder();
        const flash = operator(boxes, SKIN[look.skin], MEDIA_BIBS[i], video, flank);
        const heading = new THREE.Matrix4().makeRotationY(Math.atan2(z, -end * 17)).setPosition(x, 0, z);
        const head = meshVoxels(headGrid(look), { scale: VU * CHAR_SCALE, pivot: [HEAD_VOXELS / 2 + 2, 0, HEAD_VOXELS / 2 + 2] });
        head.translate(video ? 0.015 : 0.09, video ? 0.93 : 0.78, 0);
        parts.push(boxes.build().applyMatrix4(heading), head.applyMatrix4(heading));
        // Only the still cameras have a flash. It starts at the strobe, facing the pitch.
        if (!video) flashSpots.push(flash.applyMatrix4(heading));
      }
    }
  }
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  const mesh = new THREE.Mesh(geometry, voxelMaterial);
  mesh.name = 'Pitchside camera crew';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, flashSpots };
}
