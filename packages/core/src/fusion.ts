import { onceEach } from './shared/once.ts';
import type {
  ShardRarity,
  ShardRecord,
  ShardRequirement,
  ShardToken,
} from './shard.ts';

/** Shard rarities, lowest first. A shard's code starts with the rarity's letter: `C` to `L`. */
export const SHARD_RARITIES = [
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
] as const;

/** How a fusion output was reached, which also fixes its count. */
export type FusionKind = 'chameleon' | 'special' | 'id';

/** One shard the Fusion Machine offers for a pair, with how many it gives. */
export type FusionOutput = {
  readonly shard: ShardRecord;
  readonly kind: FusionKind;
  readonly count: number;
};

/** A pair that offers a shard: the shard it comes from, and the shard fused with it. */
export type FusionPair = {
  readonly origin: ShardRecord;
  readonly partner: ShardRecord;
};

/**
 * One fusion that makes a shard, as `fusionsInto` answers it: the two inputs, in record
 * order, and what the shard comes out as.
 */
export type Fusion = {
  readonly inputs: readonly [ShardRecord, ShardRecord];
  readonly kind: FusionKind;
  readonly count: number;
};

/**
 * One shard and every way into it, as `originsOf` answers it. Both lists put the
 * highest-rarity origin first, then the lower number.
 */
export type ShardOrigins = {
  /** The shard's record, which holds its Special recipe when it has one. */
  readonly shard: ShardRecord;
  /** Shards whose ID result it is, each with one pair that offers it as its ID output. */
  readonly idOrigins: readonly FusionPair[];
  /** Shards that offer it fused with Chameleon, the partner. */
  readonly chameleonOrigins: readonly FusionPair[];
};

/** The Chameleon shard, whose fusions follow their own rule. */
const CHAMELEON_ID = 'ATTRIBUTE_SHARD_REPTILOID;1';
/** The machine shows at most this many outputs per pair. */
const MAX_OUTPUTS = 3;
/** How many numbers past the other input a Chameleon fusion looks. */
const CHAMELEON_STEPS = 3;
/** How many shards each kind of output gives, before Pure Reptile's chance to double. */
const COUNTS: Readonly<Record<FusionKind, number>> = {
  chameleon: 1,
  special: 2,
  id: 1,
};

const rank = (rarity: ShardRarity) => SHARD_RARITIES.indexOf(rarity);
/** The machine's order among outputs of one kind: highest rarity first, then lower number. */
const byPriority = (a: ShardRecord, b: ShardRecord) =>
  rank(b.rarity) - rank(a.rarity) || a.number - b.number;
/** The snapshot's record order: lowest rarity first, then lower number. */
const byRecordOrder = (a: ShardRecord, b: ShardRecord) =>
  rank(a.rarity) - rank(b.rarity) || a.number - b.number;
const position = (rarity: ShardRarity, number: number) => `${rarity} ${number}`;

/** Whether a shard meets one recipe token. */
function matches(token: ShardToken, shard: ShardRecord): boolean {
  switch (token.kind) {
    case 'shard':
      return shard.id === token.id;
    case 'rarity':
      return shard.rarity === token.rarity;
    case 'rarityOrHigher':
      return rank(shard.rarity) >= rank(token.rarity);
    case 'category':
      return shard.category === token.category;
    case 'family':
      return shard.families.includes(token.family);
    case 'skillTab':
      return shard.skillTab === token.skillTab;
  }
}

/** Whether a shard meets one input's requirement. */
function meets({ join, tokens }: ShardRequirement, shard: ShardRecord) {
  if (tokens.length === 0) {
    return true;
  }
  return join === 'and'
    ? tokens.every((token) => matches(token, shard))
    : tokens.some((token) => matches(token, shard));
}

/** Whether a shard can be an ID fusion's result: synthesizable, and no Special recipe stands in the way. */
const isIdTarget = (shard: ShardRecord) =>
  shard.synthesizable && (!shard.recipe || shard.recipe.genericPlus);

/** Adds an output of the pair, unless it is an input, a repeat or past the machine's limit. */
function offer(
  outputs: FusionOutput[],
  shard: ShardRecord,
  kind: 'special' | 'id',
  a: ShardRecord,
  b: ShardRecord,
) {
  const shown =
    shard === a ||
    shard === b ||
    outputs.some((output) => output.shard === shard);
  if (!shown && outputs.length < MAX_OUTPUTS) {
    outputs.push({ shard, kind, count: COUNTS[kind] });
  }
}

/**
 * Builds the fusion engine over every shard record, following the Fusion Machine's rules
 * as checked in game on 2026-10-18.
 *
 * @remarks
 * Call it once per record set; `fuse` then answers each pair without scanning every pair,
 * and `originsOf` confirms only the pairs of the shard it is asked for. `fusionsInto`
 * builds its table of every pair on its first call. `shards` holds the records in record
 * order. The records must be the whole set, because ID and Chameleon results depend on
 * which numbers exist.
 *
 * @param shards - Every shard record.
 */
export function createFusion(shards: readonly ShardRecord[]) {
  const byPosition = new Map(
    shards.map((shard) => [position(shard.rarity, shard.number), shard]),
  );
  const byId = new Map(shards.map((shard) => [shard.id, shard]));
  const ordered = shards.toSorted(byPriority);
  const inRecordOrder = shards.toSorted(byRecordOrder);
  // `GENERIC_PLUS` Specials come after every other Special, even a lower-rarity one.
  const withRecipe = (genericPlus: boolean) =>
    ordered.flatMap((shard) =>
      shard.recipe?.genericPlus === genericPlus
        ? [{ shard, recipe: shard.recipe }]
        : [],
    );
  const specials = [...withRecipe(false), ...withRecipe(true)];
  // Each shard's Specials as bitmasks, one bit per Special in the machine's order: those
  // whose first input it meets, and those whose second. A pair's Specials then take a few
  // word operations; matching tokens per pair was most of the pair table's cost.
  const words = Array.from(
    { length: Math.ceil(specials.length / 32) },
    (_, word) => specials.slice(word * 32, word * 32 + 32),
  );
  /** One shard's bitmask per word: the Specials whose `slot` input it meets. */
  const maskOf = (shard: ShardRecord, slot: 0 | 1) =>
    words.map((word) =>
      word.reduce(
        (mask, { recipe }, bit) =>
          meets(recipe.inputs[slot], shard) ? mask | (1 << bit) : mask,
        0,
      ),
    );
  /** A shard's bitmasks for both inputs, built when a pair first needs them. */
  const masksOf = onceEach((shard: ShardRecord) => ({
    first: maskOf(shard, 0),
    second: maskOf(shard, 1),
  }));
  // A shard's ID result is the next higher-numbered valid target of its rarity and category.
  const idResults = new Map(
    shards.map((shard) => [
      shard.id,
      ordered.find(
        (target) =>
          target.rarity === shard.rarity &&
          target.category === shard.category &&
          target.number > shard.number &&
          isIdTarget(target),
      ),
    ]),
  );

  /**
   * The next three numbers after `shard`, each skipped if not Chameleon-able or an input.
   * The j-th missing number takes number j of the next rarity.
   */
  function chameleonResults(shard: ShardRecord, inputs: ReadonlySet<string>) {
    const nextRarity = SHARD_RARITIES[rank(shard.rarity) + 1];
    const results: ShardRecord[] = [];
    let missing = 0;
    for (let step = 1; step <= CHAMELEON_STEPS; step++) {
      let candidate = byPosition.get(
        position(shard.rarity, shard.number + step),
      );
      if (!candidate) {
        missing++;
        candidate = nextRarity && byPosition.get(position(nextRarity, missing));
      }
      if (candidate?.chameleonable && !inputs.has(candidate.id)) {
        results.push(candidate);
      }
    }
    return results;
  }

  /** The Specials a pair meets, in either order, in the machine's order. */
  function specialsOf(a: ShardRecord, b: ShardRecord): ShardRecord[] {
    const ofA = masksOf(a);
    const ofB = masksOf(b);
    const met: ShardRecord[] = [];
    // An index loop: a closure per pair would add a tenth to the pair table's time.
    for (let at = 0; at < words.length; at++) {
      let bits =
        ((ofA.first[at] ?? 0) & (ofB.second[at] ?? 0)) |
        ((ofB.first[at] ?? 0) & (ofA.second[at] ?? 0));
      // Lowest bit first, which is the machine's order.
      while (bits !== 0) {
        const lowest = bits & -bits;
        const special = words[at]?.[31 - Math.clz32(lowest)];
        if (special) {
          met.push(special.shard);
        }
        bits ^= lowest;
      }
    }
    return met;
  }

  /**
   * Different categories offer both inputs' ID results. With the same category, only the
   * result of the higher rarity, then the higher number, counts, whatever the slot.
   */
  function idCandidates(a: ShardRecord, b: ShardRecord) {
    const aOutranks =
      a.rarity === b.rarity
        ? a.number >= b.number
        : rank(a.rarity) > rank(b.rarity);
    if (a.category === b.category) {
      const result = idResults.get((aOutranks ? a : b).id);
      return result ? [result] : [];
    }
    // Ordered by hand, not sorted as a list: the pair table asks this of most pairs.
    const ofA = idResults.get(a.id);
    const ofB = idResults.get(b.id);
    if (!ofA || !ofB) {
      const only = ofA ?? ofB;
      return only ? [only] : [];
    }
    return byPriority(ofA, ofB) <= 0 ? [ofA, ofB] : [ofB, ofA];
  }

  /**
   * Fuses two shards.
   *
   * @remarks
   * A Chameleon input offers only Chameleon results. Otherwise the Specials the pair
   * satisfies come first, then the ID results. An input or a repeat is never offered, and
   * only the first three survive. The outputs never depend on which slot holds which
   * input; `fusionsInto` relies on that to fuse each unordered pair once.
   *
   * @param a - One of the engine's own records: they are compared by identity.
   * @param b - Another, or the same one.
   * @returns The outputs in the machine's order; empty when the machine refuses the pair.
   */
  function fuse(a: ShardRecord, b: ShardRecord): FusionOutput[] {
    if (a.id === CHAMELEON_ID || b.id === CHAMELEON_ID) {
      const other = a.id === CHAMELEON_ID ? b : a;
      return chameleonResults(other, new Set([a.id, b.id])).map((shard) => ({
        shard,
        kind: 'chameleon',
        count: COUNTS.chameleon,
      }));
    }
    // Built in place, not filtered from a list: the pair table fuses every pair.
    const outputs: FusionOutput[] = [];
    for (const shard of specialsOf(a, b)) {
      offer(outputs, shard, 'special', a, b);
    }
    for (const shard of idCandidates(a, b)) {
      offer(outputs, shard, 'id', a, b);
    }
    return outputs;
  }

  /** Whether fusing `a` with `b` offers `target` as the ID output. */
  function offersById(a: ShardRecord, b: ShardRecord, target: ShardRecord) {
    return fuse(a, b).some(
      ({ shard, kind }) => kind === 'id' && shard.id === target.id,
    );
  }

  /**
   * The shards whose ID result is `target`, each with a pair that offers it as its ID
   * output: the self-pair, else the first partner by priority.
   *
   * @remarks
   * An origin no pair confirms is left out, because no pair in the machine shows it. A
   * Chameleon or Special output does not confirm one: Chameleon origins are listed apart,
   * and the recipe covers the Special.
   */
  const idOriginsOf = (target: ShardRecord): FusionPair[] =>
    ordered.flatMap((origin) => {
      if (idResults.get(origin.id) !== target) {
        return [];
      }
      const partner = [origin, ...ordered].find((candidate) =>
        offersById(origin, candidate, target),
      );
      return partner ? [{ origin, partner }] : [];
    });

  /** Indexes the shards that offer each shard when fused with Chameleon, by its id. */
  function indexChameleonOrigins() {
    const index = new Map<string, FusionPair[]>();
    const partner = byId.get(CHAMELEON_ID);
    if (!partner) {
      return index;
    }
    for (const origin of ordered) {
      for (const { shard } of fuse(origin, partner)) {
        index.set(shard.id, [
          ...(index.get(shard.id) ?? []),
          { origin, partner },
        ]);
      }
    }
    return index;
  }
  const chameleonOrigins = indexChameleonOrigins();

  /**
   * Answers one shard's record and what fuses into it.
   *
   * @remarks
   * An origin is listed only with a pair that `fuse` confirms offers the shard; the
   * machine's three-output cap can hide other pairs. Each answer is kept.
   *
   * @param id - The shard's item id.
   * @returns Its record and origins, or `undefined` when the id is no shard.
   */
  const originsOf = onceEach((id: string): ShardOrigins | undefined => {
    const shard = byId.get(id);
    return (
      shard && {
        shard,
        idOrigins: idOriginsOf(shard),
        chameleonOrigins: chameleonOrigins.get(id) ?? [],
      }
    );
  });

  let fusions: ReadonlyMap<string, readonly Fusion[]> | undefined;

  /**
   * Indexes every pair's outputs by target, fusing each unordered pair once, self-pairs
   * included, since `fuse` gives the same outputs in either order.
   */
  function indexFusions() {
    const index = new Map<string, Fusion[]>();
    inRecordOrder.forEach((first, at) => {
      for (const second of inRecordOrder.slice(at)) {
        // One tuple per pair, shared by its outputs: the table lives as long as the catalog.
        const inputs = [first, second] as const;
        for (const { shard, kind, count } of fuse(first, second)) {
          // Pushing, not copying: a target can have thousands of pairs.
          const list = index.get(shard.id);
          if (list) {
            list.push({ inputs, kind, count });
          } else {
            index.set(shard.id, [{ inputs, kind, count }]);
          }
        }
      }
    });
    return index;
  }

  /**
   * Answers every pair the Fusion Machine offers a shard for.
   *
   * @remarks
   * The first call builds the whole pair table and keeps it; later calls only look it
   * up. `originsOf` lists one confirming pair per origin and no Special pairs; this lists
   * them all.
   *
   * @param id - The shard's item id.
   * @returns Each pair once, in record order of its first input, then its second;
   * empty when nothing fuses into the shard or the id is no shard.
   */
  function fusionsInto(id: string): readonly Fusion[] {
    fusions ??= indexFusions();
    return fusions.get(id) ?? [];
  }

  return { shards: inRecordOrder, fuse, originsOf, fusionsInto };
}
