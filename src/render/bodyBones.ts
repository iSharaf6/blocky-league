import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * One draw a footballer. He is made of six jointed boxes-of-voxels (torso, head, arms, legs, and a captain's headgear),
 * and drawing each by itself, once for the picture and once for his shadow, was 276 of the 370 or so draws of a match
 * frame: the bulk of what a phone's processor does for us. Fused, a man's parts are one mesh whose vertices each follow
 * one joint, and every man on the pitch reads his joints from the same small texture, written once a frame.
 *
 * The picture is the same one. The parts stay in the scene as the joints themselves (Footballer poses them, props hang on
 * them), only no longer drawn; each vertex goes through the very matrix its part would have used, and so does its
 * normal (JOINT_GLSL: the exact inverse transpose, where three.js's own skinning takes a short cut).
 */

/** The joints one man may use: six parts, his headgear, one spare. */
export const JOINTS = 8;

class JointSkeleton extends THREE.Skeleton {
  /** The parts' vertices are already in their own part's space, so a joint's matrix is just where the part is. */
  override update(): this {
    const m = this.boneMatrices as Float32Array;
    const b = this.bones as (THREE.Object3D | null)[];
    for (let i = 0; i < b.length; i++) {
      const o = b[i];
      if (o) o.matrixWorld.toArray(m, i * 16);
    }
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
    return this;
  }
}

/** The joints of everyone on the pitch, in one texture. */
export class BodyBones {
  readonly skeleton: THREE.Skeleton;

  constructor(readonly men: number) {
    const n = men * JOINTS;
    this.skeleton = new JointSkeleton(new Array<THREE.Bone>(n).fill(null as unknown as THREE.Bone), Array.from({ length: n }, () => new THREE.Matrix4()));
  }

  /** Man `slot`'s parts are these from now on (a substitute takes over his man's slot). */
  seat(slot: number, parts: readonly THREE.Object3D[]): void {
    for (let k = 0; k < JOINTS; k++) (this.skeleton.bones as (THREE.Object3D | null)[])[slot * JOINTS + k] = parts[k] ?? null;
  }

  dispose(): void {
    this.skeleton.dispose();
  }
}

/** `parts` (each with its joint number) as one geometry, every vertex carrying the joint it follows. */
export function fuseParts(parts: readonly { geo: THREE.BufferGeometry; joint: number }[]): THREE.BufferGeometry {
  const list = parts.map(({ geo, joint }) => {
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(geo.attributes)) g.setAttribute(name, a as THREE.BufferAttribute);
    g.setIndex(geo.index);
    const n = geo.getAttribute('position').count;
    const at = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) at[i * 4] = joint;
    g.setAttribute('skinIndex', new THREE.BufferAttribute(at, 4));
    return g;
  });
  const out = mergeGeometries(list);
  if (!out) throw new Error('parts that do not fuse');
  return out;
}

/** One joint a vertex (three.js blends four), with the normal turned exactly as a mesh of its own would have had it. */
export function jointShader(vertexShader: string): string {
  return vertexShader
    .replace('#include <skinbase_vertex>', '#ifdef USE_SKINNING\nmat4 boneMatX = bindMatrixInverse * getBoneMatrix( skinIndex.x );\n#endif')
    .replace(
      '#include <skinnormal_vertex>',
      `#ifdef USE_SKINNING
        vec3 jA = boneMatX[0].xyz, jB = boneMatX[1].xyz, jC = boneMatX[2].xyz;
        objectNormal = normalize( mat3( cross( jB, jC ), cross( jC, jA ), cross( jA, jB ) ) * objectNormal );
      #endif`,
    )
    .replace('#include <skinning_vertex>', '#ifdef USE_SKINNING\ntransformed = ( boneMatX * vec4( transformed, 1.0 ) ).xyz;\n#endif');
}

let depth: THREE.MeshDepthMaterial | null = null;
/** The shadow of a fused man (its own material: sharing the plain one had three.js look its shader up again each time). */
export function jointDepthMaterial(): THREE.MeshDepthMaterial {
  if (!depth) {
    depth = new THREE.MeshDepthMaterial();
    depth.onBeforeCompile = (sh) => {
      sh.vertexShader = jointShader(sh.vertexShader);
    };
    depth.customProgramCacheKey = () => 'joint-depth';
  }
  return depth;
}
