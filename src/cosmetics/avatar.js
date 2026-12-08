// A dressed-up player: PlayerModel + hat + cape, used by the hub, by
// every player and bot in game, and by the shop previews.
import { PlayerModel } from '../engine/render/models.js';
import { createBack, createCape, createFace, createHat } from './hats.js';
import { createBoots, createHands, createShoulder } from './accessories.js';

export function createAvatar({ name = '', look = null, color = null, team = -1, hat = null, cape = null, face = null, back = null, shoulder = null, hands = null, boots = null, showName = true, nameColor = null } = {}) {
  const model = new PlayerModel({ team, name, look, color, showName, nameColor });
  const h = hat ? createHat(hat) : null;
  if (h) model.head.add(h);
  const c = cape ? createCape(cape) : null;
  if (c) model.torso.add(c);
  const f = face ? createFace(face) : null;
  if (f) model.head.add(f);
  const bk = back ? createBack(back) : null;
  if (bk) model.torso.add(bk);
  // Shoulder buddies ride the torso (pads ride the arms); hand and boot
  // pieces go on both arms / legs.
  const sh = shoulder ? createShoulder(shoulder) : null;
  if (sh) { model.torso.add(sh.torso); model.armR.add(sh.armR); model.armL.add(sh.armL); }
  const hd = hands ? createHands(hands) : null;
  if (hd) { model.armR.add(hd[0]); model.armL.add(hd[1]); }
  const bt = boots ? createBoots(boots) : null;
  if (bt) { model.legR.add(bt[0]); model.legL.add(bt[1]); }
  let acT = Math.random() * 6;
  if (h && model.label) model.label.sprite.position.y = 2.6;
  model.hatObj = h;
  model.backObj = bk;
  model.capeObj = c;
  model.shoulderObj = sh; model.handObjs = hd; model.bootObjs = bt;
  const animate = model.animate.bind(model);
  // Same signature as PlayerModel.animate, plus cape sway and hat spin.
  model.animate = (dt, opts = {}) => {
    animate(dt, opts);
    h?.userData.update?.(dt);
    if (sh || hd || bt) {
      acT += dt;
      const sp = opts.speed ?? 0, air = !!(opts.falling || opts.flying);
      sh?.tick?.(acT, sp, air); hd?.[0].userData.tick?.(acT, sp, air); bt?.[0].userData.tick?.(acT, sp, air);
    }
    bk?.userData.update?.(dt, opts.speed ?? 0, !!(opts.falling || opts.flying));
    if (c) {
      const speed = opts.speed ?? 0;
      // Models face -z, so a NEGATIVE x rotation lifts the cape away from the
      // back (positive swung it through the body). Calm: lifts at most ~35
      // degrees, eases slowly, and only a small flutter on top.
      const target = 0.1 + Math.min(0.5, speed * 0.07) + (opts.falling ? 0.12 : 0);
      c.userData.sway += (target - c.userData.sway) * Math.min(1, dt * 2.5);
      c.rotation.x = -(c.userData.sway + Math.sin(model.age * 0.12) * 0.025 * (1 + Math.min(speed, 6) * 0.15)) - (opts.sneaking ? 0.35 : 0);   // crouching: the body leans forward, so lift the cape off the back (positive tucked it into the body)
    }
  };
  return model;
}
