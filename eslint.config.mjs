import antfu from '@antfu/eslint-config'

export default antfu(
  {
    vue: true,
    typescript: true,
    stylistic: {
      indent: 2,
      quotes: 'single',
      semi: false,
    },
    markdown: false,
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      'client/src/components/ui/**',
      'pnpm-lock.yaml',
      '**/*.md',
    ],
  },
  {
    files: ['server/**/*.ts'],
    rules: {
      // NestJS DI relies on runtime class imports for emitDecoratorMetadata
      'ts/consistent-type-imports': 'off',
      'node/prefer-global/process': 'off',
    },
  },
  {
    files: ['client/**/*.vue'],
    rules: {
      'vue/no-v-html': 'off',
    },
  },
)
