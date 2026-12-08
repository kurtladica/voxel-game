/**
 * Farm persistence.
 *
 * A farm can be open in more than one document at once — a normal tab plus a
 * preview iframe, for example — and every document shares one localStorage
 * key. A whole-world write from an older copy is how a newly planted crop
 * silently disappears, so each snapshot carries:
 *
 *   rev       monotonically increasing revision number
 *   tab       id of the document that wrote it
 *   updatedAt write time, for diagnostics
 *
 * A document must never replace a snapshot with a higher revision than the one
 * it knows about; main.js adopts that newer snapshot instead. Saves are only
 * attempted for farms that changed since the last write, so an idle preview
 * iframe never overwrites progress made in the tab being played.
 *
 * The previous structurally different snapshot is kept in a backup key, and an
 * unreadable snapshot is preserved rather than overwritten.
 */

export const SAVE_KEY = 'sunny-acres-v2';
export const LEGACY_KEY = 'sunny-acres-v1';
export const BACKUP_KEY = 'sunny-acres-v2-backup';
export const UNREADABLE_KEY = 'sunny-acres-v2-unreadable';

export const SAVE_VERSION = 2;

export const TAB_ID = `tab-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

const TOOLS = ['hoe', 'seed', 'water', 'harvest'];

function store() {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function readRaw(key) {
  const s = store();
  if (!s) return null;
  try {
    return s.getItem(key);
  } catch {
    return null;
  }
}

function parse(raw) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function number(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function counts(value) {
  if (!value || typeof value !== 'object') return {};
  const out = {};
  for (const [key, raw] of Object.entries(value)) {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) out[key] = Math.floor(n);
  }
  return out;
}

/**
 * The world grid gained a border when farm land became expandable, so tile
 * coordinates written before that are offset by this much inside the new grid
 * (world.js CORE_PAD). Old snapshots are shifted back into place on load.
 */
const LEGACY_TILE_OFFSET = 2;

/** Turns stored tile entries into a safe, usable list. Invalid entries are skipped. */
export function normalizeTiles(raw, offset = 0) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const i = entry.i;
    const j = entry.j;
    if (!Number.isInteger(i) || !Number.isInteger(j)) continue;
    const type = entry.type === 'soil' ? 'soil' : 'grass';
    let crop = null;
    if (entry.crop && typeof entry.crop === 'object' && typeof entry.crop.type === 'string') {
      const growth = Number(entry.crop.growth);
      if (Number.isFinite(growth)) {
        crop = { type: entry.crop.type, growth: Math.max(0, Math.min(1, growth)) };
      }
    }
    out.push({ i: i + offset, j: j + offset, type, water: number(entry.water, 0, 0, 1), crop });
  }
  return out;
}

/**
 * Validates a parsed snapshot and fills in defaults. Returns null when the
 * payload is not a farm at all, so callers can fall back instead of loading
 * half a save.
 */
export function normalizeSave(data) {
  if (!data || typeof data !== 'object') return null;
  if (data.v !== 1 && data.v !== 2) return null;
  // Snapshots from before the land tiers have no landTier field; their tile
  // coordinates predate the extra border around the island.
  const expanded = data.landTier !== undefined && data.landTier !== null;
  const tiles = normalizeTiles(data.tiles, expanded ? 0 : LEGACY_TILE_OFFSET);
  if (!tiles) return null;

  const player = Array.isArray(data.player) && Number.isFinite(Number(data.player[0])) && Number.isFinite(Number(data.player[1]))
    ? [Number(data.player[0]), Number(data.player[1])]
    : null;

  return {
    v: SAVE_VERSION,
    rev: Number.isInteger(data.rev) && data.rev >= 0 ? data.rev : 0,
    tab: typeof data.tab === 'string' && data.tab ? data.tab : 'legacy',
    updatedAt: Number.isFinite(Number(data.updatedAt)) ? Number(data.updatedAt) : 0,
    coins: Math.floor(number(data.coins, 60, 0, 1_000_000)),
    seeds: counts(data.seeds),
    produce: counts(data.produce),
    tool: TOOLS.includes(data.tool) ? data.tool : 'hoe',
    seed: typeof data.seed === 'string' ? data.seed : 'wheat',
    water: number(data.water, 1, 0, 1),
    day: Math.max(1, Math.floor(number(data.day, 1, 1, 1_000_000))),
    timeOfDay: number(data.timeOfDay, 8 * 3600, 0, 86399),
    player,
    tiles,
    // Progression arrived after the first saves: missing fields fall back to a
    // fresh start, so older v2 snapshots keep loading unchanged.
    upgrades: {
      can: Boolean(data.upgrades && data.upgrades.can),
      hoe: Boolean(data.upgrades && data.upgrades.hoe),
      plots: Boolean(data.upgrades && data.upgrades.plots),
      growth: Boolean(data.upgrades && data.upgrades.growth),
    },
    stats: {
      harvested: Math.floor(number(data.stats && data.stats.harvested, 0, 0, 1_000_000)),
      planted: Math.floor(number(data.stats && data.stats.planted, 0, 0, 1_000_000)),
      watered: Math.floor(number(data.stats && data.stats.watered, 0, 0, 1_000_000)),
      earned: Math.floor(number(data.stats && data.stats.earned, 0, 0, 100_000_000)),
      upgrades: Math.floor(number(data.stats && data.stats.upgrades, 0, 0, 100)),
    },
    goalIndex: Math.floor(number(data.goalIndex, 0, 0, 100)),
    // Land bought in the market: tier 1 is the starting island, 3 the biggest.
    landTier: Math.floor(number(data.landTier, 1, 1, 3)),
  };
}

export function parseSave(raw) {
  return normalizeSave(parse(raw));
}

export function readSave() {
  return parseSave(readRaw(SAVE_KEY));
}

export function readBackup() {
  return parseSave(readRaw(BACKUP_KEY));
}

export function readLegacy() {
  return parseSave(readRaw(LEGACY_KEY));
}

export function readRawMain() {
  return readRaw(SAVE_KEY);
}

/** Keeps a snapshot we failed to read, instead of letting the next save erase it. */
export function preserveUnreadable(raw) {
  const s = store();
  if (!s || !raw) return;
  try {
    if (!s.getItem(UNREADABLE_KEY)) s.setItem(UNREADABLE_KEY, raw);
  } catch {
    /* storage full or unavailable — nothing else we can do */
  }
}

/**
 * Writes a snapshot and keeps the previous one as a backup when the farm
 * layout itself changed. Returns false when storage refuses the write.
 */
export function writeSave(payload) {
  const s = store();
  if (!s) return false;
  try {
    const prevRaw = s.getItem(SAVE_KEY);
    if (prevRaw) {
      const prev = parseSave(prevRaw);
      if (prev && JSON.stringify(prev.tiles) !== JSON.stringify(payload.tiles)) {
        s.setItem(BACKUP_KEY, prevRaw);
      }
    }
    s.setItem(SAVE_KEY, JSON.stringify({ ...payload, v: SAVE_VERSION }));
    // A v1 farm must not survive as a fallback: it would be resurrected if the
    // current save were ever unreadable.
    s.removeItem(LEGACY_KEY);
    return true;
  } catch {
    return false;
  }
}

export function clearSaves() {
  const s = store();
  if (!s) return;
  try {
    s.removeItem(SAVE_KEY);
    s.removeItem(BACKUP_KEY);
    s.removeItem(LEGACY_KEY);
  } catch {
    /* ignore */
  }
}
