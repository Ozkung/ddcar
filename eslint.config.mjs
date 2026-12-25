import coreWebVitals from 'eslint-config-next/core-web-vitals'
import typescript from 'eslint-config-next/typescript'

export default [
  {
    ignores: [
      '.next/**',
      'coverage/**',
      'node_modules/**',
      'public/sw.js',
      'public/workbox-*.js',
      'public/worker-*.js',
      'public/fallback-*.js',
      'next-env.d.ts',
    ],
  },
  ...coreWebVitals,
  ...typescript,
  {
    rules: {
      // The codebase already marks deliberate `any` with eslint-disable
      // comments; those were inert until this config existed. Keep them
      // meaningful without failing the build on the remaining cases.
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    // CommonJS scripts: require() is the module system here, not a smell.
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]
