/**
 * 数学/理科答案等价判题与解析结论核对模块（纯函数、无外部依赖、兼容 Node 22 原生 TS 测试）
 */

const UNIT_PATTERN =
  /(?:平方米|平方厘米|平方分米|平方毫米|平方千米|立方米|立方厘米|立方分米|公顷|公里|千米|厘米|分米|毫米|小时|分钟|毫升|千克|cm\^2|m\^2|dm\^2|mm\^2|km\^2|cm²|m²|dm²|mm²|km²|cm\^3|m\^3|cm³|m³|min|hr|kg|ml|cm|dm|mm|km|℃|°|天|时|分|秒|元|角|米|克|吨|升|个|人|辆|名|本|支|棵|只|台|件|块|条|张|页|次|倍|度|h|s|m|g|t|l)$/i;

export function stripAnswerWrappers(raw: string): string {
  let s = String(raw ?? '').trim();
  if (!s) return '';

  // 去掉开头的“答：”或“参考答案：”
  s = s.replace(/^(?:答|参考答案|标准答案|正确答案|结果)\s*[:：]?\s*/i, '');

  // 去掉 LaTeX 分隔符与修饰命令
  s = s
    .replace(/\$\$/g, '')
    .replace(/\$/g, '')
    .replace(/\\left\s*/g, '')
    .replace(/\\right\s*/g, '')
    .replace(/\\(?:text|mathrm|mathbf|textbf|operatorname)\s*\{([^}]*)\}/g, '$1')
    .replace(/\\[,;!]/g, ' ');

  // 统一全角符号、Unicode 减乘除与空白
  s = s
    .replace(/[−－–—]/g, '-')
    .replace(/[＋]/g, '+')
    .replace(/[×·⋅]/g, '*')
    .replace(/\\times/g, '*')
    .replace(/\\cdot/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/\\div/g, '/')
    .replace(/[％]/g, '%')
    .replace(/[＝]/g, '=')
    .replace(/[（]/g, '(')
    .replace(/[）]/g, ')')
    .replace(/[，]/g, ',')
    .replace(/[。．]/g, '.')
    .replace(/[；;]/g, '')
    .replace(/\.$/, '')
    .trim();

  return s;
}

export function stripTrailingUnits(text: string): string {
  let s = text.trim();
  // 去掉末尾括号里的单位说明（如 "(天)"）
  s = s.replace(/\s*\(\s*(?:天|小时|时|分钟|分|秒|h|hr|min|s|米|厘米|元|个|人|辆|克|千克|kg|cm|m|km)\s*\)\s*$/i, '');

  // 循环剥离尾部单位，最多 2 次
  for (let i = 0; i < 2; i += 1) {
    const match = s.match(UNIT_PATTERN);
    if (!match) break;
    const prefix = s.slice(0, match.index).trim();
    if (!prefix) break;
    // 确保前面确实是数字、字母、右括号或百分号（避免把中文词汇尾字剥掉）
    if (/[0-9a-zA-Z)%]/.test(prefix[prefix.length - 1])) {
      s = prefix;
    } else {
      break;
    }
  }
  return s.trim();
}

export function normalizeFractionSyntax(text: string): string {
  let s = text;
  // 处理 \frac{a}{b}（支持单层嵌套括号/大括号重复展开）
  const fracRe = /\\d?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g;
  for (let i = 0; i < 4 && fracRe.test(s); i += 1) {
    s = s.replace(fracRe, '(($1)/($2))');
  }
  // 处理 \frac12 这类无括号简写
  s = s.replace(/\\d?frac\s*([0-9])\s*([0-9])/g, '(($1)/($2))');
  // 处理百分数 50% -> (50/100)
  s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, '(($1)/100)');
  return s;
}

function stripLeadingAssignment(text: string): string {
  const m = text.match(/^[a-zA-Z]\s*=\s*(.+)$/);
  return m ? m[1].trim() : text;
}

interface Token {
  type: 'num' | 'var' | 'op' | 'lparen' | 'rparen';
  value: string;
}

function tokenizeMathExpr(raw: string): Token[] | null {
  const cleaned = normalizeFractionSyntax(stripTrailingUnits(stripAnswerWrappers(raw)))
    .replace(/\s+/g, '');
  if (!cleaned) return null;
  // 含中文、逗号、等号等非纯代数表达式直接返回 null
  if (/[^0-9a-zA-Z+\-*/^().]/.test(cleaned)) return null;

  const baseTokens: Token[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/[0-9.]/.test(ch)) {
      let j = i;
      let dotCount = 0;
      while (j < cleaned.length && /[0-9.]/.test(cleaned[j])) {
        if (cleaned[j] === '.') dotCount += 1;
        j += 1;
      }
      if (dotCount > 1) return null;
      const numStr = cleaned.slice(i, j);
      if (numStr === '.') return null;
      baseTokens.push({ type: 'num', value: numStr });
      i = j;
    } else if (/[a-zA-Z]/.test(ch)) {
      baseTokens.push({ type: 'var', value: ch.toLowerCase() });
      i += 1;
    } else if ('+-*/^'.includes(ch)) {
      baseTokens.push({ type: 'op', value: ch });
      i += 1;
    } else if (ch === '(') {
      baseTokens.push({ type: 'lparen', value: '(' });
      i += 1;
    } else if (ch === ')') {
      baseTokens.push({ type: 'rparen', value: ')' });
      i += 1;
    } else {
      return null;
    }
  }

  // 插入隐式乘号：4x -> 4*x, 2(x-1) -> 2*(x-1), )( -> )*(, x( -> x*(, xy -> x*y
  const out: Token[] = [];
  for (let idx = 0; idx < baseTokens.length; idx += 1) {
    const cur = baseTokens[idx];
    if (idx > 0) {
      const prev = baseTokens[idx - 1];
      const prevIsVal = prev.type === 'num' || prev.type === 'var' || prev.type === 'rparen';
      const curStartsVal = cur.type === 'var' || cur.type === 'lparen' || cur.type === 'num';
      if (
        prevIsVal &&
        curStartsVal &&
        !(prev.type === 'num' && cur.type === 'num')
      ) {
        out.push({ type: 'op', value: '*' });
      }
    }
    out.push(cur);
  }
  return out;
}

/**
 * 安全的递归下降代数表达式求值器（绝不使用 eval / new Function）
 */
export function evaluateAlgebraicExpr(
  expr: string,
  vars: Record<string, number>,
): number | null {
  const tokens = tokenizeMathExpr(expr);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (peek()?.type === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseUnary();
    if (left === null) return null;
    while (peek()?.type === 'op' && (peek()!.value === '*' || peek()!.value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      if (right === null) return null;
      if (op === '/') {
        if (Math.abs(right) < 1e-12) return null;
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parseUnary = (): number | null => {
    if (peek()?.type === 'op' && peek()!.value === '+') {
      consume();
      return parseUnary();
    }
    if (peek()?.type === 'op' && peek()!.value === '-') {
      consume();
      const val = parseUnary();
      return val === null ? null : -val;
    }
    return parsePower();
  };

  const parsePower = (): number | null => {
    const base = parsePrimary();
    if (base === null) return null;
    if (peek()?.type === 'op' && peek()!.value === '^') {
      consume();
      const exp = parseUnary();
      if (exp === null) return null;
      const res = Math.pow(base, exp);
      return Number.isFinite(res) ? res : null;
    }
    return base;
  };

  const parsePrimary = (): number | null => {
    const tok = peek();
    if (!tok) return null;
    if (tok.type === 'num') {
      consume();
      const num = Number(tok.value);
      return Number.isFinite(num) ? num : null;
    }
    if (tok.type === 'var') {
      consume();
      if (!(tok.value in vars)) return null;
      return vars[tok.value];
    }
    if (tok.type === 'lparen') {
      consume();
      const inner = parseExpr();
      if (inner === null || peek()?.type !== 'rparen') return null;
      consume();
      return inner;
    }
    return null;
  };

  const value = parseExpr();
  if (value === null || pos !== tokens.length || !Number.isFinite(value)) return null;
  return value;
}

const TEST_VAR_VECTORS: number[][] = [
  [2.31, 3.17, 1.93, 4.11, 2.77],
  [-1.73, 2.41, -3.19, 1.57, -2.09],
  [5.19, -2.83, 4.07, -1.63, 3.53],
  [-3.47, -1.91, 2.69, 3.89, -4.13],
  [7.13, 4.61, -2.27, -3.31, 1.47],
];

function collectExprVars(tokens: Token[]): string[] {
  const vars = new Set<string>();
  for (const t of tokens) {
    if (t.type === 'var') vars.add(t.value);
  }
  return Array.from(vars).sort();
}

export function isAnswerEquivalent(userRaw: string, expectedRaw: string): boolean {
  const uWrap = stripAnswerWrappers(userRaw);
  const eWrap = stripAnswerWrappers(expectedRaw);
  if (!uWrap || !eWrap) return false;

  // 1. 直接归一化比较（忽略大小写与空白）
  const normCompact = (s: string) => s.toLowerCase().replace(/\s+/g, '');
  if (normCompact(uWrap) === normCompact(eWrap)) return true;

  // 2. 去掉单侧变量赋值前缀（如 "m = -3" vs "-3"）与尾部常见单位（如 "6" vs "6 天"）
  const uCore = stripTrailingUnits(stripLeadingAssignment(uWrap));
  const eCore = stripTrailingUnits(stripLeadingAssignment(eWrap));
  if (!uCore || !eCore) return false;
  if (normCompact(uCore) === normCompact(eCore)) return true;

  // 3. 数值/代数表达式 5 组向量等价性检测（如 -4x+30 === 30-4x, 0.5 === \frac{1}{2}）
  const uToks = tokenizeMathExpr(uCore);
  const eToks = tokenizeMathExpr(eCore);
  if (!uToks || !eToks) return false;

  const uVars = collectExprVars(uToks);
  const eVars = collectExprVars(eToks);
  const allVars = Array.from(new Set([...uVars, ...eVars])).sort();
  if (allVars.length > 5) return false;

  for (let round = 0; round < TEST_VAR_VECTORS.length; round += 1) {
    const varMap: Record<string, number> = {};
    allVars.forEach((v, idx) => {
      varMap[v] = TEST_VAR_VECTORS[round][idx];
    });
    const uVal = evaluateAlgebraicExpr(uCore, varMap);
    const eVal = evaluateAlgebraicExpr(eCore, varMap);
    if (uVal === null || eVal === null) return false;
    const tol = 1e-6 * Math.max(1, Math.abs(uVal), Math.abs(eVal));
    if (Math.abs(uVal - eVal) > tol) return false;
  }
  return true;
}

/**
 * 从错题的 wrongAnswer 描述文本中尽量提取出学生实际手写的简短核心答案
 */
export function extractStudentCoreAnswer(wrongAnswerText: string): string {
  const raw = String(wrongAnswerText ?? '').trim();
  if (!raw) return '';
  if (/未作答|空白|未填|无作答|卡壳|不会/.test(raw)) return '';

  // 常见前缀：“学生作答：xxx”、“原错解：xxx”、“误选 xxx”
  const prefixed = raw.match(
    /(?:学生(?:手写)?(?:原)?答案|学生作答|原错解|原答案|手写答案|实际作答|你的作答|误写为|误选|写成|填了?)\s*[:：]?\s*([^\n，,；;。]+)/,
  );
  if (prefixed && prefixed[1]) {
    return prefixed[1].trim();
  }

  // 若本身就是简短答案（无大段中文解释）
  const firstPart = raw.split(/[；;，,。]/)[0].trim();
  if (firstPart.length <= 32 && !/错因|漏|忘记|粗心|没有/.test(firstPart)) {
    return firstPart;
  }
  return '';
}

/**
 * 从解析文本末尾提取显式“重新核对/最终正确答案”结论，用于纠偏自相矛盾的 correctAnswer 字段
 */
export function extractReconciledFinalAnswer(solutionSteps: string[]): string | null {
  if (!Array.isArray(solutionSteps) || solutionSteps.length === 0) return null;
  const fullText = solutionSteps.join('\n').trim();
  if (!fullText) return null;

  const patterns = [
    /最终正确答案(?:应为|为|是)\s*[:：]?\s*([^。；;\n?？]+)/g,
    /(?:正确答案|正确结果)(?:应为|为|是)\s*[:：]?\s*([^。；;\n?？]+)/g,
    /检查无误[，,]\s*(?:故|所以|因此)?\s*([^。；;\n?？]+)/g,
  ];

  for (const re of patterns) {
    let lastMatch: string | null = null;
    for (const m of fullText.matchAll(re)) {
      if (m[1]) lastMatch = m[1].trim();
    }
    if (lastMatch) {
      const cleaned = lastMatch.replace(/^[为是：:\s]+/, '').trim();
      if (cleaned.length > 0 && cleaned.length <= 40) {
        return cleaned;
      }
    }
  }
  return null;
}

export interface ReconcileAuditLike {
  itemIndex: number;
  correctCount: number;
  wrongCount: number;
  discrepancyCount: number;
  questions: Array<{
    questionNo: string;
    studentAnswer: string;
    correctAnswer: string;
    aiVerdict: 'correct' | 'wrong' | 'uncertain';
    discrepancy?: 'missed_error' | 'false_wrong' | 'none';
    briefReason?: string;
  }>;
}

export interface ReconcileMistakeLike {
  wrongAnswer: string;
  correctAnswer: string;
  solutionSteps: string[];
  needsTagging?: boolean;
}

/**
 * 归档前自洽校验与“误判答错”拦截器：
 * 1. 若 solutionSteps 中存在“重新核对/重新计算/最终正确答案”等自纠结论且与 correctAnswer 不一致，自动以最终结论覆盖；
 * 2. 若学生核心答案与校正后的 correctAnswer 数学等价（如 -4x+30 vs 30-4x、6 vs 6天、-3 vs m=-3），拦截该误判错题，不入错题库。
 */
export function reconcileOrganizedResult<
  A extends ReconcileAuditLike,
  M extends ReconcileMistakeLike,
>(
  gradingAudits: A[],
  mistakes: M[],
): {
  gradingAudits: A[];
  mistakes: M[];
  droppedFalseWrongCount: number;
  reconciledAnswerCount: number;
} {
  const SELF_CORRECTION_RE = /重新核对|重新计算|最终正确答案|再核对一遍|检查无误|更正为/;
  let reconciledAnswerCount = 0;
  let droppedFalseWrongCount = 0;

  const nextMistakes: M[] = [];
  const fixedStudentAnswers = new Set<string>();

  for (const rawM of mistakes) {
    let correctAnswer = rawM.correctAnswer;
    const joinedSteps = (rawM.solutionSteps ?? []).join('\n');
    if (SELF_CORRECTION_RE.test(joinedSteps)) {
      const reconciled = extractReconciledFinalAnswer(rawM.solutionSteps);
      if (reconciled && !isAnswerEquivalent(reconciled, correctAnswer)) {
        correctAnswer = reconciled;
        reconciledAnswerCount += 1;
      }
    }

    const updatedMistake =
      correctAnswer === rawM.correctAnswer ? rawM : { ...rawM, correctAnswer };

    // 若不是无明确答案的待补标占位题，做数学等价防误判拦截
    const studentCore = extractStudentCoreAnswer(updatedMistake.wrongAnswer);
    const hasConcreteExpected =
      Boolean(correctAnswer.trim()) && !/待核对|详见|待补标/.test(correctAnswer);
    if (
      studentCore &&
      hasConcreteExpected &&
      isAnswerEquivalent(studentCore, correctAnswer)
    ) {
      droppedFalseWrongCount += 1;
      fixedStudentAnswers.add(studentCore.toLowerCase().replace(/\s+/g, ''));
      continue;
    }

    nextMistakes.push(updatedMistake);
  }

  // 同步修正 gradingAudits 中已确认答对但被 AI 误判为 wrong 的题目计数
  const nextAudits = gradingAudits.map((audit) => {
    let changed = false;
    const nextQuestions = audit.questions.map((q) => {
      if (q.aiVerdict !== 'wrong') return q;
      const core = extractStudentCoreAnswer(q.studentAnswer);
      const normCore = core.toLowerCase().replace(/\s+/g, '');
      if (
        (core && q.correctAnswer && isAnswerEquivalent(core, q.correctAnswer)) ||
        (normCore && fixedStudentAnswers.has(normCore))
      ) {
        changed = true;
        return {
          ...q,
          aiVerdict: 'correct' as const,
          discrepancy: 'none' as const,
          briefReason: undefined,
        };
      }
      return q;
    });
    if (!changed) return audit;
    return {
      ...audit,
      questions: nextQuestions,
      correctCount: nextQuestions.filter((q) => q.aiVerdict === 'correct').length,
      wrongCount: nextQuestions.filter((q) => q.aiVerdict === 'wrong').length,
      discrepancyCount: nextQuestions.filter(
        (q) => q.discrepancy === 'missed_error' || q.discrepancy === 'false_wrong',
      ).length,
    };
  });

  return {
    gradingAudits: nextAudits,
    mistakes: nextMistakes,
    droppedFalseWrongCount,
    reconciledAnswerCount,
  };
}
