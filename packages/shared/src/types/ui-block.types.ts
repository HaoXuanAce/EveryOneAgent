/**
 * @fileoverview 前后端共享的知识库引用、历史快照节点与 Generative UI 卡片协议
 */

/** 知识库 RAG 或联网检索的单条引用来源（用于正文角标 `[1][2]` 与底部溯源列表） */
export interface CitationItem {
  /** 引用角标序号（从 1 开始，对应正文中的 `[1]`、`[2]`） */
  index: number
  /** 知识库文档唯一 ID */
  documentId: string
  /** 文档标题或来源名称 */
  title: string
  /** 命中的原文摘录片段 */
  excerpt: string
  /** 检索相关性得分（0 ~ 1，可选） */
  score?: number
  /** 命中内容所在页码（PDF 等分页文档适用，可选） */
  page?: number
  /** 外部来源链接或文档预览地址（可选） */
  url?: string
}

/** Time Travel 历史审计时间轴中的单个 Checkpoint 节点 */
export interface CheckpointItem {
  /** LangGraph 快照唯一 ID（用于回溯或分叉重算） */
  checkpointId: string
  /** 执行步数序号 */
  step: number
  /** 产生该快照的图节点名称 */
  node: string
  /** 该步骤的简要说明（用于前端时间轴展示） */
  summary: string
  /** 快照生成时间字符串（用于前端展示） */
  timestamp: string
  /** 是否允许用户从此历史节点发起分叉重算 */
  forkable: boolean
}

/** 表格列定义 */
export interface TableColumn {
  /** 列字段键名 */
  key: string
  /** 列头显示名称 */
  label: string
}

/** 统计图表卡片（柱状、折线、饼图、面积、散点、雷达） */
export interface ChartUiBlock {
  /** 卡片类型标识 */
  kind: 'chart'
  /** 图表子类型 */
  chartType: 'bar' | 'line' | 'pie' | 'area' | 'scatter' | 'radar'
  /** 图表标题（可选） */
  title?: string
  /** 图表渲染配置对象（如 ECharts option） */
  option: Record<string, unknown>
}

/** Mermaid 流程图 / 时序图 / 架构图卡片 */
export interface DiagramUiBlock {
  /** 卡片类型标识 */
  kind: 'diagram'
  /** 图形渲染引擎（当前默认 Mermaid） */
  engine: 'mermaid'
  /** 图形标题（可选） */
  title?: string
  /** Mermaid 源码文本 */
  code: string
}

/** 结构化数据表格卡片（大表支持凭取货码分页加载全量） */
export interface TableUiBlock {
  /** 卡片类型标识 */
  kind: 'table'
  /** 表格标题（可选） */
  title?: string
  /** 表格列定义列表 */
  columns: TableColumn[]
  /** 当前返回的表格行数据（大表时通常只返回首页样本行） */
  rows: Array<Record<string, unknown>>
  /** 全量数据总行数（配合分页展示，可选） */
  total?: number
  /** Store 大结果卸载取货码：行数过多时前端凭此分页拉取全量数据 */
  artifactKey?: string
}

/** Time Travel 历史节点审计与分叉时间轴卡片 */
export interface CheckpointTimelineUiBlock {
  /** 卡片类型标识 */
  kind: 'checkpoint_timeline'
  /** 历史 Checkpoint 节点列表 */
  checkpoints: CheckpointItem[]
}

/** 开放自定义扩展卡片（后续新增业务卡片无需修改底层协议） */
export interface CustomUiBlock {
  /** 卡片类型标识 */
  kind: 'custom'
  /** 前端组件注册表中的组件名称 */
  component: string
  /** 透传给自定义组件的 Props 对象 */
  props: Record<string, unknown>
}

/**
 * Generative UI 卡片载荷总联合类型
 * - `ChartUiBlock`：统计图表
 * - `DiagramUiBlock`：流程图 / 拓扑图
 * - `TableUiBlock`：结构化数据表格
 * - `CheckpointTimelineUiBlock`：历史快照时间轴
 * - `CustomUiBlock`：自定义扩展卡片
 */
export type UiBlockPayload
  = | ChartUiBlock
    | DiagramUiBlock
    | TableUiBlock
    | CheckpointTimelineUiBlock
    | CustomUiBlock
