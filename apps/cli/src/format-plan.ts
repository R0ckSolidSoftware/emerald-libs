import { stripVTControlCharacters } from 'node:util';
import type {
  ItemPlan,
  PlanMaterial,
  PlanStep,
  StepWay,
  Way,
} from '@r0cksolid/emerald-core';
import {
  durationText,
  huntParts,
  METHOD_NAMES,
  number,
  SKILL_NAMES,
  tagsText,
} from './format-ways.ts';
import { textNamer, type NameLookups } from './namer.ts';
import * as style from './style.ts';

/** How a plan names an item, as {@link textNamer}'s `named` does. */
type Name = (id: string) => string;

/** A count of an item, such as `128 Raw Chicken`. */
const counted = (count: number, id: string, name: Name) =>
  `${number(count)} ${name(id)}`;

/**
 * What one way is got from, as a player would go to it: the mob of a drop, the skill of a
 * collection, the seller of an NPC offer, the inputs of any other recipe, the mob or
 * method of a hunt, the pairs of a fusion and the name of a listed source. It is built
 * from the record, never from `emerald ways`' line, so no level or island comes with it.
 * Empty when the way names nothing, such as a fusion known only by its menu lines.
 */
function sourceOf(way: Way, name: Name): string {
  switch (way.evidence) {
    case 'drop':
      return way.record.mob.displayName;
    case 'collection':
      return SKILL_NAMES[way.record.skill];
    case 'listed':
      return way.record.name;
    case 'hunt': {
      const { hunt, mob } = way.record;
      if (mob) return mob.displayName;
      return hunt.kind === 'other' ? hunt.text : huntParts(hunt).method;
    }
    case 'recipe': {
      const { record } = way;
      if (record.kind === 'npc') return record.seller.displayName;
      const inputs = [
        ...new Set(
          record.costs.flatMap((cost) => ('id' in cost ? [cost.id] : [])),
        ),
      ];
      return inputs.length > 0 ? `from ${inputs.map(name).join(' + ')}` : '';
    }
    case 'fusion': {
      const { idOrigins, chameleonOrigins } = way.record;
      return [...idOrigins, ...chameleonOrigins]
        .map(([origin, partner]) => `${name(origin.id)} + ${name(partner.id)}`)
        .join(', ');
    }
  }
}

/** How many of a method's sources a Gather line names before `+N more`. */
const SOURCES_SHOWN = 2;

/**
 * A material's first way, in taxonomy order, in a few words: its method, then up to two
 * of that method's distinct sources and how many more, such as `Mob drops: Enderman,
 * Zealot +N more`; `no known way` when it has none.
 */
function gatherText(ways: readonly Way[], name: Name): string {
  const [first] = ways;
  if (!first) return 'no known way';
  const sources = [
    ...new Set(
      ways
        .filter((way) => way.method === first.method)
        .map((way) => sourceOf(way, name))
        .filter(Boolean),
    ),
  ];
  const method = METHOD_NAMES[first.method];
  if (sources.length === 0) return method;
  const more =
    sources.length > SOURCES_SHOWN
      ? ` +${sources.length - SOURCES_SHOWN} more`
      : '';
  return `${method}: ${sources.slice(0, SOURCES_SHOWN).join(', ')}${more}`;
}

/** A step's way as a verb around the item it makes, such as `Buy 640 Flint from Pat`. */
function actionText(way: StepWay, item: string): string {
  if (way.evidence === 'fusion') return `Fuse ${item}`;
  const { record } = way;
  switch (record.kind) {
    case 'craft':
      return `Craft ${item}`;
    case 'forge':
      return `Forge ${item}`;
    case 'kat':
      return `Upgrade with Kat to ${item}`;
    case 'npc':
      return `Buy ${item} from ${record.seller.displayName}`;
    case 'trade':
      return `Trade for ${item}`;
  }
}

/** A step's runs, such as ` (64 runs)`, when they differ from its count; else nothing. */
const runsText = ({ runs, count }: PlanStep) =>
  runs === count ? '' : ` (${plural(runs, 'run')})`;

/**
 * What a step takes over all its runs, such as ` ← 1 Tiger · Common, 15,000 coins · 1d`.
 * Costs are joined by commas, since a pet's name holds a `·`; a fuse step takes its pair,
 * joined by `+`, as the planned fusion option names it.
 */
function takesText(step: PlanStep, name: Name): string {
  const { inputs, currencies, coins, durationSeconds, runs } = step;
  const pair = step.fusionOptions?.find((option) => option.planned)?.inputs;
  const items = pair
    ? [
        pair
          .map(({ id, amount }) => counted(amount * runs, id, name))
          .join(' + '),
      ]
    : [...inputs, ...currencies].map(({ id, count }) =>
        counted(count, id, name),
      );
  const costs = [...items, ...(coins > 0 ? [`${number(coins)} coins`] : [])];
  return [
    ...(costs.length > 0 ? [` ← ${costs.join(', ')}`] : []),
    ...(durationSeconds > 0 ? [` · ${durationText(durationSeconds)}`] : []),
  ].join('');
}

/** A count and its noun, plural unless the count is one, such as `19 steps`. */
const plural = (amount: number, noun: string) =>
  `${number(amount)} ${noun}${amount === 1 ? '' : 's'}`;

/** The text's width as a terminal shows it, colour codes left out. */
const shownWidth = (text: string) => stripVTControlCharacters(text).length;

/** The Gather section's lines: one per material, its count and name in columns. */
function gatherLines(materials: readonly PlanMaterial[], name: Name): string[] {
  const rows = materials.map((material) => ({
    count: number(material.count),
    name: name(material.item),
    material,
  }));
  const countWidth = Math.max(...rows.map((row) => row.count.length));
  const nameWidth = Math.max(...rows.map((row) => shownWidth(row.name)));
  return rows.map(({ count, name: shown, material }) => {
    const bought = material.purchase;
    const buy = bought
      ? ` · ${style.dim(`or buy for ${number(bought.coins)} coins from ${bought.offer.seller.displayName}`)}`
      : '';
    const pad = ' '.repeat(nameWidth - shownWidth(shown));
    return `  ${count.padStart(countWidth)}  ${shown}${pad}  ${gatherText(material.ways, name)}${buy}`;
  });
}

/** A requirement without the `Requires` its text opens with, as Needs lists it. */
const needed = (requirement: string) =>
  requirement.replace(/^Requires:?\s*/, '');

/**
 * Prints an item's plan as text, the answer first: its title, then one line of what the
 * plan takes in coins, currencies, station time, steps and materials, at base values; then
 * Needs, each step's unlock requirement once, in step order; then Gather, each material on
 * one line with its count, its name and its first way in taxonomy order, and for a
 * collection item an NPC sells, what buying it instead would cost; then the numbered
 * Steps, inputs first, each led by its verb. A section with nothing in it is left out.
 * Items are named as {@link textNamer} names them.
 *
 * @param id - The item planned, for the title line.
 * @param count - How many of it the plan is for.
 * @param plan - Its plan, as the plan query answers it.
 * @param catalog - Where names come from.
 */
export function formatPlan(
  id: string,
  count: number,
  plan: ItemPlan,
  catalog: NameLookups,
): string {
  const namer = textNamer(catalog);
  const name: Name = (item) => namer.named(item);
  const { steps, materials, totals } = plan;
  const costs = [
    ...(totals.coins > 0 ? [`${number(totals.coins)} coins`] : []),
    ...totals.currencies.map((each) => counted(each.count, each.id, name)),
    ...(totals.durationSeconds > 0
      ? [`${durationText(totals.durationSeconds)} station time`]
      : []),
  ];
  const summary = [
    ...costs,
    ...(steps.length > 0 ? [plural(steps.length, 'step')] : []),
    ...(materials.length > 0 ? [plural(materials.length, 'material')] : []),
  ].join(' · ');
  const lines = [
    `${count > 1 ? `${number(count)} × ` : ''}${namer.titled(id)}`,
    `${summary}${costs.length > 0 ? `  ${style.dim('(base values)')}` : ''}`,
  ];

  const needs = [
    ...new Set(
      steps.flatMap((step) =>
        step.requirement ? [needed(step.requirement)] : [],
      ),
    ),
  ];
  if (needs.length > 0)
    lines.push('', style.heading('Needs'), `  ${needs.join(' · ')}`);

  if (materials.length > 0)
    lines.push(
      '',
      style.heading('Gather'),
      ...gatherLines(materials, name),
      `  ${style.dim('Every way to get one: emerald ways <name>')}`,
    );

  if (steps.length > 0) lines.push('', style.heading('Steps'));
  const width = String(steps.length).length;
  steps.forEach((step, index) => {
    const requirement = step.requirement
      ? `  ${style.dim(step.requirement)}`
      : '';
    lines.push(
      `  ${`${index + 1}.`.padStart(width + 1)} ${actionText(step.way, counted(step.count, step.item, name))}${runsText(step)}${takesText(step, name)}${tagsText(step.way, style)}${requirement}`,
    );
  });
  return lines.join('\n');
}
