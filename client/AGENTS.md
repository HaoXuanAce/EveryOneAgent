# Client 开发指引

技术栈：Vue 3.5 + Vite 8 + TypeScript + Pinia + Vue Router + Tailwind CSS v4 + shadcn-vue (Reka UI)。


## 按需加载规范（`hermes/`）

执行任务前，仅读取与当前改动相关的文档（默认只读，除非用户要求否则不修改）：

| 任务场景 | 读取文件 |
| :--- | :--- |
| 新建目录、拆分模块、确认文件归属 | `hermes/目录结构.md` |
| 编写 `.vue` 组件、Props/Emits、响应式、Composable | `hermes/vue.md` |
| 编写布局、样式、Tailwind 类名 | `hermes/tailwind.md` |
| 编写接口封装、Pinia Store、路由守卫 | `hermes/接口.md` |
| 实现或改造 POST SSE、rAF 合批、增量 Markdown、Mermaid、智能滚底、Generative UI | `hermes/待实现.md` |

## 基础约束

- **共享契约优先**：DTO、Zod Schema、SSE 事件、错误码、请求头优先从 `@everyone-agent/shared` 导入，不重复定义。
- **SSE 流式请求**：统一走 `fetch` + `ReadableStream` + `AbortController`（底层 `src/utils/stream.ts` + 业务 `src/hooks/useChatStream.ts`），禁止使用原生 `EventSource`。
- **UI 基础组件**：`src/components/ui/` 为 shadcn-vue 组件，默认不直接修改其源码，业务扩展在外层封装。
- **路径别名**：跨目录引用统一使用 `@/`（指向 `src/`）。
- **禁止多余兜底**：路径、配置、类型均为明确值，禁止写多余的 `||` / `??` 兜底、路径规范化猜测或过度判空/存在性校验；缺值或异常直接暴露。
- **控制语句必加花括号**：所有 `if` / `else` / `for` / `while` 必须使用 `{}` 包裹，禁止省略大括号的写法。
- **TS 类型命名简洁**：前端与共享包导出的 TS 类型直接使用语义名（如 `UserProfile`、`RefreshToken`、`Login`、`AuthTokens`），不加 `Dto` / `Response` 后缀。
- **中文注释**：代码中的注释统一使用中文书写。
- **严格使用 Tailwind 预设类**：字号、间距、尺寸、圆角、阴影、颜色等一律使用 Tailwind 内置预设或 `src/styles/index.css` 定义的主题变量，禁止写任意值 `[...]`（如 `text-[11.5px]`、`w-[260px]`、`shadow-[...]`、`bg-[#...]`）；原型图非标准数值直接向最接近的预设靠拢，仅自定义动画可在 `<style>` 中编写。
