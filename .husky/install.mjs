// Installs hooks for developer checkouts without requiring Husky in production installs.
if (process.env.HUSKY !== '0' && process.env.NODE_ENV !== 'production') {
  const { default: husky } = await import('husky');
  const result = husky();
  if (result) {
    throw new Error(result);
  }
}
