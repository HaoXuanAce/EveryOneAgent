# 样式与 Tailwind CSS 规范

> 适用场景：编写页面布局、Tailwind CSS 类名、自定义样式与响应式适配。默认只读。

## 1. 基本原则

- **Tailwind 优先**：常规布局、间距、字号、圆角、阴影、交互态一律直接用 Tailwind 原子类，避免为简单样式额外写 `<style>`。
- **样式入口集中**：Tailwind 引入、CSS 变量、主题配置统一放 `src/styles/`，不要散落在各组件里定义全局样式。
- **组件样式必须隔离**：在 `.vue` 中写自定义 CSS 时，一律使用 `<style scoped>`，禁止裸写全局样式污染其他页面。

---

## 2. Tailwind 避坑（重点）

### 2.1 禁止动态拼接不完整的类名
Tailwind 在构建期按静态源码扫描类名，动态拼接会导致样式在打包后直接丢失。

```html
<!-- ❌ 避免：打包扫描不到 text-red-500 / text-green-500，样式失效 -->
<span :class="`text-${color}-500`">{{ status }}</span>

<!-- ✅ 推荐：写完整类名映射表 -->
<span :class="STATUS_CLASS_MAP[status]">{{ status }}</span>
```

```ts
const STATUS_CLASS_MAP: Record<Status, string> = {
  success: 'text-green-500 bg-green-50',
  error: 'text-red-500 bg-red-50',
}
```

### 2.2 不要滥用 `@apply`
- 同一段卡片/按钮样式在多处复用时，**优先抽成一个 Vue 公共组件**，而不是用 `@apply` 堆出一堆自定义 CSS 类名。
- `@apply` 仅用于极少数全局基础样式（如 `styles/` 下的基础排版或覆盖第三方组件）。

### 2.3 类名保持清晰顺序，避免一长串难以阅读
推荐按 **布局定位 → 尺寸间距 → 排版 → 背景边框 → 交互/动画** 顺序书写：

```html
<button class="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors">
  提交
</button>
```

---

## 3. 常见样式坏写法（避免）

- **禁止滥用 `!important`（含 Tailwind `!` 前缀）**：覆盖不了样式时先查优先级与结构，而不是暴力加 `!`。
- **禁止随意写死大尺寸像素值**：容器宽度优先用 `w-full max-w-xxx`、`flex-1`、`min-w-0`，避免小屏出现横向滚动条或内容被撑爆（Flex 子项截断文字时记得加 `min-w-0` + `truncate`）。
- **禁止到处硬编码零散色值**：如 `bg-[#3b81f5]`、`bg-[#3a82f6]`，统一使用 Tailwind 预设色板或 `styles/` 中定义的语义化主题变量（方便后续支持暗黑模式与换肤）。
- **谨慎使用 `:deep()`**：仅在确需穿透修改第三方 UI 组件库内部样式时使用，且必须限定在 `<style scoped>` 和当前组件的包裹类名下。
- **避免行内 `style` 与 Tailwind 混用**：除非是运行时动态计算值（如动态坐标 `left`/`top`、进度条百分比 `width`），否则不用 `:style`。