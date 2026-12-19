# Server 开发指引

技术栈：NestJS 11 + TypeScript + RxJS + LangGraph.js v1.8+ + Zod v4 + PostgreSQL (`pg` + `PostgresSaver`) + Redis (`ioredis`)。

## 按需加载规范（`hermes/`）

执行任务前，仅读取与当前改动相关的文档（默认只读，除非用户要求否则不修改）：

| 任务场景 | 读取文件 |
| :--- | :--- |
| 新建目录、拆分模块、确认分层与文件归属 | `hermes/目录结构.md` |

## 基础约束

- **共享契约优先**：DTO、Zod Schema、SSE 事件、错误码、请求头统一从 `@everyone-agent/shared` 导入，不重复定义。
- **环境配置**：按 `NODE_ENV` 直接加载 `.env.${NODE_ENV}.local` 与 `.env.${NODE_ENV}`，启动期通过 `src/config/env.schema.ts` 做 Fail-Fast 校验。
- **LangGraph v1.8 现代 API**：使用 `StateSchema`、`MessagesValue`、`ReducedValue`、`UntrackedValue`、`StateGraph({ state, input, output, context })`、`AIMessage.isInstance()`、`isInterrupted()`；禁用旧 API（`Annotation.Root`、`MessagesAnnotation`、`createReactAgent`）。
- **禁止多余兜底**：路径、配置、类型均为明确值，禁止写多余的 `||` / `??` 兜底、猜测式转换或过度判空/存在性校验；缺值或异常直接暴露。
- **中文日志与提示**：后端所有日志输出（`logger.*`）、异常说明与启动报错统一使用简洁中文。
- **控制语句必加花括号**：所有 `if` / `else` / `for` / `while` 必须使用 `{}` 包裹，禁止省略大括号的写法。
