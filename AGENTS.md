# EveryOneAgent 开发指引

pnpm Workspace Monorepo：`client/`（Vue 3 前端）+ `server/`（NestJS + LangGraph 后端）+ `packages/shared/`（前后端共享契约）。

## 子包指引（改动前先读对应文档）

| 涉及目录 | 必读文档 |
| :--- | :--- |
| `client/`（前端页面、组件、样式、Store、SSE 客户端） | `client/AGENTS.md` |
| `server/`（后端接口、数据库、Redis、LangGraph、鉴权） | `server/AGENTS.md` |

## 常用命令（根目录执行）

- `pnpm dev`：并行启动 `shared` + `server` + `client`
- `pnpm build`：按依赖拓扑构建全部包
- `pnpm build:shared`：修改 `packages/shared/` 后单独编译（ESM + CJS）
- `pnpm lint` / `pnpm lint:fix`：全仓 ESLint 检查与修复
- `pnpm commit`：交互式规范提交

## 全局约束

- **共享契约单一来源**：DTO、Zod Schema、SSE 事件、错误码、请求头统一维护在 `packages/shared/src/`；改动后须同步构建 `dist/esm` 与 `dist/cjs`。
- **禁止多余兜底**：路径、配置、类型均为明确值，不写多余的 `||` / `??` 兜底、猜测式转换或过度判空/存在性校验；缺值或异常直接暴露。
- **控制语句必加花括号**：所有 `if` / `else` / `for` / `while` 必须使用 `{}` 包裹，禁止省略大括号的写法。
- **规范文档只读**：各子包 `hermes/` 下的规范文档默认只读，日常迭代不主动修改。
- 写注释的时候用中文书写
