// How emerald writes amounts, for the commands' text and the interactive mode alike.

/**
 * A count or amount with thousands separators, such as `1,024`. A price can be a fraction,
 * such as `4.5`; 15 digits show it whole without the noise of adding fractions up. A whole
 * number is grouped here, since starting up Intl would be a tenth of a short command's time.
 */
export const number = (value: number) =>
  Number.isSafeInteger(value)
    ? String(value).replaceAll(/\B(?=(?:\d{3})+$)/g, ',')
    : value.toLocaleString('en', Number.isInteger(value) ? {} : { maximumSignificantDigits: 15 })

/** The noun for an amount: plural unless the amount prints as one, such as `steps`. */
export const nounFor = (amount: number, noun: string) => (number(amount) === '1' ? noun : `${noun}s`)

/** An amount and its {@link nounFor}, such as `19 steps`. */
export const plural = (amount: number, noun: string) => `${number(amount)} ${nounFor(amount, noun)}`
