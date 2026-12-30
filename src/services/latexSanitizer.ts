/**
 * JSON LaTeX 单反斜杠转义修复与已损坏控制字符自愈模块（纯函数、无外部依赖）
 */

const LATEX_ESCAPE_COLLISION_WORDS = [
  'frac',
  'forall',
  'times',
  'text',
  'theta',
  'tan',
  'to',
  'triangle',
  'tau',
  'beta',
  'binom',
  'bar',
  'begin',
  'big',
  'right',
  'rightarrow',
  'rho',
  'neq',
  'nabla',
  'nu',
  'not',
  'newline',
  'tfrac',
  'dfrac',
  'textbf',
  'textrm',
  'tfrac',
];

const LATEX_OTHER_WORDS = [
  'div',
  'cdot',
  'sqrt',
  'leq',
  'geq',
  'le',
  'ge',
  'pm',
  'pi',
  'alpha',
  'gamma',
  'angle',
  'perp',
  'parallel',
  'approx',
  'equiv',
  'implies',
  'iff',
  'cdots',
  'ldots',
  'left',
  'mathrm',
  'mathbf',
  'overline',
  'underline',
  'circ',
  'degree',
];

const COLLISION_PREFIX_RE = new RegExp(
  `^(?:${LATEX_ESCAPE_COLLISION_WORDS.join('|')})(?![a-zA-Z])`,
);
const OTHER_LATEX_PREFIX_RE = new RegExp(
  `^(?:${LATEX_OTHER_WORDS.join('|')})(?![a-zA-Z])`,
);

/**
 * 在 JSON.parse 之前扫描 JSON 字符串字面量内部，将未双写的 LaTeX 单反斜杠（如 \frac、\text、\div）
 * 修复为合法双反斜杠（\\frac、\\text、\\div），彻底防止 \f->\x0c、\t->tab、\b->backspace、\r->CR。
 */
export function repairJsonLatexEscapes(rawJson: string): string {
  const input = String(rawJson ?? '');
  let out = '';
  let inString = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      i += 1;
      continue;
    }

    // 字符串内部
    if (ch === '"') {
      inString = false;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '\\') {
      const next = input[i + 1];
      if (next === undefined) {
        out += '\\\\';
        i += 1;
        continue;
      }

      // 合法双反斜杠 \\ 或 \" 或 \/ ：直接保留
      if (next === '\\' || next === '"' || next === '/') {
        out += ch + next;
        i += 2;
        continue;
      }

      // \uXXXX 合法 Unicode 转义：保留
      if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(input.slice(i + 2, i + 6))) {
        out += input.slice(i, i + 6);
        i += 6;
        continue;
      }

      // 检查是否撞车 JSON 控制转义字符（\f, \t, \b, \r, \n）的 LaTeX 命令
      const restFromNext = input.slice(i + 1);
      if (
        (next === 'f' || next === 't' || next === 'b' || next === 'r' || next === 'n') &&
        COLLISION_PREFIX_RE.test(restFromNext)
      ) {
        out += '\\\\' + next;
        i += 2;
        continue;
      }

      // 真正的 JSON 控制转义（如 \n, \r, \t, \b, \f 后不跟碰撞命令词）：保留
      if (next === 'n' || next === 'r' || next === 't' || next === 'b' || next === 'f') {
        out += ch + next;
        i += 2;
        continue;
      }

      // 其他非法 JSON 转义（如 \div, \cdot, \sqrt, \left, \alpha...）：补一个反斜杠
      if (OTHER_LATEX_PREFIX_RE.test(restFromNext) || /[a-zA-Z]/.test(next)) {
        out += '\\\\' + next;
        i += 2;
        continue;
      }

      out += '\\\\' + next;
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * 修复已入库文本中被 JSON.parse 误吞的反斜杠控制字符（如 \x0crac -> \frac、rac{ -> \frac{），
 * 并将未包裹 $...$ 的独立裸 LaTeX 算式行补上 $...$ 交由 KaTeX 渲染。
 */
export function sanitizeMathText(input: string): string {
  if (!input) return '';
  let s = String(input);

  // 1. 修复已损坏的 ASCII 控制字符
  s = s
    .replace(/\x0crac\s*\{/g, '\\frac{')
    .replace(/\x0corall\b/g, '\\forall')
    .replace(/\x09ext\s*\{/g, '\\text{')
    .replace(/\x09imes\b/g, '\\times')
    .replace(/\x09heta\b/g, '\\theta')
    .replace(/\x09an\b/g, '\\tan')
    .replace(/\x09riangle\b/g, '\\triangle')
    .replace(/\x09o\b/g, '\\to')
    .replace(/\x08eta\b/g, '\\beta')
    .replace(/\x08inom\s*\{/g, '\\binom{')
    .replace(/\x08ar\s*\{/g, '\\bar{')
    .replace(/\x08egin\s*\{/g, '\\begin{')
    .replace(/\x0dight\b/g, '\\right')
    .replace(/\x0dightarrow\b/g, '\\rightarrow');

  // 2. 修复像 " rac{3}{15}" 这样丢失了 "\f" 的残缺分数命令
  s = s.replace(/(^|[\s(+\-*/=（,])rac\s*\{/g, '$1\\frac{');

  // 3. 把行内裸露的 LaTeX 算式（不含 $ 包裹但明显包含 \div / \frac / \text{ 等）包上 $...$
  const lines = s.split('\n');
  const wrappedLines = lines.map((line) => {
    if (line.includes('$')) return line;
    if (!/\\(?:frac|div|times|cdot|text\{|sqrt|leq|geq)/.test(line)) return line;
    // 若整行基本是公式（含 = 或 \div 且中文很少），包住其中的公式段
    const cjkMatches = line.match(/[\u4e00-\u9fa5]/g) ?? [];
    if (cjkMatches.length <= 2) {
      const trimmed = line.trim();
      const suffixMatch = trimmed.match(/^(.*?)([？?。；;，,！!]*)$/);
      if (suffixMatch && suffixMatch[1]) {
        return `$${suffixMatch[1].trim()}$${suffixMatch[2]}`;
      }
      return `$${trimmed}$`;
    }
    // 混合文本中，仅包裹连续含 LaTeX 命令的片段
    return line.replace(
      /(?:=?\s*[\dA-Za-z()+\-*/.,\s]*\\(?:frac|div|times|cdot|text|sqrt)\b[\\{}A-Za-z0-9()+\-*/.,\s=]*)/g,
      (seg) => {
        const clean = seg.trim();
        return clean ? ` $${clean}$ ` : seg;
      },
    );
  });

  return wrappedLines.join('\n');
}
