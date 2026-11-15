import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, type Snapshot } from '@r0cksolid/emerald-core';
import { checkDisplayIcons, digitTable } from './display-icons.ts';
import { createManifest } from './manifest.ts';
import type { FontGlyph } from './minecraft/glyphs.ts';
import { FIXTURE_UNIFONT } from './minecraft/mojang-fixture.test-helper.ts';

const sources = {
  neuRevision: 'a'.repeat(40),
  minecraft: {
    version: '26.3',
    jarUrl: `https://piston-data.mojang.com/v1/objects/${'b'.repeat(40)}/client.jar`,
    jarSha1: 'b'.repeat(40),
  },
  hypixel: {
    deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
    packFormat: 97,
    url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
    sha1: 'c'.repeat(40),
  },
};

/**
 * Builds a manifest of no items whose digits are the given characters, each drawn from its
 * own cell of Minecraft's `ascii` sheet.
 *
 * @param chars - The digits.
 * @returns The manifest.
 */
function digitManifest(chars: string) {
  return createManifest([], new Map(), sources, FIXTURE_UNIFONT, {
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
      dropSources: [],
      shards: [],
      collections: [],
      mutations: [],
      plants: [],
      glyphs: {},
      digits: { ...digits, '7': digits['1'] },
      stats: {},
    };
    expect(() => checkDisplayIcons(snapshot, manifest)).toThrow(
      'Snapshot digits and manifest digits disagree.',
    );
  });
});
