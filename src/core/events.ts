// Event buffer (Tech Spec §2.3): fixed capacity, recycled objects, cosmetic-first overflow.
import { EVENT_CAPACITY } from './balance';
import type {
  AbilityId,
  BlockType,
  BounceSurface,
  DestroyCause,
  GameEvent,
  LoseReason,
  PickupType,
  Placement,
} from './types';

type Key = GameEvent['t'] | 'ballBouncedE';
type Ev<T extends GameEvent['t']> = Extract<GameEvent, { t: T }>;
type Pool = Partial<Record<Key, GameEvent>>;

export class EventBuffer {
  /** Ring storage: logical entry i lives at physical slot (head + i) % capacity. */
  private readonly queue: GameEvent[] = [];
  private readonly cosmetic: boolean[] = [];
  /** One lazily created object per (physical slot, event shape); never freed. */
  private readonly pools: Pool[] = [];
  private head = 0;
  private count = 0;
  /** Cosmetic entries currently held. */
  private nCosmetic = 0;
  /** Events lost to a full buffer since it was created (nobody drained it in time). */
  dropped = 0;

  constructor(private readonly capacity: number = EVENT_CAPACITY) {}

  drain(out: GameEvent[]): number {
    out.length = 0;
    const n = this.count;
    for (let i = 0; i < n; i++) out.push(this.queue[this.phys(i)] as GameEvent);
    this.head = 0;
    this.count = 0;
    this.nCosmetic = 0;
    return n;
  }

  private phys(i: number): number {
    const p = this.head + i;
    return p >= this.capacity ? p - this.capacity : p;
  }

  /**
   * Physical slot for a new event, or -1 if it must be dropped. Full: a new cosmetic event is
   * dropped; a gameplay event evicts the oldest cosmetic one, or, with none left (an undrained
   * buffer), the oldest event (Tech Spec §2.3). The buffer never grows past its capacity.
   */
  private slot(isCosmetic: boolean): number {
    if (this.count >= this.capacity) {
      this.dropped++;
      if (isCosmetic) return -1;
      if (this.nCosmetic > 0) this.evictOldestCosmetic();
      else {
        this.head = this.phys(1);
        this.count--;
      }
    }
    const p = this.phys(this.count++);
    if (isCosmetic) this.nCosmetic++;
    this.cosmetic[p] = isCosmetic;
    while (this.pools.length <= p) this.pools.push({});
    return p;
  }

  /** Remove the oldest cosmetic entry, keeping order; its pool moves along so objects stay owned once. */
  private evictOldestCosmetic(): void {
    let j = 0;
    while (this.cosmetic[this.phys(j)] !== true) j++;
    const pj = this.phys(j);
    const pool = this.pools[pj] as Pool;
    for (let k = j; k < this.count - 1; k++) {
      const a = this.phys(k);
      const b = this.phys(k + 1);
      this.queue[a] = this.queue[b] as GameEvent;
      this.cosmetic[a] = this.cosmetic[b] === true;
      this.pools[a] = this.pools[b] as Pool;
    }
    this.pools[this.phys(this.count - 1)] = pool;
    this.count--;
    this.nCosmetic--;
  }

  private put<E extends GameEvent>(i: number, key: Key, make: () => E): E {
    const pool = this.pools[i] as Pool;
    let e = pool[key] as E | undefined;
    if (e === undefined) {
      e = make();
      pool[key] = e;
    }
    this.queue[i] = e;
    return e;
  }

  ballLaunched(ballId: number): void {
    const i = this.slot(false);
    const e = this.put(i, 'ballLaunched', (): Ev<'ballLaunched'> => ({
      t: 'ballLaunched',
      ballId: 0,
    }));
    e.ballId = ballId;
  }

  /** `entityId < 0` means none (walls, ceiling). */
  ballBounced(
    ballId: number,
    surface: BounceSurface,
    x: number,
    y: number,
    entityId: number,
  ): void {
    const i = this.slot(true);
    if (i < 0) return;
    if (entityId < 0) {
      const e = this.put(i, 'ballBounced', (): Ev<'ballBounced'> => ({
        t: 'ballBounced',
        ballId: 0,
        surface: 'wall',
        x: 0,
        y: 0,
      }));
      e.ballId = ballId;
      e.surface = surface;
      e.x = x;
      e.y = y;
    } else {
      const e = this.put(i, 'ballBouncedE', (): Ev<'ballBounced'> & { entityId: number } => ({
        t: 'ballBounced',
        ballId: 0,
        surface: 'block',
        x: 0,
        y: 0,
        entityId: 0,
      }));
      e.ballId = ballId;
      e.surface = surface;
      e.x = x;
      e.y = y;
      e.entityId = entityId;
    }
  }

  blockHit(blockId: number, hpAfter: number, by: 'ball' | 'laser'): void {
    const i = this.slot(true);
    if (i < 0) return;
    const e = this.put(i, 'blockHit', (): Ev<'blockHit'> => ({
      t: 'blockHit',
      blockId: 0,
      hpAfter: 0,
      by: 'ball',
    }));
    e.blockId = blockId;
    e.hpAfter = hpAfter;
    e.by = by;
  }

  blockDestroyed(
    blockId: number,
    row: number,
    col: number,
    type: BlockType,
    cause: DestroyCause,
  ): void {
    const i = this.slot(false);
    const e = this.put(i, 'blockDestroyed', (): Ev<'blockDestroyed'> => ({
      t: 'blockDestroyed',
      blockId: 0,
      row: 0,
      col: 0,
      type: 'square',
      cause: 'ball',
    }));
    e.blockId = blockId;
    e.row = row;
    e.col = col;
    e.type = type;
    e.cause = cause;
  }

  pickupCollected(pickupId: number, type: PickupType, auto: boolean): void {
    const i = this.slot(false);
    const e = this.put(i, 'pickupCollected', (): Ev<'pickupCollected'> => ({
      t: 'pickupCollected',
      pickupId: 0,
      type: 'ring',
      auto: false,
    }));
    e.pickupId = pickupId;
    e.type = type;
    e.auto = auto;
  }

  ballLanded(ballId: number, x: number, setsLaunch: boolean): void {
    const i = this.slot(false);
    const e = this.put(i, 'ballLanded', (): Ev<'ballLanded'> => ({
      t: 'ballLanded',
      ballId: 0,
      x: 0,
      setsLaunch: false,
    }));
    e.ballId = ballId;
    e.x = x;
    e.setsLaunch = setsLaunch;
  }

  turnEnded(turn: number, recalled: boolean): void {
    const i = this.slot(false);
    const e = this.put(i, 'turnEnded', (): Ev<'turnEnded'> => ({
      t: 'turnEnded',
      turn: 0,
      recalled: false,
    }));
    e.turn = turn;
    e.recalled = recalled;
  }

  rowsAdvanced(): void {
    const i = this.slot(false);
    this.put(i, 'rowsAdvanced', (): Ev<'rowsAdvanced'> => ({ t: 'rowsAdvanced' }));
  }

  rowSpawned(turn: number): void {
    const i = this.slot(false);
    const e = this.put(i, 'rowSpawned', (): Ev<'rowSpawned'> => ({ t: 'rowSpawned', turn: 0 }));
    e.turn = turn;
  }

  /** `placement` and `ids` are handed over, not copied (fire() builds fresh ones). */
  pieceCommitted(placement: Placement, ids: number[]): void {
    const i = this.slot(false);
    const e = this.put(i, 'pieceCommitted', (): Ev<'pieceCommitted'> => ({
      t: 'pieceCommitted',
      placement,
      ids,
    }));
    e.placement = placement;
    e.ids = ids;
  }

  won(turnsUsed: number, stars: 1 | 2 | 3): void {
    const i = this.slot(false);
    const e = this.put(i, 'won', (): Ev<'won'> => ({ t: 'won', turnsUsed: 0, stars: 1 }));
    e.turnsUsed = turnsUsed;
    e.stars = stars;
  }

  lost(turn: number, reason: LoseReason): void {
    const i = this.slot(false);
    const e = this.put(i, 'lost', (): Ev<'lost'> => ({
      t: 'lost',
      turn: 0,
      reason: 'crushed',
    }));
    e.turn = turn;
    e.reason = reason;
  }

  laserFired(
    pickupId: number,
    type: 'laserH' | 'laserV' | 'laserX',
    row: number,
    col: number,
  ): void {
    const i = this.slot(false);
    const e = this.put(i, 'laserFired', (): Ev<'laserFired'> => ({
      t: 'laserFired',
      pickupId: 0,
      type: 'laserH',
      row: 0,
      col: 0,
    }));
    e.pickupId = pickupId;
    e.type = type;
    e.row = row;
    e.col = col;
  }

  bombExploded(blockId: number, row: number, col: number): void {
    const i = this.slot(false);
    const e = this.put(i, 'bombExploded', (): Ev<'bombExploded'> => ({
      t: 'bombExploded',
      blockId: 0,
      row: 0,
      col: 0,
    }));
    e.blockId = blockId;
    e.row = row;
    e.col = col;
  }

  bonusBallSpawned(ballId: number, source: 'cluster' | 'splitter'): void {
    const i = this.slot(false);
    const e = this.put(i, 'bonusBallSpawned', (): Ev<'bonusBallSpawned'> => ({
      t: 'bonusBallSpawned',
      ballId: 0,
      source: 'cluster',
    }));
    e.ballId = ballId;
    e.source = source;
  }

  boosted(ballId: number, damageBonus: 1 | 2): void {
    const i = this.slot(false);
    const e = this.put(i, 'boosted', (): Ev<'boosted'> => ({
      t: 'boosted',
      ballId: 0,
      damageBonus: 1,
    }));
    e.ballId = ballId;
    e.damageBonus = damageBonus;
  }

  portalTravel(ballId: number, pair: number): void {
    const i = this.slot(false);
    const e = this.put(i, 'portalTravel', (): Ev<'portalTravel'> => ({
      t: 'portalTravel',
      ballId: 0,
      pair: 0,
    }));
    e.ballId = ballId;
    e.pair = pair;
  }

  splitGain(pieceId: number): void {
    const i = this.slot(false);
    const e = this.put(i, 'splitGain', (): Ev<'splitGain'> => ({ t: 'splitGain', pieceId: 0 }));
    e.pieceId = pieceId;
  }

  revived(turn: number): void {
    const i = this.slot(false);
    const e = this.put(i, 'revived', (): Ev<'revived'> => ({ t: 'revived', turn: 0 }));
    e.turn = turn;
  }

  coreSunk(ballId: number, golden: boolean): void {
    const i = this.slot(false);
    const e = this.put(i, 'coreSunk', (): Ev<'coreSunk'> => ({
      t: 'coreSunk',
      ballId: 0,
      golden: false,
    }));
    e.ballId = ballId;
    e.golden = golden;
  }

  meterFull(): void {
    const i = this.slot(false);
    this.put(i, 'meterFull', (): Ev<'meterFull'> => ({ t: 'meterFull' }));
  }

  abilityActivated(id: AbilityId): void {
    const i = this.slot(false);
    const e = this.put(i, 'abilityActivated', (): Ev<'abilityActivated'> => ({
      t: 'abilityActivated',
      id: 'powerShot',
    }));
    e.id = id;
  }
}
