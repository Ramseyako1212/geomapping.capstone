export interface OccupancyBlock {
  bay_id: string | null;
  start: Date;
  end: Date;
}

export interface BayOption {
  bay_id: string;
  bay_number: number;
  label: string;
  is_available: boolean;
}

/** Half-open overlap: [aStart, aEnd) vs [bStart, bEnd). */
export function intervalsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date
): boolean {
  return aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();
}

export function holdEndForJob(start: Date, durationMinutes: number, bufferMinutes: number): Date {
  const duration = Math.max(1, durationMinutes);
  const buffer = Math.max(0, bufferMinutes);
  return new Date(start.getTime() + (duration + buffer) * 60000);
}

/** Existing jobs occupy their bay until service end + shop buffer. */
export function applySchedulingBuffer<T extends OccupancyBlock>(
  blocks: T[],
  bufferMinutes: number
): T[] {
  const buffer = Math.max(0, bufferMinutes);
  if (buffer === 0) return blocks;
  return blocks.map((block) => ({
    ...block,
    end: new Date(block.end.getTime() + buffer * 60000),
  }));
}

export function countOverlappingBlocks(
  blocks: OccupancyBlock[],
  start: Date,
  end: Date
): number {
  let count = 0;
  for (const block of blocks) {
    if (intervalsOverlap(block.start, block.end, start, end)) count++;
  }
  return count;
}

export function listBayAvailability(
  bays: Array<{ bay_id: string; bay_number: number; label: string | null }>,
  blocks: OccupancyBlock[],
  start: Date,
  end: Date,
  washingBays: number
): BayOption[] {
  const totalOverlap = countOverlappingBlocks(blocks, start, end);
  const poolFull = totalOverlap >= washingBays;

  return bays.map((bay) => {
    const label = bay.label?.trim() || `Bay ${bay.bay_number}`;
    const bayBlocked = blocks.some(
      (b) => b.bay_id === bay.bay_id && intervalsOverlap(b.start, b.end, start, end)
    );
    return {
      bay_id: bay.bay_id,
      bay_number: bay.bay_number,
      label,
      is_available: !poolFull && !bayBlocked,
    };
  });
}

export function pickFreeBayId(
  bays: Array<{ bay_id: string }>,
  blocks: OccupancyBlock[],
  start: Date,
  end: Date,
  washingBays: number,
  preferredBayId?: string | null,
  requirePreferred = false
): string | null {
  const options = listBayAvailability(
    bays.map((b, i) => ({
      bay_id: b.bay_id,
      bay_number: i + 1,
      label: null,
    })),
    blocks,
    start,
    end,
    washingBays
  );

  if (preferredBayId) {
    const preferred = options.find((b) => b.bay_id === preferredBayId && b.is_available);
    if (preferred) return preferred.bay_id;
    if (requirePreferred) return null;
  }

  const firstFree = options.find((b) => b.is_available);
  return firstFree?.bay_id ?? null;
}

const shopLocks = new Map<string, Promise<unknown>>();

/** Serialize bay assign + insert for one shop on this Node process. */
export async function withShopBayLock<T>(shopId: string, work: () => Promise<T>): Promise<T> {
  const previous = shopLocks.get(shopId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  shopLocks.set(shopId, previous.then(() => gate));
  await previous.catch(() => undefined);
  try {
    return await work();
  } finally {
    release();
  }
}

export function isExclusionViolation(error: unknown): boolean {
  const code = String((error as any)?.code ?? '');
  const msg = String((error as any)?.message ?? '').toLowerCase();
  return (
    code === '23P01' ||
    msg.includes('exclusion') ||
    msg.includes('appointments_bay_no_overlap') ||
    msg.includes('walk_ins_bay_no_overlap')
  );
}
