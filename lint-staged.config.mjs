export default {
  '*.{js,mjs,cjs,jsx,ts,tsx,mts,cts}': ['oxlint --deny-warnings', 'oxfmt'],
  '*.{json,jsonc,yaml,yml,md,css,html}':
    'oxfmt --no-error-on-unmatched-pattern',
};
