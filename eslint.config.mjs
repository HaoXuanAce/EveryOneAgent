import antfu from '@antfu/eslint-config'
import betterTailwindcss from 'eslint-plugin-better-tailwindcss'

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
    rules: {
      'antfu/curly': 'off',
      'antfu/if-newline': 'off',
      'curly': ['error', 'all'],
      'style/brace-style': [
        'error',
        'stroustrup',
        { allowSingleLine: false },
      ],
    },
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
    files: ['client/**/*.vue', 'client/**/*.ts'],
    plugins: {
      'better-tailwindcss': betterTailwindcss,
    },
    settings: {
      'better-tailwindcss': {
        cwd: 'client',
        entryPoint: 'src/styles/index.css',
        callees: ['cn', 'cva'],
      },
    },
    rules: {
      'better-tailwindcss/enforce-consistent-class-order': 'error',
      'better-tailwindcss/no-unnecessary-whitespace': 'error',
      'better-tailwindcss/no-duplicate-classes': 'error',
      'better-tailwindcss/no-conflicting-classes': 'error',
    },
  },
  {
    files: ['client/**/*.vue'],
    rules: {
      'vue/no-v-html': 'off',
      'vue/block-order': [
        'error',
        {
          order: ['template', 'script', 'style'],
        },
      ],
    },
  },
)
