import {
  type FusionOption,
  type Item,
  type ItemPlan,
  type PlanStep,
  type Way,
} from '@r0cksolid/emerald-core';
import {
  durationText,
  fusionOptionLines,
  METHOD_NAMES,
  NO_WAY,
  number,
  tagsText,
  waySections,
  type WayNamer,
} from './format-ways.ts';
import * as style from './style.ts';

/** Where a step's way comes from, such as `Kat`, `Trade` or `Buy from Oringo`. */
function wayName(way: Way): string {
  switch (way.evidence) {
    case 'recipe':
      if (way.record.kind === 'npc')
        return `Buy from ${way.record.seller.displayName}`;
      if (way.record.kind === 'trade') return 'Trade';
      return METHOD_NAMES[way.method];
    case 'drop':
    case 'collection':
    case 'hunt':
    case 'fusion':
    case 'listed':
      return METHOD_NAMES[way.method];
  }
}

/** What a step takes over all its runs, such as `128 × RAW_CHICKEN, 10,000 coins · 1d`. */
function takesText({
  inputs,
  currencies,
  coins,
  durationSeconds,
}: PlanStep): string {
  const costs = [
    ...[...inputs, ...currencies].map(
      ({ id, count }) => `${number(count)} × ${id}`,
    ),
    ...(coins > 0 ? [`${number(coins)} coins`] : []),
  ].join(', ');
  return [
    ...(costs ? [costs] : []),
    ...(durationSeconds > 0 ? [durationText(durationSeconds)] : []),
  ].join(' · ');
}

/** A shard's fusion options under a heading at `indent`; nothing when it has none. */
function fusionOptionsSection(
  options: readonly FusionOption[] | undefined,
  indent: string,
): string[] {
  if (!options) return [];
  return [
    `${indent}${style.heading('Fusion options')}`,
    ...fusionOptionLines(options).map((line) => `${indent}  ${line}`),
  ];
}

/**
 * Prints an item's plan as text: numbered steps, inputs first, each with its way, runs and
 * tags, then what it takes and its unlock requirement; then the materials, each with its
 * ways as `emerald ways` lists them, and a collection item with what buying it instead would
 * cost; an attribute shard, as a step or a material, ends with its fusion options; then
 * the totals that are not zero, labelled as base values. A section with nothing in it is
 * left out. Items are named by id, so one can be passed straight to `emerald ways` or
 * `emerald plan`.
 *
 * @param item - The item planned, for the title line.
 * @param count - How many of it the plan is for.
 * @param plan - Its plan, as the plan query answers it.
 * @param places - Where an NPC offer's seller is, for the materials' way lines.
 */
export function formatPlan(
  item: Pick<Item, 'id' | 'displayName'>,
  count: number,
  plan: ItemPlan,
  places: Pick<WayNamer, 'npcOf'>,
): string {
  // Materials' ways name items by id, as the rest of the plan does.
  const names: WayNamer = { named: (id) => id, npcOf: places.npcOf };
  const lines = [
    style.title(`${number(count)} × ${item.id}  ${item.displayName}`),
  ];
  const { steps, materials, totals } = plan;
  if (steps.length > 0) lines.push('', style.heading('Steps'));
  const width = String(steps.length).length;
  steps.forEach((step, index) => {
    const runs = `${number(step.runs)} run${step.runs === 1 ? '' : 's'}`;
    const indent = ' '.repeat(width + 4);
    const takes = takesText(step);
    lines.push(
      `  ${`${index + 1}.`.padStart(width + 1)} ${number(step.count)} × ${step.item} · ${wayName(step.way)}, ${runs}${tagsText(step.way, style)}`,
      ...(takes ? [`${indent}${takes}`] : []),
      ...(step.requirement ? [`${indent}${style.dim(step.requirement)}`] : []),
      ...fusionOptionsSection(step.fusionOptions, indent),
    );
  });
  if (materials.length > 0) lines.push('', style.heading('Materials'));
  for (const material of materials) {
    const sections = waySections(material.ways, style, names);
    const bought = material.purchase;
    const buy = bought
      ? ` · ${style.dim(`or buy for ${number(bought.coins)} coins from ${bought.offer.seller.displayName}`)}`
      : '';
    lines.push(
      `  ${number(material.count)} × ${material.item}${buy}`,
      ...(sections.length === 0 ? [`    ${NO_WAY}`] : []),
      ...sections.flatMap(({ heading, lines: ways }) => [
        `    ${style.heading(heading)}`,
        ...ways.map((line) => `      ${line}`),
      ]),
      ...fusionOptionsSection(material.fusionOptions, '    '),
    );
  }
  const totalLines = [
    ...(totals.coins > 0 ? [`  Coins: ${number(totals.coins)}`] : []),
    ...totals.currencies.map(({ id, count }) => `  ${id}: ${number(count)}`),
    ...(totals.durationSeconds > 0
      ? [`  Station time: ${durationText(totals.durationSeconds)}`]
      : []),
  ];
  if (totalLines.length > 0)
    lines.push('', style.heading('Totals, at base values'), ...totalLines);
  return lines.join('\n');
}
