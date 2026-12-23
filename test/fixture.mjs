import * as THREE from 'three';
import { buildWorld } from '../src/world.js';
import { createEntityManager } from '../src/entities.js';

export function makeCity() {
  const context = new Proxy({}, { get: () => () => {} });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  texture.civilian = texture;
  texture.map = texture.bumpMap = texture.emissiveMap = texture;
  const textures = new Proxy({}, { get: () => texture });
  const world = buildWorld(scene, textures, {});
  const entities = createEntityManager(scene, textures, world);
  entities.populateInitialCity();
  return { world, entities };
}
