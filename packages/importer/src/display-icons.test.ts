import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '@r0cksolid/emerald-core';
import type { Snapshot } from '@r0cksolid/emerald-core';
import { checkDisplayIcons, digitTable } from './display-icons.ts';
import { fixtureManifest } from './manifest-fixture.test-helper.ts';
import type { FontGlyph } from './minecraft/glyphs.ts';

/**
 * Builds a manifest of no items whose digits are the given characters, each drawn from its
 * own cell of Minecraft's `ascii` sheet.
 *
 * @param chars - The digits.
 * @returns The manifest.
 */
function digitManifest(chars: string) {
  return fixtureManifest({
    digits: [...chars].map((char, column): FontGlyph => ({
      source: 'minecraft',
      char,
      cell: {
        texture: 'minecraft:font/ascii',
        columns: 16,
        rows: 16,
        column,
        row: 3,
      },
      ascent: 7,
      height: 8,
    })),
  });
}

describe('digitTable', () => {
  it('refuses a manifest that lacks a digit', () => {
    expect(() => digitTable(digitManifest('012345678'))).toThrow(/every digit/);
  });
});

describe('checkDisplayIcons', () => {
  it("refuses a snapshot whose digits differ from the manifest's", () => {
    const manifest = digitManifest('0123456789');
    const digits = digitTable(manifest);
    const snapshot: Snapshot = {
      schemaVersion: SCHEMA_VERSION,
      items: [],
      recipes: [],
      mobVariants: [],
      dropSources: [],
      islands: {},
      npcs: [],
      shards: [],
      collections: [],
      minedBlocks: [],
      skillActions: [],
      chestLoot: [],
      catacombs: { levels: [50], overflowXp: 75 },
      floorXp: [],
      mutations: [],
      plants: [],
      slayers: [],
      glyphs: {},
      digits: { ...digits, '7': digits['1'] },
      stats: {},
    };
    expect(() => checkDisplayIcons(snapshot, manifest)).toThrow(
      'Snapshot digits and manifest digits disagree.',
    );
  });
});
