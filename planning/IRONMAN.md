# Ironman option for plans

## Goal

An Ironman profile can't buy from the Bazaar, the Auction House or other players, so a plan made for one must not choose those purchases. Once this ships, `itemPlan` takes an Ironman option that leaves them out.

It ships with the first import of market data, Bazaar and Auction House prices or player trades, and no such import exists yet. Until then the option would change no plan: Bazaar and Auction House holds only the [listed sources](../docs/ITEMS.md#item-ways) that enchanted books name, with no prices, and the snapshot has no player trades, so filtering them would only shorten lists of ways.

## Decisions

- **The option filters the market everywhere in a plan.** With it on, the planner drops Bazaar, Auction House and player-trade ways from its choices, from each step's other ways and from each material's ways, except the purchases the game allows Ironman. NPC shops and NPC trades stay open.
- **The same import gives market purchases a place in the choice rule.** The rule in [`itemPlan`'s doc comment](../packages/core/src/plan.ts) chooses no coin purchase from a market, so without a new rule a Booster Cookie's Bazaar way would only ever be listed.
- **The purchases Ironman is allowed are kept by hand.** No source marks them: the Hypixel items API, NEU and SkyHanni-REPO have no such flag, and the API's `can_auction` and `can_trade` only block items. The game allows two:
  - **Booster Cookies on the Bazaar.** This is the only Bazaar item open to Ironman, since the 0.11.4 update (2021-04-21).
  - **Cosmetics on the Auction House**, buy-only, through the Cosmetics Browser added in 0.23.5 (2025-10-10). Cosmetics stay out of plans altogether: nothing takes them as an input, and the game does not publish which items the browser shows.
- **Shen's Auction is listed, never chosen.** It has an Ironman version with half the stock, but it is an auction, not a purchase on demand, so no profile's plan chooses it. It is listed beside the item, and the option filters it like any other way. It is one of the Buy methods that wait for an import.

## Testing

- **The plan query, at its own interface.** Small catalogs cover a Bazaar way dropped from a plan's choices, other ways and material ways with the option on and kept with it off, a Booster Cookie's Bazaar way kept with the option on, and NPC shops and trades unaffected. Tests assert on the returned plan only.

## Required Research

- Whether any Bazaar item besides the Booster Cookie is open to Ironman. No source lists one, but none confirms the list is complete.
- Where market purchases sit in the choice rule. That depends on the prices the import brings.

## Out of Scope

- NPC purchase limits. They bind Ironman profiles hardest, but a plan's [totals are requirements, not a shopping list](../docs/ITEMS.md#plans).
