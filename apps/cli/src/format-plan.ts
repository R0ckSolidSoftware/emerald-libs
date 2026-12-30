import { stripVTControlCharacters } from 'node:util';
import { forgeReduction, forgeTime } from '@r0cksolid/emerald-core';
import type {
  ForgeSetup,
  ItemPlan,
  PlanMaterial,
  PlanStep,
  StepWay,
  Way,
} from '@r0cksolid/emerald-core';
import {
  durationText,
  firstWay,
  fusionOptionLines,
  METHOD_NAMES,
  number,
  plural,
  tagsText,
  waySource,
} from './format-ways.ts';
import { textNamer } from './namer.ts';
import type { Name, NameLookups } from './namer.ts';
import * as style from './style.ts';

/** A count of an item, such as `128 Raw Chicken`. */
const counted = (count: number, id: string, name: Name) =>
  `${number(count)} ${name(id)}`;

/** How many of a method's sources a Gather line names before `+N more`. */
const SOURCES_SHOWN = 2;

/**
 * A material's {@link firstWay} in a few words: its method, then up to two of that method's
 * distinct sources, as {@link waySource} names them, and how many more, such as `Mob drops:
 * Enderman, Zealot +N more`; `no known way` when it has none.
 */
function gatherText(ways: readonly Way[], name: Name): string {
  const first = firstWay(ways);
  if (!first) {
    return 'no known way';
  }
  const sources = [
    ...new Set(
      ways
        .filter((way) => way.method === first.method)
        .map((way) => waySource(way, name))
        .filter(Boolean),
    ),
  ];
  const method = METHOD_NAMES[first.method];
  if (sources.length === 0) {
    return method;
  }
  const more =
    sources.length > SOURCES_SHOWN
      ? ` +${sources.length - SOURCES_SHOWN} more`
      : '';
  return `${method}: ${sources.slice(0, SOURCES_SHOWN).join(', ')}${more}`;
}

/** A step's way as a verb around the item it makes, such as `Buy 640 Flint from Pat`. */
function actionText(way: StepWay, item: string): string {
  if (way.evidence === 'fusion') {
    return `Fuse ${item}`;
  }
  const { record } = way;
  switch (record.kind) {
    case 'craft':
      return `Craft ${item}`;
    case 'forge':
      return `Forge ${item}`;
    case 'kat':
      return `Upgrade with Kat to ${item}`;
    case 'anvil':
      return `Combine ${item}`;
    case 'brew':
      return `Brew ${item}`;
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
 * joined by `+`, as the planned fusion option names it. A plan's steps have all their costs
 * listed, so one with none, an NPC's free offer, is ` ← free`.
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
  const costs = [...items, ...(coins > 0 ? [plural(coins, 'coin')] : [])];
  return [
    ` ← ${costs.join(', ') || 'free'}`,
    ...(durationSeconds > 0 ? [` · ${durationText(durationSeconds)}`] : []),
  ].join('');
}

/**
 * A fuse step's other pairs, as {@link fusionOptionLines} prints them, each led by `or`
 * and indented by `indent`, cheapest first. The pair the step takes is left out, so a step
 * with no other pairs has no lines. The core bounds how many pairs a step lists
 * (`FUSION_OPTIONS`), so every other one is printed. Only a fuse step lists them: the core
 * also gives fusion options to some shard steps that buy or craft, and under those an `or`
 * pair would read as another way to do that step.
 */
function otherPairLines(step: PlanStep, name: Name, indent: string): string[] {
  if (step.way.evidence !== 'fusion') {
    return [];
  }
  const others = (step.fusionOptions ?? []).filter(({ planned }) => !planned);
  return fusionOptionLines(others, name).map(
    ({ text }) => `${indent}${style.dim('or')} ${text}`,
  );
}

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
      ? ` · ${style.dim(`or buy for ${plural(bought.coins, 'coin')} from ${bought.offer.seller.displayName}`)}`
      : '';
    const pad = ' '.repeat(nameWidth - shownWidth(shown));
    return `  ${count.padStart(countWidth)}  ${shown}${pad}  ${gatherText(material.ways, name)}${buy}`;
  });
}

/** A requirement without the `Requires` its text opens with, as Needs lists it. */
export const needed = (requirement: string) =>
  requirement.replace(/^Requires:?\s*/, '');

/** What a plan's steps need unlocked, as Needs lists it: each requirement once, in step order. */
export const needsOf = (steps: readonly PlanStep[]): readonly string[] => [
  ...new Set(
    steps.flatMap((step) =>
      step.requirement ? [needed(step.requirement)] : [],
    ),
  ),
];

/**
 * The forge time of a plan's forge steps for a setup, such as `11d 9h forge time (7 slots,
 * −47.5%)`, the percentage to one decimal and left out when it is 0; nothing when the plan
 * has no forge step.
 */
function forgeText(plan: ItemPlan, setup: ForgeSetup): string[] {
  const { seconds, steps } = forgeTime(plan, setup);
  if (steps.length === 0) {
    return [];
  }
  const reduction = forgeReduction(setup);
  const details = [
    plural(setup.slots, 'slot'),
    ...(reduction > 0
      ? [`−${reduction.toLocaleString('en', { maximumFractionDigits: 1 })}%`]
      : []),
  ].join(', ');
  return [`${durationText(seconds)} forge time ${style.dim(`(${details})`)}`];
}

/**
 * Prints an item's plan as text, the answer first: its title, then one line of what the
 * plan takes in coins, currencies, station time, steps and materials, at base values, with
 * the forge time after the station time when `forge` is given and the plan has a forge
 * step, as `forgeTime` gives it; then
 * Needs, each step's unlock requirement once, in step order; then Gather, each material on
 * one line with its count, its name and its first way in taxonomy order, and for a
 * collected item an NPC sells, what buying it instead would cost; then the numbered
 * Steps, inputs first, each led by its verb, a fuse step's other pairs indented under it.
 * A section with nothing in it is left out. Items are named as {@link textNamer} names
 * them.
 *
 * @param id - The item planned, for the title line.
 * @param count - How many of it the plan is for.
 * @param plan - Its plan, as the plan query answers it.
 * @param catalog - Where names come from.
 * @param forge - The player's Forge, for the forge time; leave it out for none.
 */
export function formatPlan(
  id: string,
  count: number,
  plan: ItemPlan,
  catalog: NameLookups,
  forge?: ForgeSetup,
): string {
  const namer = textNamer(catalog);
  const name = namer.named;
  const { steps, materials, totals } = plan;
  const times = [
    ...(totals.durationSeconds > 0
      ? [`${durationText(totals.durationSeconds)} station time`]
      : []),
    ...(forge ? forgeText(plan, forge) : []),
  ].join(', ');
  const costs = [
    ...(totals.coins > 0 ? [plural(totals.coins, 'coin')] : []),
    ...totals.currencies.map((each) => counted(each.count, each.id, name)),
    ...(times ? [times] : []),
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

  const needs = needsOf(steps);
  if (needs.length > 0) {
    lines.push('', style.heading('Needs'), `  ${needs.join(' · ')}`);
  }

  if (materials.length > 0) {
    lines.push(
      '',
      style.heading('Gather'),
      ...gatherLines(materials, name),
      `  ${style.dim('Every way to get one: emerald ways <name>')}`,
    );
  }

  if (steps.length > 0) {
    lines.push('', style.heading('Steps'));
  }
  const width = String(steps.length).length;
  steps.forEach((step, index) => {
    const requirement = step.requirement
      ? `  ${style.dim(step.requirement)}`
      : '';
    lines.push(
      `  ${`${index + 1}.`.padStart(width + 1)} ${actionText(step.way, counted(step.count, step.item, name))}${runsText(step)}${takesText(step, name)}${tagsText(step.way, style)}${requirement}`,
      ...otherPairLines(step, name, ' '.repeat(width + 4)),
    );
  });
  return lines.join('\n');
}
