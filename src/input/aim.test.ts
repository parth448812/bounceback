import { describe, expect, it, vi } from 'vitest';
import { AIM_TABLE, createRun, type Run } from '../core/index';
import { AimController } from './aim';

const run = (): Run => createRun({ mode: { kind: 'endless' }, seed: 1, ability: 'powerShot' });

describe('aim controller (Tech Spec §7.3)', () => {
  it('INP-10 AimNudge turns the current aim by deg (positive = right), keeps it valid, and fires it', () => {
    const aim = new AimController();
    aim.handle({ t: 'AimNudge', deg: 10 });
    const d = aim.current();
    expect(d?.x).toBeCloseTo(Math.sin((10 * Math.PI) / 180), 12);
    expect(d?.y).toBeCloseTo(-Math.cos((10 * Math.PI) / 180), 12);
    aim.handle({ t: 'AimNudge', deg: -0.1 });
    expect(
      Math.atan2(aim.current()?.x ?? 0, -(aim.current()?.y ?? 0)) * (180 / Math.PI),
    ).toBeCloseTo(9.9, 9);
    // From a pointer aim too; clamps at the 8° limits instead of going invalid.
    aim.handle({ t: 'AimSet', dir: { x: -100, y: -100 } });
    aim.handle({ t: 'AimNudge', deg: -80 });
    expect(aim.current()).toEqual(AIM_TABLE[AIM_TABLE.length - 1]);
    aim.handle({ t: 'AimNudge', deg: 500 });
    expect(aim.current()).toEqual(AIM_TABLE[0]);
    const r = run();
    const spy = vi.spyOn(r, 'fire');
    expect(aim.fire(r)).toBe(true);
    expect(spy).toHaveBeenCalledWith(AIM_TABLE[0]);
  });

  it('INP-01 aimIndex defaults to 164 and clamps to [0, 328]', () => {
    const aim = new AimController();
    expect(aim.aimIndex).toBe(164);
    expect(aim.current()).toEqual({ x: 0, y: -1 });
    aim.handle({ t: 'AimStep', n: 1000 });
    expect(aim.aimIndex).toBe(328);
    aim.handle({ t: 'AimStep', n: -1 });
    expect(aim.aimIndex).toBe(327);
    aim.handle({ t: 'AimStep', n: -5000 });
    expect(aim.aimIndex).toBe(0);
  });

  it('INP-01 step input fires exactly AIM_TABLE[aimIndex]', () => {
    const r = run();
    const spy = vi.spyOn(r, 'fire');
    const aim = new AimController();
    aim.handle({ t: 'AimStep', n: 7 });
    expect(aim.fire(r)).toBe(true);
    expect(spy).toHaveBeenCalledWith(AIM_TABLE[171]);
    expect(r.state.phase).toBe('RESOLVING');
  });

  it('INP-02 the last device type wins', () => {
    const aim = new AimController();
    const free = { x: 120, y: -300 };
    aim.handle({ t: 'AimSet', dir: free });
    expect(aim.current()).toEqual(free);
    aim.handle({ t: 'AimStep', n: 1 });
    const stepped = aim.current();
    expect(AIM_TABLE).toContain(stepped);
    expect(stepped).toBe(AIM_TABLE[aim.aimIndex]);
    aim.handle({ t: 'AimSet', dir: free });
    expect(aim.current()).toEqual(free);
  });

  it('INP-02 switching from pointer to steps starts from the nearest table entry', () => {
    const aim = new AimController();
    aim.handle({ t: 'AimSet', dir: { x: -1, y: -1 } }); // 135°
    aim.handle({ t: 'AimStep', n: 0 });
    expect(aim.aimIndex).toBe(254);
  });

  it('INP-03 an invalid pointer aim or a drag below the launch line never fires', () => {
    const r = run();
    const spy = vi.spyOn(r, 'fire');
    const aim = new AimController();
    for (const dir of [
      { x: 1, y: 0 },
      { x: 10, y: -1 },
      { x: 0, y: 50 },
      { x: 0, y: 0 },
    ]) {
      aim.handle({ t: 'AimSet', dir });
      expect(aim.current()).toBeNull();
      expect(aim.fire(r)).toBe(false);
    }
    aim.handle({ t: 'AimSet', dir: { x: 0, y: -10 } });
    aim.handle({ t: 'AimCancel' });
    expect(aim.current()).toBeNull();
    expect(aim.fire(r)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    expect(r.state.phase).toBe('AIMING');
  });

  it('INP-03 the guide comes from run.aimPreview with the chosen mode', () => {
    const r = run();
    const aim = new AimController();
    expect(aim.preview(r, 'short')).toEqual(r.aimPreview({ x: 0, y: -1 }, 'short'));
    aim.handle({ t: 'AimSet', dir: { x: 1, y: 0 } });
    expect(aim.preview(r, 'long')).toBeNull();
  });

  it('INP-12 degrees(): 90 straight up, under 90 aimed right, over 90 aimed left, null without an aim', () => {
    const aim = new AimController();
    expect(aim.degrees()).toBeCloseTo(90, 6);
    aim.handle({ t: 'AimNudge', deg: 12.5 });
    expect(aim.degrees()).toBeCloseTo(77.5, 6);
    aim.handle({ t: 'AimSet', dir: { x: -1, y: -1 } });
    expect(aim.degrees()).toBeCloseTo(135, 6);
    aim.handle({ t: 'AimSet', dir: { x: 1, y: 1 } }); // pointing down: not a valid aim
    expect(aim.degrees()).toBeNull();
  });
});
