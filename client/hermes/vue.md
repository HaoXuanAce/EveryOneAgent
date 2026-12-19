# Vue 3 开发规范

> 适用场景：编写 `.vue` 组件与 `hooks/` 组合式函数。默认只读。

## 1. 组件结构与命名

- 统一使用 `<script setup lang="ts">`。
- SFC 标签顺序固定：`template` → `script` → `style`。
- 组件文件名使用 `PascalCase`（如 `ChatMessageItem.vue`）
- 区分 `hooks/` 与 `utils/`：带响应式状态或生命周期的放 `hooks/`，无状态纯函数放 `utils/`。
- 页面私有组件就近放对应视图目录的 `components/`，跨页面复用组件放 `src/components/<Name>/`。

## 2. Props、Emits 与双向绑定

- `defineProps`、`defineEmits` 一律使用 TypeScript 类型声明，不写运行时对象声明。
- Vue 3.5 默认值直接用响应式 Props 解构，不再套 `withDefaults`：

```ts
const {
  loading = false,
  size = 'md',
} = defineProps<{
  title: string
  loading?: boolean
  size?: 'sm' | 'md' | 'lg'
}>()

const emit = defineEmits<{
  submit: [payload: { content: string }]
  cancel: []
}>()
```

- 双向绑定优先使用 `defineModel<T>()`，不手写 `modelValue` + `update:modelValue` 样板代码。
- 严禁直接修改 Props；子组件通过 `emit` 或 `defineModel` 通知父组件更新。
- 展示型/卡片类组件（如 `GenerativeUi/`）内部不直接发网络请求，操作统一 `emit('action', ...)` 交由外层或 Hook 处理。

## 3. 响应式与侦听器

- 优先用 `ref`，减少 `reactive`（避免整体替换或解构丢响应性）；大对象/大型只读列表用 `shallowRef`。
- 解构 Pinia Store 的 state / getter 必须用 `storeToRefs(store)`；actions 直接解构。
- `computed` 保持纯函数，禁止在 getter 中修改状态或发起请求。
- 能用 `computed` 派生的数据，不要用 `watch` 同步到另一个 `ref`。
- 明确依赖源时优先用 `watch`；需要立即执行且自动收集少量依赖时再用 `watchEffect`，并在回调中用 `onCleanup` 处理竞态。

## 4. 模板与渲染性能

- 禁止在同一元素上同时写 `v-if` 和 `v-for`，先用 `computed` 过滤或包一层 `<template>`。
- `v-for` 必须提供稳定唯一的 `key`（如 `id`），有增删重排的列表禁止用数组 `index`。
- 流式高频更新场景（如 SSE Token 输出）：
  - 优先用普通变量缓冲 + `requestAnimationFrame` 合批写入响应式状态，避免逐帧触发重绘。
  - 已闭合的静态内容块（如历史 Markdown 块）配合 `v-memo` 跳过重复 Diff。
- `v-html` 仅用于受信任或经过转义/安全配置的渲染结果（如 Markdown、Mermaid `securityLevel: 'strict'`），禁止直接渲染未转义用户输入。

## 5. 副作用与资源释放

- 组件或 Composable 中创建的副作用，必须在 `onBeforeUnmount` / `onScopeDispose` 中成对清理：
  - `window` / `document` 事件监听（滚动、键盘快捷键优先加 `{ passive: true }`）
  - `setTimeout` / `setInterval` / `requestAnimationFrame`
  - `AbortController`、SSE `ReadableStreamDefaultReader`、`ResizeObserver` / `IntersectionObserver`

## 6. TypeScript 约束

- 仓库启用 `erasableSyntaxOnly`：禁止使用 TS `enum` 与构造函数参数属性，改用 `as const` 对象 + 联合类型，或直接复用 `@everyone-agent/shared`。
- 纯类型引用使用 `import type`。
- 禁止无理由使用 `any`；外部未知数据先用 `unknown` 或共享 Zod Schema 校验后再使用。
