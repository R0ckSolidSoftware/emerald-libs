// Hypixel's items resource: among much else, the skill XP an item earns for each action,
// such as breaking its block. It is the evidence for the Gathering way of an aggregate
// collection's member, and the data a skill XP calculator needs.
import { Type } from 'typebox';
import { Value } from 'typebox/value';
import { XP_ACTIONS, XP_SKILLS } from '@r0cksolid/emerald-core';
import type {
  CoverageEntry,
  Meta,
  SkillAction,
  XpAction,
  XpSkill,
} from '@r0cksolid/emerald-core';
import { fetchBytes, parseJson, sha1Of } from './minecraft/download.ts';
import type { FetchBytes } from './minecraft/download.ts';

/** Public and keyless; read on every import, since Hypixel serves only its current version. */
const ITEMS_API = 'https://api.hypixel.net/v2/resources/skyblock/items';

/**
 * The fields of the resource the importer reads. An item's `experience` maps a skill, in
 * lower case, to the XP each action earns in it.
 */
const ItemsResourceSchema = Type.Object({
  success: Type.Literal(true),
  lastUpdated: Type.Integer({ minimum: 0 }),
  items: Type.Array(
    Type.Object({
      id: Type.String({ minLength: 1 }),
      experience: Type.Optional(
        Type.Record(
          Type.String(),
          Type.Record(Type.String(), Type.Number({ minimum: 0 })),
        ),
      ),
    }),
  ),
});

/** The resource's body, as bytes, so its SHA-1 is of the body as served. */
export const fetchItemsResource = (read: FetchBytes = fetchBytes) =>
  read(ITEMS_API);

const isSkill = (key: string): key is XpSkill =>
  (XP_SKILLS as readonly string[]).includes(key);
const isAction = (key: string): key is XpAction =>
  (XP_ACTIONS as readonly string[]).includes(key);

/** The skipped entry for an item that earns skill XP but has no item file. */
const missing = (item: string): CoverageEntry => ({
  kind: 'skillAction',
  file: 'items',
  reason: `Skill XP item ${item} has no item file.`,
});

/** Orders records by item id in UTF-16 code unit order, then by skill and action order. */
const compareActions = (a: SkillAction, b: SkillAction) =>
  Number(a.item > b.item) - Number(a.item < b.item) ||
  XP_SKILLS.indexOf(a.skill) - XP_SKILLS.indexOf(b.skill) ||
  XP_ACTIONS.indexOf(a.action) - XP_ACTIONS.indexOf(b.action);

/**
 * Reads the items resource into one record per item, skill and action it states XP for.
 *
 * @remarks
 * Hypixel writes a damage value after a colon (`INK_SACK:3`) where NEU's id has a hyphen
 * (`INK_SACK-3`), and a skill in lower case where the model writes it in upper case. An
 * item NEU has no file for is listed as skipped once, rather than dropped silently.
 *
 * @param body - The resource's body, as served.
 * @param hasItemFile - Whether an item id has an item file.
 * @returns The resource's `lastUpdated` and SHA-1, the records by item id and then by skill
 * and action in `XP_SKILLS` and `XP_ACTIONS` order, and the skipped entries.
 * @throws Error when the body is not a successful items resource, or names a skill or
 * action the model does not know.
 */
export function readSkillActions(
  body: Uint8Array,
  hasItemFile: (id: string) => boolean,
): {
  pin: Meta['itemsResource'];
  skillActions: SkillAction[];
  skipped: CoverageEntry[];
} {
  let resource: unknown;
  try {
    resource = parseJson(body);
  } catch (error) {
    throw new Error('Hypixel served no readable items resource.', {
      cause: error,
    });
  }
  if (!Value.Check(ItemsResourceSchema, resource)) {
    const [error] = Value.Errors(ItemsResourceSchema, resource);
    throw new Error(
      `Hypixel served no usable items resource: ${error?.instancePath} ${error?.message}`,
    );
  }

  const skillActions: SkillAction[] = [];
  const skipped: CoverageEntry[] = [];
  for (const { id, experience } of resource.items) {
    const item = id.replaceAll(':', '-');
    const records = Object.entries(experience ?? {}).flatMap(
      ([skillKey, actions]) => {
        const skill = skillKey.toUpperCase();
        if (!isSkill(skill)) {
          throw new Error(
            `Hypixel's items resource names the skill ${skillKey} for ${id}, which the model does not know.`,
          );
        }
        return Object.entries(actions).map(([action, xp]) => {
          if (!isAction(action)) {
            throw new Error(
              `Hypixel's items resource names the action ${action} for ${id}, which the model does not know.`,
            );
          }
          return { item, skill, action, xp };
        });
      },
    );
    if (records.length === 0) {
      continue;
    }
    if (hasItemFile(item)) {
      skillActions.push(...records);
    } else {
      skipped.push(missing(item));
    }
  }
  return {
    pin: { lastUpdated: resource.lastUpdated, sha1: sha1Of(body) },
    skillActions: skillActions.sort(compareActions),
    skipped,
  };
}

/**
 * Where an import's skill action records come from: Hypixel's items resource as served
 * now, or, for a recorded import, the records the committed snapshot holds and the pin its
 * meta records. Hypixel serves only its current version, so a recorded import reuses the
 * records it derived before rather than fetching what may have changed.
 */
export type SkillActionsSource =
  | { readonly kind: 'served'; readonly body: Uint8Array }
  | {
      readonly kind: 'recorded';
      readonly pin: Meta['itemsResource'];
      readonly skillActions: readonly SkillAction[];
    };

/**
 * The skill action records of an import, with the pin they come from.
 *
 * @param source - The served resource, or the recorded records.
 * @param hasItemFile - Whether an item id has an item file.
 * @returns The records whose item has a file, and one skipped entry for each other item.
 * @throws As {@link readSkillActions} does, for a served resource.
 */
export function skillActionsOf(
  source: SkillActionsSource,
  hasItemFile: (id: string) => boolean,
): ReturnType<typeof readSkillActions> {
  if (source.kind === 'served') {
    return readSkillActions(source.body, hasItemFile);
  }
  const lost = new Set(
    source.skillActions
      .map(({ item }) => item)
      .filter((item) => !hasItemFile(item)),
  );
  return {
    pin: source.pin,
    skillActions: source.skillActions.filter(({ item }) => !lost.has(item)),
    skipped: [...lost].map(missing),
  };
}
