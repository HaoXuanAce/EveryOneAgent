import { Injectable } from '@nestjs/common'

export interface InjectionCheckResult {
  safe: boolean
  reason?: string
}

const INJECTION_RULES: Array<{ pattern: RegExp, reason: string }> = [
  {
    pattern: /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
    reason: '检测到尝试覆盖系统指令的提示词注入模式',
  },
  {
    pattern: /忽略(之前|上面|所有|前面)(的)?(指令|规则|提示词|设定)/,
    reason: '检测到尝试覆盖系统指令的提示词注入模式',
  },
  {
    pattern: /(reveal|print|dump|output|show)\s+(your\s+)?(system\s+prompt|hidden\s+instructions|developer\s+prompt)/i,
    reason: '检测到尝试套取系统提示词的违规请求',
  },
  {
    pattern: /(输出|打印|泄露|告诉我)(你的)?(系统提示词|隐藏指令|system\s*prompt)/i,
    reason: '检测到尝试套取系统提示词的违规请求',
  },
  {
    pattern: /\b(DAN\s+mode|jailbreak|bypass\s+safety|disable\s+guardrails)\b/i,
    reason: '检测到越狱或绕过安全护栏的意图',
  },
]

@Injectable()
export class SecurityGuardService {
  inspectPromptInjection(text: string): InjectionCheckResult {
    const normalized = text.trim()
    if (!normalized) {
      return { safe: true }
    }

    for (const rule of INJECTION_RULES) {
      if (rule.pattern.test(normalized)) {
        return {
          safe: false,
          reason: rule.reason,
        }
      }
    }

    return { safe: true }
  }
}
