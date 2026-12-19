// Independent offline cross-checks. The worker runner never imports these solvers.
import { probeCosts, probeRows } from "./outcomes";

export function diagnosisKey() {
  // A fault can produce its normal row or any one-bit variation of it.
  const worlds = probeRows.flatMap((row, id) => {
    const normal = parseInt([...row].reverse().join(""), 2);
    return [normal, ...probeCosts.map((_, i) => normal ^ (1 << i))].map((bits) => ({ id, bits }));
  });
  type Plan = { cost: number; mask: number; first: number; leaves: number };
  const memo = new Map<number, Plan>();
  function plan(used: number, observed: number): Plan {
    const key = (used << probeCosts.length) | observed;
    const cached = memo.get(key);
    if (cached) return cached;
    const possible = worlds.filter((w) => (w.bits & used) === observed);
    if (new Set(possible.map((w) => w.id)).size === 1)
      return { cost: 0, mask: 0, first: -1, leaves: 1 };
    let best = { cost: Infinity, mask: 0, first: -1, leaves: 0 };
    for (const [i, price] of probeCosts.entries()) {
      const bit = 1 << i;
      // A constant observation cannot improve a minimax plan with positive costs.
      if (
        used & bit ||
        possible.every((w) => w.bits & bit) ||
        possible.every((w) => !(w.bits & bit))
      )
        continue;
      const zero = plan(used | bit, observed);
      const one = plan(used | bit, observed | bit);
      const cost = price + Math.max(zero.cost, one.cost);
      if (cost < best.cost) best = { cost, mask: bit, first: i, leaves: zero.leaves + one.leaves };
      else if (cost === best.cost) best.mask |= bit;
    }
    memo.set(key, best);
    return best;
  }
  let fixedCost = Infinity;
  for (let mask = 1; mask < 1 << probeCosts.length; mask++) {
    const seen = new Map<number, number>();
    if (
      worlds.every(({ bits, id }) => {
        const result = bits & mask;
        if (!seen.has(result)) seen.set(result, id);
        return seen.get(result) === id;
      })
    )
      fixedCost = Math.min(
        fixedCost,
        probeCosts.reduce((s, c, i) => s + (mask & (1 << i) ? c : 0), 0),
      );
  }
  const best = plan(0, 0);
  const first = 1 << best.first;
  return {
    adaptiveCost: best.cost,
    optimalFirstMask: best.mask,
    firstProbe: best.first,
    afterZero: plan(first, 0).cost,
    afterOne: plan(first, first).cost,
    leaves: best.leaves,
    fixedCost,
  };
}

export function schedulesKey() {
  // Bits 1, 2 and 4 represent the flags. Record three result bits per transaction.
  const transactions = [
    [1, 2],
    [2, 1],
    [4, 2],
    [2, 4],
  ] as const;
  const serial = new Set<number>();
  const observed = new Set<number>();
  const counts = new Map<number, { safe: number; unsafe: number }>();
  let schedules = 0,
    allOff = 0,
    safe = 0,
    firstUnsafe = Infinity;
  const steps = transactions.map((): number => 0);
  function visit(
    blocks: boolean,
    depth: number,
    flags: number,
    outcome: number,
    order: number,
    code: number,
  ) {
    if (depth === 12) {
      if (blocks) {
        serial.add(outcome);
        return;
      }
      observed.add(outcome);
      schedules++;
      if (!flags) allOff++;
      const bucket = counts.get(order) ?? { safe: 0, unsafe: 0 };
      counts.set(order, bucket);
      if (serial.has(outcome)) {
        safe++;
        bucket.safe++;
      } else {
        bucket.unsafe++;
        firstUnsafe = Math.min(firstUnsafe, code);
      }
      return;
    }
    for (const [i, [own, peer]] of transactions.entries()) {
      const step = steps[i];
      if (step === undefined || step === 3) continue;
      // In the serial pass, finish the active transaction before starting another.
      if (blocks && depth % 3 !== 0 && step === 0) continue;
      let nextOrder = order;
      if (step === 0) {
        // The three outgoing edges of j omit its self-pair.
        for (const [j, done] of steps.entries()) {
          if (done === 3) nextOrder |= 1 << (3 * j + i - Number(i > j));
        }
      }
      const clear = step === 2 && ((outcome >> (3 * i)) & 3) === 3 && (flags & own) !== 0;
      const result = step === 2 ? clear : (flags & (step === 0 ? own : peer)) !== 0;
      steps[i] = step + 1;
      visit(
        blocks,
        depth + 1,
        clear ? flags & ~own : flags,
        outcome | (Number(result) << (3 * i + step)),
        nextOrder,
        code * 4 + i,
      );
      steps[i] = step;
    }
  }
  visit(true, 0, 7, 0, 0, 0);
  visit(false, 0, 7, 0, 0, 0);
  // Schedules with the same completed-before-started edges satisfy the same masks.
  const valid = [];
  for (let mask = 0; mask < 4096; mask++) {
    let admitted = 0;
    for (const [order, bucket] of counts) {
      if ((order & mask) !== mask) continue;
      if (bucket.unsafe) {
        admitted = 0;
        break;
      }
      admitted += bucket.safe;
    }
    if (admitted) valid.push({ mask, admitted, bits: mask.toString(2).split("1").length - 1 });
  }
  const winner = valid.sort(
    (a, b) => a.bits - b.bits || b.admitted - a.admitted || a.mask - b.mask,
  )[0];
  if (!winner) throw Error("No safe ordering");
  return {
    schedules,
    outcomes: observed.size,
    safe,
    allOff,
    firstUnsafe,
    minimumBits: winner.bits,
    validMinimumMasks: valid.filter((v) => v.bits === winner.bits).length,
    admitted: winner.admitted,
    winningMask: winner.mask,
  };
}
