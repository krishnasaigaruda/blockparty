// Pets: little voxel companions that follow you in the hub and in every
// mode. Each is described as boxes in 1/16-block units, grouped into parts
// that animate (head bob, tail wag, wing flap, leg stride, float).
import * as THREE from 'three';
import { glowSprite, lambert } from '../engine/render/models.js';
import { getModel } from './glb.js';
import { Body } from '../engine/player/physics.js';
import { B, BLOCKS, LADDER_FACINGS } from '../engine/world/blocks.js';
import { bodyOverlap, boxFree, canSee, findPath, findSpot, nodeFloor } from '../game/nav.js';

export const RARITY = {
  common:    { name: 'Common',    color: '#b8c0cc', bonus: 0.05, order: 0 },
  rare:      { name: 'Rare',      color: '#3fb8ff', bonus: 0.10, order: 1 },
  epic:      { name: 'Epic',      color: '#b06bff', bonus: 0.18, order: 2 },
  legendary: { name: 'Legendary', color: '#ffb52e', bonus: 0.30, order: 3 },
  mythic:    { name: 'Mythic',    color: '#ff4fa8', bonus: 0.50, order: 4 },
};

const U = 1 / 16;

// [w, h, d, color, x, y, z, part]  (x,y,z = box centre; y up, -z = front)
const quad = (c, legC = c, w = 2, h = 3, sx = 2.5, sz = 2.5) => [
  [w, h, w, legC, -sx, h / 2, -sz, 'legFL'], [w, h, w, legC, sx, h / 2, -sz, 'legFR'],
  [w, h, w, legC, -sx, h / 2, sz, 'legBL'], [w, h, w, legC, sx, h / 2, sz, 'legBR'],
];
const eyes = (y, z, x = 1.5, c = 0x1d1d24) => [[1, 1, 0.4, c, -x, y, z, 'head'], [1, 1, 0.4, c, x, y, z, 'head']];

export const PETS = {
  dog: { name: 'Pup', rarity: 'common', fly: false, boxes: [
    [6, 5, 9, 0xd9a066, 0, 5.5, 0], ...quad(0xd9a066, 0xc48a52),
    [5, 5, 5, 0xd9a066, 0, 9, -5.5, 'head'], [3, 2, 2, 0xf1d2a8, 0, 7.8, -8.5, 'head'], [1, 1, 1, 0x1d1d24, 0, 8.8, -9.5, 'head'],
    [1.5, 3, 2, 0x8a5a2a, -2.8, 10, -5, 'head'], [1.5, 3, 2, 0x8a5a2a, 2.8, 10, -5, 'head'], ...eyes(10, -8.1),
    [1.5, 1.5, 4, 0xd9a066, 0, 8, 5.5, 'tail']] },
  cat: { name: 'Kitty', rarity: 'common', boxes: [
    [5, 4, 8, 0x8a8f9c, 0, 5, 0], ...quad(0x8a8f9c, 0x6c727e, 1.5, 3, 1.8, 2.8),
    [5, 4.5, 4.5, 0x8a8f9c, 0, 8, -5, 'head'], [1.4, 1.6, 1, 0x6c727e, -1.6, 11, -5, 'head'], [1.4, 1.6, 1, 0x6c727e, 1.6, 11, -5, 'head'],
    [1, 1, 0.4, 0x7fdc6a, -1.3, 8.6, -7.3, 'head'], [1, 1, 0.4, 0x7fdc6a, 1.3, 8.6, -7.3, 'head'], [1, 0.6, 0.4, 0xff9ad5, 0, 7.6, -7.3, 'head'],
    [1, 1, 6, 0x8a8f9c, 0, 8, 6, 'tail']] },
  bunny: { name: 'Bun', rarity: 'common', hop: true, boxes: [
    [5, 5, 6, 0xf6f6fa, 0, 3.5, 0], [2, 1, 2, 0xe6e6ee, -1.6, 0.5, -2], [2, 1, 2, 0xe6e6ee, 1.6, 0.5, -2],
    [4, 4, 4, 0xf6f6fa, 0, 7, -3.5, 'head'], [1.3, 5, 1, 0xf6f6fa, -1, 11, -3, 'head'], [1.3, 5, 1, 0xf6f6fa, 1, 11, -3, 'head'],
    [0.7, 4, 0.5, 0xffa8c8, -1, 11, -3.6, 'head'], [0.7, 4, 0.5, 0xffa8c8, 1, 11, -3.6, 'head'], ...eyes(7.5, -5.6, 1.1, 0xd8323a),
    [2, 2, 2, 0xffffff, 0, 4, 3.5, 'tail']] },
  chick: { name: 'Chick', rarity: 'common', hop: true, boxes: [
    [4, 4, 4, 0xffe066, 0, 3, 0], [1, 1, 1, 0xff8a2a, -1, 0.5, 0], [1, 1, 1, 0xff8a2a, 1, 0.5, 0],
    [3.5, 3.5, 3.5, 0xffe066, 0, 6.5, -1, 'head'], [1.4, 0.8, 1.4, 0xff8a2a, 0, 6.2, -3.2, 'head'], ...eyes(7.2, -2.8, 1),
    [0.6, 2.5, 3, 0xffd23f, -2.2, 3.5, 0, 'wingL'], [0.6, 2.5, 3, 0xffd23f, 2.2, 3.5, 0, 'wingR']] },
  pig: { name: 'Oinky', rarity: 'common', boxes: [
    [6, 5, 8, 0xffa8b8, 0, 5, 0], ...quad(0xffa8b8, 0xff8aa0),
    [5, 5, 4, 0xffa8b8, 0, 7.5, -5.5, 'head'], [3, 2, 1, 0xff7a96, 0, 6.5, -7.8, 'head'], ...eyes(8.6, -7.6),
    [1.2, 1.2, 1.2, 0xff8aa0, 0, 7, 4.5, 'tail']] },
  frog: { name: 'Hopper', rarity: 'common', hop: true, boxes: [
    [6, 3, 6, 0x5bd23c, 0, 2.5, 0], [2, 1, 3, 0x4aae32, -3.2, 0.5, 1], [2, 1, 3, 0x4aae32, 3.2, 0.5, 1],
    [2.4, 2.4, 2.4, 0xf6f6fa, -1.8, 5, -1.5, 'head'], [2.4, 2.4, 2.4, 0xf6f6fa, 1.8, 5, -1.5, 'head'],
    [1, 1, 0.4, 0x1d1d24, -1.8, 5, -2.8, 'head'], [1, 1, 0.4, 0x1d1d24, 1.8, 5, -2.8, 'head'], [4, 0.6, 0.4, 0x2e8a1d, 0, 2.6, -3.1]] },
  fox: { name: 'Foxy', rarity: 'rare', boxes: [
    [5, 4.5, 8, 0xff8a2a, 0, 5, 0], ...quad(0x3a2a1a, 0x3a2a1a, 1.6, 3, 1.8, 2.8),
    [5, 4, 4, 0xff8a2a, 0, 8, -5, 'head'], [3, 2, 2.5, 0xf6f6fa, 0, 7, -7.5, 'head'], [1, 1, 0.6, 0x1d1d24, 0, 7.5, -8.8, 'head'],
    [1.6, 2, 1, 0xff8a2a, -1.7, 11, -4.5, 'head'], [1.6, 2, 1, 0xff8a2a, 1.7, 11, -4.5, 'head'], ...eyes(8.8, -7.1),
    [2.5, 2.5, 6, 0xff8a2a, 0, 6.5, 6.5, 'tail'], [2.6, 2.6, 1.6, 0xf6f6fa, 0, 6.5, 9.3, 'tail']] },
  panda: { name: 'Bamboo', rarity: 'rare', boxes: [
    [7, 6, 9, 0xf6f6fa, 0, 6, 0], [7.1, 3, 3, 0x1d1d24, 0, 7, -2], ...quad(0x1d1d24, 0x1d1d24, 2.5, 3, 2.4, 3),
    [6, 5.5, 5, 0xf6f6fa, 0, 9.5, -6, 'head'], [2, 2, 1, 0x1d1d24, -1.6, 10, -8.6, 'head'], [2, 2, 1, 0x1d1d24, 1.6, 10, -8.6, 'head'],
    [1, 1, 0.4, 0xffffff, -1.6, 10.2, -9.2, 'head'], [1, 1, 0.4, 0xffffff, 1.6, 10.2, -9.2, 'head'],
    [2, 2, 1.5, 0x1d1d24, -2.6, 12.6, -5.8, 'head'], [2, 2, 1.5, 0x1d1d24, 2.6, 12.6, -5.8, 'head'], [0.6, 6, 0.6, 0x7fdc6a, 1.5, 8, -9.2, 'head']] },
  penguin: { name: 'Waddles', rarity: 'rare', waddle: true, boxes: [
    [5, 7, 4.5, 0x23232c, 0, 4.5, 0], [3.6, 5.5, 0.6, 0xf6f6fa, 0, 4.2, -2.4], [2, 1, 2.5, 0xff8a2a, -1.2, 0.5, -1], [2, 1, 2.5, 0xff8a2a, 1.2, 0.5, -1],
    [4.4, 3.6, 4, 0x23232c, 0, 9.5, 0, 'head'], [1.6, 1, 1.6, 0xff8a2a, 0, 9, -2.6, 'head'], [1, 1, 0.4, 0xffffff, -1.1, 10, -2.1, 'head'], [1, 1, 0.4, 0xffffff, 1.1, 10, -2.1, 'head'],
    [0.6, 4.5, 2.4, 0x23232c, -2.8, 5.5, 0, 'wingL'], [0.6, 4.5, 2.4, 0x23232c, 2.8, 5.5, 0, 'wingR']] },
  owl: { name: 'Hoot', rarity: 'rare', fly: true, boxes: [
    [5, 6, 4.5, 0x9a6a3a, 0, 4, 0], [3.6, 4, 0.5, 0xe6c9a0, 0, 3.6, -2.3],
    [5.2, 4.2, 4.6, 0x9a6a3a, 0, 8.5, 0, 'head'], [2, 2, 0.4, 0xffd23f, -1.3, 9, -2.4, 'head'], [2, 2, 0.4, 0xffd23f, 1.3, 9, -2.4, 'head'],
    [0.9, 0.9, 0.4, 0x1d1d24, -1.3, 9, -2.65, 'head'], [0.9, 0.9, 0.4, 0x1d1d24, 1.3, 9, -2.65, 'head'], [0.8, 1.2, 0.6, 0xff8a2a, 0, 7.8, -2.6, 'head'],
    [1, 1.6, 1, 0x7a4a22, -1.8, 11, 0, 'head'], [1, 1.6, 1, 0x7a4a22, 1.8, 11, 0, 'head'],
    [0.6, 4.5, 3.4, 0x7a4a22, -2.8, 4.8, 0, 'wingL'], [0.6, 4.5, 3.4, 0x7a4a22, 2.8, 4.8, 0, 'wingR']] },
  turtle: { name: 'Shelly', rarity: 'rare', boxes: [
    [7, 3, 8, 0x4a8a3a, 0, 3, 0], [5, 1.5, 6, 0x6aa83a, 0, 5, 0], [2, 1, 2, 0x8a5a2a, -1.5, 5.8, -1], [2, 1, 2, 0x8a5a2a, 1.5, 5.8, 1.5],
    ...quad(0x8ac85a, 0x8ac85a, 2, 2, 3, 3), [3, 3, 3.5, 0x8ac85a, 0, 3.5, -5.5, 'head'], ...eyes(4, -7.3, 0.9)] },
  bee: { name: 'Buzz', rarity: 'epic', fly: true, boxes: [
    [5, 5, 7, 0xffd23f, 0, 5, 0], [5.1, 5.1, 1.5, 0x23232c, 0, 5, -0.5], [5.1, 5.1, 1.5, 0x23232c, 0, 5, 2.5], [1, 1, 1.5, 0x23232c, 0, 5, 4.2],
    ...eyes(6, -3.6), [0.5, 2, 0.5, 0x23232c, -1, 8.5, -3, 'head'], [0.5, 2, 0.5, 0x23232c, 1, 8.5, -3, 'head'], [0.1, 0.1, 0.1, 0xffd23f, 0, 7, -3, 'head'],
    [4, 0.4, 3, 0xdff6ff, -3.5, 8, 0, 'wingL'], [4, 0.4, 3, 0xdff6ff, 3.5, 8, 0, 'wingR']] },
  slime: { name: 'Gloop', rarity: 'epic', hop: true, squish: true, boxes: [
    [8, 8, 8, 0x6ad83a, 0, 4, 0], [5, 5, 5, 0x3e9a22, 0, 3.5, 0], [1.6, 1.6, 0.4, 0x1d1d24, -1.8, 5.2, -4.1], [1.6, 1.6, 0.4, 0x1d1d24, 1.8, 5.2, -4.1], [1.2, 0.8, 0.4, 0x2e6a1a, 0.5, 2.8, -4.1]] },
  ghost: { name: 'Boo', rarity: 'epic', fly: true, glow: 0xdff6ff, boxes: [
    [7, 8, 7, 0xf2f6ff, 0, 6, 0], [2, 2, 2, 0xf2f6ff, -2.5, 1.5, -2.5], [2, 2, 2, 0xf2f6ff, 2.5, 1.5, 2.5], [2, 2, 2, 0xf2f6ff, 2.5, 1.5, -2.5], [2, 2, 2, 0xf2f6ff, -2.5, 1.5, 2.5],
    [1.6, 2.4, 0.4, 0x1d1d24, -1.6, 7.5, -3.6], [1.6, 2.4, 0.4, 0x1d1d24, 1.6, 7.5, -3.6], [2, 1.4, 0.4, 0x1d1d24, 0, 4.6, -3.6],
    [1, 3, 1.5, 0xf2f6ff, -4, 6, 0, 'wingL'], [1, 3, 1.5, 0xf2f6ff, 4, 6, 0, 'wingR']] },
  axolotl: { name: 'Axo', rarity: 'epic', boxes: [
    [5, 3, 9, 0xffa8d8, 0, 3.5, 0], ...quad(0xffa8d8, 0xff8ac8, 1.4, 2, 2.6, 3),
    [5.5, 4, 4, 0xffa8d8, 0, 4.5, -6, 'head'], ...eyes(5.2, -8.1, 1.6), [0.8, 0.5, 0.4, 0xd8326a, 0, 3.6, -8.1, 'head'],
    [1, 3, 1, 0xff4f8a, -3.3, 6, -6, 'head'], [1, 3, 1, 0xff4f8a, 3.3, 6, -6, 'head'], [1, 2, 1, 0xff4f8a, -3.4, 4.2, -6.5, 'head'], [1, 2, 1, 0xff4f8a, 3.4, 4.2, -6.5, 'head'],
    [1, 3, 5, 0xffa8d8, 0, 4, 6.5, 'tail']] },
  robot: { name: 'Bolt', rarity: 'epic', fly: true, glow: 0x3fe0ff, boxes: [
    [6, 6, 6, 0xb8c0cc, 0, 6, 0], [4, 2.4, 0.4, 0x1d1d24, 0, 7, -3.1], [1.2, 1, 0.4, 0x3fe0ff, -1, 7, -3.3], [1.2, 1, 0.4, 0x3fe0ff, 1, 7, -3.3],
    [0.6, 3, 0.6, 0x6c727e, 0, 10.5, 0, 'head'], [1.4, 1.4, 1.4, 0xff4b4b, 0, 12.4, 0, 'head'], [3, 1.4, 3, 0x6c727e, 0, 2.3, 0],
    [1, 3, 2, 0x8a94a7, -3.6, 6, 0, 'wingL'], [1, 3, 2, 0x8a94a7, 3.6, 6, 0, 'wingR']] },
  dragon: { name: 'Ember', rarity: 'legendary', fly: true, boxes: [
    [5, 5, 9, 0xd8323a, 0, 6, 0], [3.6, 2, 7, 0xffb27a, 0, 4, -0.5], ...quad(0xa8182a, 0xa8182a, 1.6, 3, 2, 3),
    [4.5, 4, 5, 0xd8323a, 0, 9, -6, 'head'], [3, 2, 3, 0xd8323a, 0, 8, -9, 'head'], [1, 1, 0.4, 0xffd23f, -1.4, 9.6, -8.6, 'head'], [1, 1, 0.4, 0xffd23f, 1.4, 9.6, -8.6, 'head'],
    [0.8, 2.4, 0.8, 0xffe9c8, -1.4, 11.8, -5, 'head'], [0.8, 2.4, 0.8, 0xffe9c8, 1.4, 11.8, -5, 'head'],
    [1, 1, 1, 0xffb27a, 0, 9, -1.5], [1, 1, 1, 0xffb27a, 0, 9, 1.5],
    [7, 0.6, 5, 0xff6b4a, -5.5, 8.5, 0, 'wingL'], [7, 0.6, 5, 0xff6b4a, 5.5, 8.5, 0, 'wingR'],
    [2, 2, 6, 0xd8323a, 0, 6, 7, 'tail'], [1.2, 1.2, 3, 0xa8182a, 0, 6, 11, 'tail']] },
  unicorn: { name: 'Sparkle', rarity: 'legendary', boxes: [
    [6, 6, 10, 0xf6f6fa, 0, 8, 0], ...quad(0xf6f6fa, 0xe6e6ee, 2, 6, 2.2, 3.4),
    [4, 5, 4, 0xf6f6fa, 0, 12, -6, 'head'], [3.5, 3, 4, 0xf6f6fa, 0, 11, -9, 'head'], ...eyes(12.6, -8.1, 1.7),
    [0.8, 5, 0.8, 0xffd23f, 0, 16.5, -7.5, 'head'], [1.2, 6, 2, 0xff7ad9, 0, 12, -4, 'head'], [1.2, 4, 2, 0x3fb8ff, 0, 10, -2.5],
    [1.5, 6, 2, 0xb06bff, 0, 8, 6, 'tail']] },
  phoenix: { name: 'Blaze', rarity: 'legendary', fly: true, glow: 0xffb52e, boxes: [
    [4, 4, 7, 0xff8a2a, 0, 6, 0], [3, 2, 5, 0xffd23f, 0, 4.5, -0.5],
    [3.6, 3.6, 3.6, 0xff8a2a, 0, 9, -3.6, 'head'], [1.2, 1, 1.6, 0xffd23f, 0, 8.4, -6, 'head'], ...eyes(9.6, -5.5, 1),
    [1, 3, 1, 0xff4b4b, 0, 12, -3, 'head'],
    [7, 0.6, 4.5, 0xff6b2a, -5, 7.5, 0, 'wingL'], [7, 0.6, 4.5, 0xff6b2a, 5, 7.5, 0, 'wingR'],
    [3, 0.6, 7, 0xffd23f, 0, 6, 6.5, 'tail']] },
  dino: { name: 'Rexy', rarity: 'legendary', boxes: [
    [5, 5.5, 7, 0x4fbf4a, 0, 7, 0], [3.4, 4, 0.5, 0xffd27a, 0, 6.5, -3.6],
    [2, 4.5, 2.5, 0x3e9a32, -2, 2.3, 0.5, 'legFL'], [2, 4.5, 2.5, 0x3e9a32, 2, 2.3, 0.5, 'legFR'],
    [1, 2, 1, 0x3e9a32, -2.6, 7, -3.4], [1, 2, 1, 0x3e9a32, 2.6, 7, -3.4],
    [5, 4.5, 6.5, 0x4fbf4a, 0, 11.5, -4, 'head'], [4.8, 1, 4, 0xffffff, 0, 9.5, -5.5, 'head'], ...eyes(12.5, -7.3, 1.6),
    [1.2, 1.2, 1, 0xff8a2a, 0, 14.3, -1, 'head'], [1.2, 1.2, 1, 0xff8a2a, 0, 10, 2.5],
    [3, 3, 7, 0x4fbf4a, 0, 6, 6.5, 'tail'], [1.6, 1.6, 4, 0x4fbf4a, 0, 5.5, 11, 'tail']] },
  spirit: { name: 'Nova', rarity: 'mythic', fly: true, glow: 0xff9af0, boxes: [
    [5, 5, 5, 0xffc8f4, 0, 6, 0], [3, 3, 3, 0xffffff, 0, 6, 0], ...eyes(6.5, -2.6, 1.2, 0x5a2aa0),
    [6, 0.5, 3, 0xb8a0ff, -4.5, 7, 0, 'wingL'], [6, 0.5, 3, 0xb8a0ff, 4.5, 7, 0, 'wingR'],
    [1, 1, 1, 0xfff3a0, 0, 10, 0, 'head'], [0.6, 0.6, 0.6, 0x9ff0ff, 1.5, 11, 0, 'head'], [0.6, 0.6, 0.6, 0xff9af0, -1.5, 11, 0, 'head']] },
  golem: { name: 'Pebble', rarity: 'mythic', boxes: [
    [8, 7, 6, 0x9aa0aa, 0, 8, 0], [2.6, 7, 2.6, 0x8a909a, -5.3, 7, 0, 'legFL'], [2.6, 7, 2.6, 0x8a909a, 5.3, 7, 0, 'legFR'],
    [2.6, 4, 2.6, 0x7a808a, -2, 2, 0, 'legBL'], [2.6, 4, 2.6, 0x7a808a, 2, 2, 0, 'legBR'],
    [5, 4.5, 5, 0x9aa0aa, 0, 13.5, -0.5, 'head'], [1.2, 1.2, 0.4, 0x3fe0ff, -1.3, 14, -3.1, 'head'], [1.2, 1.2, 0.4, 0x3fe0ff, 1.3, 14, -3.1, 'head'],
    [1.5, 1.5, 1.5, 0x5bd23c, -2, 15.5, 1, 'head'], [3, 1, 2, 0x5bd23c, 1, 11.6, -3]] },
};

// Golden variant: every color shifted toward gold (made by fusing 3 of a pet).
function goldify(c) {
  const col = new THREE.Color(c);
  return col.lerp(new THREE.Color(0xffd23f), 0.55).getHex();
}

// Uses the Blender model (assets/models/<kind>.glb) once preloadModels()
// has run; otherwise the box-built fallback.
export function createPetModel(kind, opts = {}) {
  const def = PETS[kind];
  const scene = def && getModel(kind, opts);
  if (scene) return wrapModel(scene, def, opts);
  return buildCreature(def, opts);
}

const PART_NAMES = ['head', 'jaw', 'tail', 'wingL', 'wingR', 'legFL', 'legFR', 'legBL', 'legBR', 'armL', 'armR', 'pinchL', 'pinchR'];

function blobShadow(r) {
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(r, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.22, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  return shadow;
}

// Wraps a loaded glTF creature in the same interface as buildCreature.
// k = size relative to a pet (drives hop/hover heights), shadowR in blocks.
export function wrapModel(scene, def, { golden = false, scale = 1, k = 1, shadowR = 0.3, flags = def } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.add(scene);
  const parts = {};
  for (const n of PART_NAMES) { const o = scene.getObjectByName(n); if (o) parts[n] = o; }
  if (def?.glow || golden) {
    const glow = glowSprite(golden ? 0xffd23f : def.glow, 1.1 * k);
    glow.position.y = 0.4 * k;
    glow.material.opacity = 0.4;
    body.add(glow);
  }
  const shadow = blobShadow(shadowR);
  root.add(shadow);
  root.userData.shadow = shadow;
  root.scale.setScalar(scale);
  return { root, def, body, parts, update: animator(flags ?? {}, body, parts, shadow, k) };
}

// Idle/walk animation shared by box and glTF creatures.
function animator(def, body, parts, shadow, k) {
  let t = Math.random() * 10;
  let stride = 0;
  return (dt, speed = 0) => {
    t += dt;
    const moving = Math.min(1, speed / 3);
    stride += dt * (6 + speed * 2) * moving / Math.sqrt(k);
    if (def.fly) {
      body.position.y = (def.flyHeight ?? 0.45) * k + Math.sin(t * 2.6) * 0.08 * k;
      shadow.scale.setScalar(0.7);
    } else if (def.hop) {
      const hop = (Math.abs(Math.sin(stride * 0.9)) * 0.22 * moving + Math.abs(Math.sin(t * 2)) * 0.03 * (1 - moving)) * k;
      body.position.y = hop;
      if (def.squish) body.scale.set(1 + hop * 0.6, 1 - hop * 0.8, 1 + hop * 0.6);
    } else {
      body.position.y = Math.abs(Math.sin(stride)) * 0.03 * k;
    }
    if (def.waddle) body.rotation.z = Math.sin(stride) * 0.15 * moving;
    // def.flap: a ground bird that now and then beats its wings (more often while
    // walking). Negative values lift folded wings out from the body.
    const burst = def.flap ? Math.max(0, Math.sin(t * 0.8)) ** 6 * 0.9 + moving * 0.25 : 0;
    const flap = def.fly ? Math.sin(t * 14) * 0.6 : burst > 0.05 ? -(0.5 + 0.5 * Math.sin(t * 16)) * burst * 1.1 : Math.sin(t * 3) * 0.12;
    if (parts.wingL) parts.wingL.rotation.z = -flap;
    if (parts.wingR) parts.wingR.rotation.z = flap;
    if (parts.tail) parts.tail.rotation.y = Math.sin(t * (moving ? 12 : 5)) * 0.4;
    if (parts.head) parts.head.rotation.x = Math.sin(t * 1.7) * 0.06;
    const ls = Math.sin(stride) * 0.7 * moving;
    if (parts.legFL) parts.legFL.rotation.x = ls;
    if (parts.legBR) parts.legBR.rotation.x = ls;
    if (parts.legFR) parts.legFR.rotation.x = -ls;
    if (parts.legBL) parts.legBL.rotation.x = -ls;
    // Arms: zombies and mummies reach forward, archers aim (right arm out,
    // left drawing), others swing with the stride. Models face -z, so a
    // positive x rotation swings a hanging arm forward.
    if (parts.armL || parts.armR) {
      const atk = body.userData.attack ?? 0;
      if (def.aimArms) {
        const sway = Math.sin(t * 1.6) * 0.04;
        if (parts.armR) parts.armR.rotation.x = 1.45 + sway - atk * 0.15;
        if (parts.armL) { parts.armL.rotation.x = 1.25 + sway + atk * 0.2; parts.armL.rotation.z = -0.45; }
      } else {
        const reach = def.reachArms ? 1.35 + Math.sin(t * 2) * 0.06 : 0;
        const swingAmt = def.reachArms ? 0.15 : 0.6;
        const hit = def.reachArms ? -atk * 0.6 : atk * 1.2;
        if (parts.armL) parts.armL.rotation.x = reach - ls * swingAmt + hit;
        if (parts.armR) parts.armR.rotation.x = reach + ls * swingAmt + hit;
      }
    }
    // Claw fingers (crab): snip open and shut, wide open when attacking.
    const snip = (ph) => 0.12 + Math.max(0, Math.sin(t * 2.4 + ph)) * 0.45 + (body.userData.attack ?? 0) * 0.5;
    if (parts.pinchL) parts.pinchL.rotation.x = snip(0);
    if (parts.pinchR) parts.pinchR.rotation.x = snip(1.3);
    // Jaw: idle chomp, wide open when attacking or roaring.
    if (parts.jaw) parts.jaw.rotation.x = 0.08 + Math.max(0, Math.sin(t * 1.3)) * 0.12 + (body.userData.attack ?? 0) * 0.7;
    if (body.userData.attack) body.userData.attack = Math.max(0, body.userData.attack - dt * 3);
  };
}

// Builds any box creature (pets, dinosaurs). unit = size of one box unit in blocks.
export function buildCreature(def, { golden = false, scale = 1, unit = 1 / 16, tint = null } = {}) {
  const U = unit;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const parts = {};
  const partGroup = (name, pivot) => {
    if (!parts[name]) {
      const g = new THREE.Group();
      g.position.set(...pivot);
      body.add(g);
      parts[name] = g;
    }
    return parts[name];
  };
  if (!def) return { root, update() {} };
  // Pivot points: head at its lowest box's back, legs at the top, wings at the body side, tail at its front end.
  const pivots = {};
  for (const [w, h, d, , x, y, z, part] of def.boxes) {
    if (!part) continue;
    const p = pivots[part] ?? (pivots[part] = { minY: Infinity, maxY: -Infinity, x: 0, z: 0, n: 0, minZ: Infinity, minX: Infinity, maxX: -Infinity });
    p.minY = Math.min(p.minY, y - h / 2); p.maxY = Math.max(p.maxY, y + h / 2);
    p.minZ = Math.min(p.minZ, z - d / 2); p.x += x; p.z += z; p.n++;
    p.minX = Math.min(p.minX, x - w / 2); p.maxX = Math.max(p.maxX, x + w / 2);
  }
  const pivotOf = (part) => {
    const p = pivots[part];
    const cx = p.x / p.n, cz = p.z / p.n;
    if (part.startsWith('leg')) return [cx, p.maxY, cz];
    if (part === 'head') return [cx, p.minY, cz + 1];
    if (part === 'tail') return [cx, (p.minY + p.maxY) / 2, p.minZ];
    if (part === 'wingL') return [p.maxX, (p.minY + p.maxY) / 2, cz];
    if (part === 'wingR') return [p.minX, (p.minY + p.maxY) / 2, cz];
    return [cx, p.minY, cz];
  };
  for (const [w, h, d, color, x, y, z, part] of def.boxes) {
    const c = golden ? goldify(color) : tint ? new THREE.Color(color).lerp(new THREE.Color(tint), 0.5).getHex() : color;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * U, h * U, d * U), lambert(c, def.glow ? 0.25 : golden ? 0.15 : 0));
    if (part) {
      const g = partGroup(part, pivotOf(part).map((v) => v * U));
      m.position.set(x * U - g.position.x, y * U - g.position.y, z * U - g.position.z);
      g.add(m);
    } else {
      m.position.set(x * U, y * U, z * U);
      body.add(m);
    }
  }
  if (def.glow || golden) {
    const glow = glowSprite(golden ? 0xffd23f : def.glow, 1.1 * unit * 16);
    glow.position.y = 0.4 * unit * 16;
    glow.material.opacity = 0.45;
    body.add(glow);
  }
  const shadow = blobShadow(0.28 * unit * 16);
  root.add(shadow);
  root.userData.shadow = shadow;
  root.scale.setScalar(scale);
  return { root, def, body, parts, update: animator(def, body, parts, shadow, unit * 16) };
}

// Keeps a pet trotting along behind its owner (owner: { x, y, z, yaw }).
// With a world it is a real little body (same collision as players): it
// walks, steps up, jumps small ledges, swims and falls, so it never goes
// through walls or floors. When it can't see its owner or keeps bumping into
// something it paths around (nav.js); if there's no way (ladders, a closed
// door, the owner teleported) it pops back next to them.
const PET_TICK = 1 / 20;
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

// Collision size from the pet's boxes (1/16 units); kept small so pets fit
// through doors and between furniture.
function petSize(def) {
  let mx = 2, mz = 2, top = 6;
  for (const [w, h, d, , x, y, z] of def?.boxes ?? []) { mx = Math.max(mx, Math.abs(x) + w / 2); mz = Math.max(mz, Math.abs(z) + d / 2); top = Math.max(top, y + h / 2); }
  const hw = Math.min(0.32, Math.max(0.16, Math.max(mx, mz * 0.5) / 16));
  return { hw, h: Math.min(0.95, Math.max(0.3, top / 16)) };
}

export class PetFollower {
  constructor(scene, kind, opts = {}) {
    this.model = createPetModel(kind, opts);
    this.scene = scene;
    scene.add(this.model.root);
    this.def = PETS[kind] ?? {};
    this.fly = !!this.def.fly;
    this.pos = null;           // rendered position
    this.yaw = 0;
    this.side = opts.side ?? 1;
    const { hw, h } = petSize(this.def);
    this.dims = { hw, h: this.fly ? h + 0.45 : h, step: 0.6, jumpH: 1.2 };
    this.body = null;
    this.input = { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0 };
    this.acc = 0;
    this.t = 0;
    this.path = null;
    this.node = 0;
    this.blocked = 0;
    this.unseen = 0;
    this.repathAt = 0;
    this.lost = 0;
    this.prog = { t: 0, d: Infinity, n: 0 };
    this.speed = 0;
  }

  update(dt, owner, world) {
    if (!world) return this.simple(dt, owner);
    if (!this.body) this.place(world, owner);
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= PET_TICK) { this.acc -= PET_TICK; this.step(world, owner); }
    const p = this.body.lerp(this.acc / PET_TICK);
    this.pos = p;
    // Face where we're going; idle: the same way as the owner.
    const v = this.body.vel;
    const sp = Math.hypot(v.x, v.z);
    const want = sp > 0.02 ? yawTo(v.x, v.z) : owner.yaw;
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * (sp > 0.02 ? 12 : 2));
    this.model.root.position.set(p.x, p.y, p.z);
    this.model.root.rotation.y = this.yaw;
    this.model.update(dt, sp * 20);
  }

  // A free spot next to the owner (behind them if possible) that they can
  // see: on their level first, else on the ground below them (owner jumping,
  // flying or on a ladder). Flying pets may take the owner's own airspace.
  // null when there's no ground anywhere near (over the void, flying high).
  spotNear(world, o) {
    const fx = Math.floor(o.x), fy = Math.floor(o.y + 0.01), fz = Math.floor(o.z);
    const bx = o.x + Math.sin(o.yaw) * 1.1 + Math.cos(o.yaw) * 0.6 * this.side, bz = o.z + Math.cos(o.yaw) * 1.1 - Math.sin(o.yaw) * 0.6 * this.side;
    let best = null, bd = Infinity;
    const eyeY = o.y + Math.min(1.2, this.dims.h + 0.6);
    for (let dy = 1; dy >= -10; dy--) {
      if (dy < -1 && best) break;          // a spot on the owner's level wins
      for (let dz = -2; dz <= 2; dz++)
        for (let dx = -2; dx <= 2; dx++) {
          const x = fx + dx, z = fz + dz;
          const s = nodeFloor(world, x, fy + dy, z, this.dims);
          if (Number.isNaN(s)) continue;
          const d = Math.hypot(x + 0.5 - bx, z + 0.5 - bz) + Math.abs(dy) * 0.6;
          if (d >= bd) continue;
          if (!canSee(world, o.x, eyeY, o.z, x + 0.5, s + 0.3, z + 0.5)) continue;
          bd = d; best = { x: x + 0.5, y: s, z: z + 0.5 };
        }
    }
    if (best) return best;
    // A flier (or a pet smaller than a player) fits where the owner stands.
    const hw = this.dims.hw;
    if (boxFree(world, o.x - hw, o.y + 0.01, o.z - hw, o.x + hw, o.y + this.dims.h, o.z + hw)) {
      if (this.fly) return { x: o.x, y: o.y, z: o.z };
      for (let y = Math.floor(o.y + 0.01); y >= Math.floor(o.y) - 10; y--) {
        const s = nodeFloor(world, Math.floor(o.x), y, Math.floor(o.z), this.dims);
        if (!Number.isNaN(s)) return { x: o.x, y: s, z: o.z, under: true };
      }
    }
    return null;
  }

  // Pop over to the owner. Returns false (and stays put) when there's no
  // place for it near them; the very first placement then hovers by the owner
  // until there is ground to stand on.
  place(world, owner, why = 'start') {
    const s = this.spotNear(world, owner);
    const first = !this.body;
    if (first) this.body = new Body(this.dims.hw * 2, this.dims.h);
    this.waitT = 0;
    if (!s) {
      if (!first) { this.waitT = this.t + 10; return false; }
      this.body.teleport(owner.x, owner.y, owner.z);
      this.body.flying = true;
      this.hover = true;
    } else {
      this.body.teleport(s.x, s.y, s.z);
      this.body.flying = this.fly;
      this.hover = false;
    }
    this.why = why;
    this.path = null;
    this.blocked = this.unseen = this.farT = 0;
    this.prog = { t: this.t, d: Infinity, n: 0, x: undefined, y: 0, z: 0 };
    return true;
  }

  step(world, owner) {
    this.t++;
    const b = this.body, p = b.pos, inp = this.input;
    const dOwner = Math.hypot(owner.x - p.x, owner.z - p.z), dyOwner = owner.y - p.y;
    // Inside a block (one was placed on it, or the world changed): out at once,
    // next to the owner or else the nearest free spot right here.
    if (bodyOverlap(world, b)) {
      if (!this.place(world, owner, 'inside')) {
        const s = findSpot(world, p.x, p.y, p.z, this.dims, 4);
        if (s) { b.teleport(s.x, s.y, s.z); b.flying = this.fly || this.hover; }
      }
      return;
    }
    // Hovering (placed while the owner was over the void): land when we can.
    if (this.hover && this.t % 10 === 0) this.place(world, owner, 'land');
    // Far away: a teleport/respawn (very far) pops over at once; otherwise
    // give it 1.5 s to catch up (owner up a ladder, around a corner).
    this.farT = dOwner > 14 || Math.abs(dyOwner) > 7 ? (this.farT ?? 0) + 1 : 0;
    if ((this.farT > 30 || dOwner > 26 || Math.abs(dyOwner) > 14) && this.t >= (this.waitT ?? 0)) { if (this.place(world, owner, 'far')) return; }
    const sees = canSee(world, p.x, p.y + this.dims.h * 0.6, p.z, owner.x, owner.y + 1.2, owner.z);
    this.unseen = sees ? 0 : this.unseen + 1;
    let tx = owner.x + Math.cos(owner.yaw) * 0.9 * this.side + Math.sin(owner.yaw) * 0.9;
    let tz = owner.z - Math.sin(owner.yaw) * 0.9 * this.side + Math.cos(owner.yaw) * 0.9;
    let ty = owner.y;
    // Can't see the owner or stuck on a wall: find a way around.
    if ((this.unseen > 6 || this.blocked > 8) && this.t >= this.repathAt && dOwner > 1.5) {
      this.repathAt = this.t + 16;
      this.path = findPath(world, p, owner, { maxNodes: 350, near: 1.5, maxDrop: 4, parkour: false, ...this.dims });
      this.node = 0;
      // Climbing a ladder: walkers do it like players (press into the wall);
      // swimming up a deep shaft or anything else odd: just pop over.
      if (!this.path || this.path.some((n) => n[3] === 'climb' && n[1] > p.y && !BLOCKS[world.get(n[0], n[1], n[2])]?.climbable && !BLOCKS[world.get(n[0], n[1] - 1, n[2])]?.climbable)) {
        // No way there: pop over to the owner.
        if (++this.lost >= (this.path ? 1 : 2)) { this.lost = 0; if (this.place(world, owner, 'lost')) return; }
        this.path = null;
      } else this.lost = 0;
    }
    let pathMove = null;
    if (this.path) {
      // Plain level walking nodes are passed through loosely (0.6) so the pet
      // keeps running instead of braking at every cell; ladders, ledges and
      // gaps need the centre (0.35).
      const loose = (n, nx) => nx && n[3] === 'walk' && nx[3] === 'walk' && Math.abs((n[4] ?? n[1]) - (nx[4] ?? nx[1])) < 0.05;
      let n = this.path[this.node];
      while (n && Math.hypot(n[0] + 0.5 - p.x, n[2] + 0.5 - p.z) < (loose(n, this.path[this.node + 1]) ? 0.6 : 0.35) && Math.abs((n[4] ?? n[1]) - p.y) < 0.8) n = this.path[++this.node];
      // Owner in plain sight: drop the route (fliers go straight, walkers once close).
      if (!n || (sees && Math.abs(dyOwner) < 1.5 && (dOwner < 2.5 || (this.fly && this.blocked === 0)))) this.path = null;
      else { tx = n[0] + 0.5; tz = n[2] + 0.5; ty = n[4] ?? n[1]; pathMove = n[3]; this.pathMid = this.node < this.path.length - 1 && (this.fly || loose(n, this.path[this.node + 1])); }
    }
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    inp.forward = 0; inp.strafe = 0; inp.jump = false; inp.sneak = false; inp.sprint = false;
    const close = this.path ? 0.12 : 0.35;
    const flying = this.fly || this.hover;
    if (d > close) {
      inp.yaw = yawTo(dx, dz);
      // Mid-route: full speed (no braking at each node); near the last
      // target: ease in.
      const mid = this.path && this.pathMid;
      inp.forward = mid ? 1 : flying ? Math.min(1, d / 2.5) : d > 1 ? 1 : Math.max(0.35, d);
      // Fliers sprint (double thrust) to catch up with a running owner.
      inp.sprint = flying ? dOwner > 6 : d > 2.2 || (mid && dOwner > 3);
    }
    // On a ladder with the route (or the owner) above: keep pushing into the
    // wall it hangs on until we're up, like a player climbing.
    if (!this.fly && !this.hover) {
      const lid = world.get(Math.floor(p.x), Math.floor(p.y + 0.1), Math.floor(p.z));
      const up = pathMove === 'climb' ? ty > p.y - 0.1 : (this.path ? ty : owner.y) > p.y + 0.5;
      if (up && BLOCKS[lid]?.climbable && (d < 0.6 || pathMove !== 'climb')) {
        const f = lid >= B.LADDER && lid < B.LADDER + 4 ? LADDER_FACINGS[lid - B.LADDER] : null;
        if (f) {
          inp.yaw = yawTo(-f[0], -f[2]); inp.forward = 1; inp.sprint = false;
          // Stay centred on the rungs (fits through a hatch above).
          const cx = Math.floor(p.x) + 0.5 - p.x, cz = Math.floor(p.z) + 0.5 - p.z, side = cx * Math.cos(inp.yaw) - cz * Math.sin(inp.yaw);
          inp.strafe = Math.abs(side) > 0.04 ? Math.max(-1, Math.min(1, side * 6)) : 0;
        }
      }
    }
    let speedMul = d > 4 || dOwner > 5 ? 1.35 : 1.1;
    if (flying) {
      b.flying = true;
      const wantY = this.path ? ty + 0.35 : owner.y + 0.9;
      inp.jump = p.y < wantY - 0.25;
      inp.sneak = p.y > wantY + 0.25;
      speedMul = 1;
    } else {
      if (b.collidedH && b.onGround && inp.forward > 0) inp.jump = true;
      if (b.inWater) inp.jump = true;
      if (pathMove === 'up' && b.onGround && d < 1.4) inp.jump = true;
    }
    b.tick(world, inp, speedMul, 0);
    this.blocked = b.collidedH && inp.forward > 0 ? this.blocked + 1 : Math.max(0, this.blocked - 1);
    // Stalled for 3 seconds: hardly moving while the owner is away (wedged
    // somewhere, walking into a wall), or falling further and further behind
    // a far owner: pop back. Trotting along behind a running owner at a
    // steady distance is fine and doesn't count.
    if (this.t - this.prog.t >= 20) {
      const dd = Math.hypot(owner.x - p.x, owner.z - p.z) + Math.abs(owner.y - p.y);
      const moved = this.prog.x === undefined ? 1 : Math.hypot(p.x - this.prog.x, p.z - this.prog.z) + Math.abs(p.y - this.prog.y);
      const wedged = dd > 3 && moved < 0.6;
      const losing = dd > 10 && dd > this.prog.d + 0.3;
      this.prog.n = wedged ? this.prog.n + 1 : losing ? this.prog.n + 0.75 : 0;
      this.prog.d = dd; this.prog.t = this.t; this.prog.x = p.x; this.prog.y = p.y; this.prog.z = p.z;
      if (this.prog.n >= 3 && this.t >= (this.waitT ?? 0)) this.place(world, owner, 'stall');
    }
  }

  // No world (menus): glide along behind the owner.
  simple(dt, owner) {
    const want = {
      x: owner.x + Math.cos(owner.yaw) * 0.9 * this.side + Math.sin(owner.yaw) * 0.9,
      z: owner.z - Math.sin(owner.yaw) * 0.9 * this.side + Math.cos(owner.yaw) * 0.9,
      y: owner.y,
    };
    if (!this.pos || Math.hypot(want.x - this.pos.x, want.z - this.pos.z) > 12 || Math.abs(want.y - this.pos.y) > 8) this.pos = { ...want };
    const dx = want.x - this.pos.x, dz = want.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    let speed = 0;
    if (d > 0.25) {
      const k = Math.min(1, dt * (2 + d * 1.5));
      this.pos.x += dx * k; this.pos.z += dz * k;
      speed = (d * k) / Math.max(dt, 1e-3);
      this.yaw = Math.atan2(-dx, -dz);
    } else {
      let dy = owner.yaw - this.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.yaw += dy * Math.min(1, dt * 2);
    }
    this.pos.y += (want.y - this.pos.y) * Math.min(1, dt * 10);
    this.model.root.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.model.root.rotation.y = this.yaw;
    this.model.update(dt, speed);
  }

  dispose() { this.scene.remove(this.model.root); }
}
