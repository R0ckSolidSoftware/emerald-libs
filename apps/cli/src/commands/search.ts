import { defineCommand, readOption, wholeNumber } from './command.ts'
import { formatSearch } from '../text/format-search.ts'

/**
 * `emerald search <query>...`: finds items by name or id, ranked as the core's search ranks
 * them, so a person or an agent can find the id `emerald ways` takes.
 */
export const search = defineCommand({
  name: 'search',
  summary: 'Find items by name or id.',
  argument: { name: 'query', variadic: true },
  examples: ['emerald search hyperion', 'emerald search leg bee'],
  options: {
    json: {
      type: 'boolean',
      description: 'Print the search page as JSON.',
    },
    limit: {
      type: 'string',
      value: 'n',
      default: '25',
      description: 'The most rows to print.',
    },
    offset: {
      type: 'string',
      value: 'n',
      default: '0',
      description: 'How many of the best rows to skip, for the next page.',
    },
  },
  read: ({ json, ...given }) => ({
    json,
    limit: readOption(given, 'limit', wholeNumber(1)),
    offset: readOption(given, 'offset', wholeNumber(0)),
  }),
  async run({ values, argument, catalog }) {
    const page = catalog.items.search(argument, values.limit, values.offset)
    if (values.json) {
      console.log(JSON.stringify(page, null, 2))
    } else if (page.rows.length > 0) {
      console.log(formatSearch(page))
    }
  },
})
