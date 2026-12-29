/** A Minecraft formatting code: a colour, obfuscation, a style, or the reset. */
const COLOR_CODE = /§[0-9a-fk-or]/gi;
/** Splits text on its formatting codes, capturing each code's character. */
const COLOR_CODE_SPLIT = /§([0-9a-fk-or])/i;
/** The codes that end obfuscation: every colour, and `r`, which resets everything. */
const ENDS_OBFUSCATION = /^[0-9a-fr]$/i;

/**
 * Removes Minecraft formatting codes, the `Â` that a mis-decoded `§` leaves behind, and
 * control characters, which a terminal showing the text would act on.
 *
 * @param text - Text as NEU stores it.
 * @returns The plain text.
 */
export function stripColors(text: string): string {
  return text
    .replaceAll(COLOR_CODE, '')
    .replaceAll('Â', '')
    .replaceAll(/\p{Cc}/gu, '');
}

/**
 * Turns a name or a lore line into plain text, without the obfuscated decoration some
 * wear. Every other text uses {@link stripColors}, which keeps obfuscated text.
 *
 * @remarks
 * `§k` obfuscates text until a colour code or `§r` resets the formatting. Text that
 * starts and ends obfuscated, with visible text between, is decorated:
 * `§5§k§lM§5§lMage Outlaw§k§lM` reads `Mage Outlaw`, and `§c§l§ka§r §c§lSPECIAL §c§l§ka`
 * reads `SPECIAL`, without the spaces that set the decoration off. Any other obfuscated
 * text is part of the text, as in `§cSpooky Pie (Year §k69§c)` or
 * `§f§kObfuscated-1 §8§lBRONZE`.
 *
 * @param text - A name or a lore line as NEU stores it.
 * @returns The plain text.
 */
export function stripDecoration(text: string): string {
  let obfuscated = false;
  const runs: { text: string; obfuscated: boolean }[] = [];
  for (const [index, part] of text.split(COLOR_CODE_SPLIT).entries()) {
    // Odd parts are the codes the split captured; even parts are the text after each.
    if (index % 2 === 1) {
      if (part.toLowerCase() === 'k') {
        obfuscated = true;
      } else if (ENDS_OBFUSCATION.test(part)) {
        obfuscated = false;
      }
      continue;
    }
    if (part === '') {
      continue;
    }
    const last = runs.at(-1);
    if (last?.obfuscated === obfuscated) {
      last.text += part;
    } else {
      runs.push({ text: part, obfuscated });
    }
  }
  const inner = runs.slice(1, -1);
  const decorated =
    runs[0]?.obfuscated &&
    runs.at(-1)?.obfuscated &&
    inner.some((run) => !run.obfuscated && stripColors(run.text).trim() !== '');
  const plain = (kept: typeof runs) =>
    stripColors(kept.map((run) => run.text).join(''));
  return decorated ? plain(inner).trim() : plain(runs);
}

/** A rarity as lore and SkyShards write it, such as `Common` for `COMMON`. */
export const rarityName = (rarity: string) =>
  rarity[0] + rarity.slice(1).toLowerCase();
