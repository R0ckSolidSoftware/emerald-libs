export default {
  '*.{js,mjs,cjs,jsx,ts,tsx,mts,cts}': [
    'oxlint --deny-warnings',
    'oxfmt --no-error-on-unmatched-pattern',
  ],
  '*.{json,jsonc,yaml,yml,md,css,html}':
    'oxfmt --no-error-on-unmatched-pattern',
};
