import { useMemo } from 'react';
import katex from 'katex';
import { sanitizeMathText } from '../../services/latexSanitizer';

interface MathTextProps {
  text: string;
  className?: string;
}

type Segment =
  | { type: 'text'; value: string }
  | { type: 'inline'; value: string }
  | { type: 'block'; value: string };

/**
 * 将文本切分为普通文本、行内公式（$...$）与块级公式（$$...$$）
 * 普通文本严格以 React 纯文本节点渲染，公式通过 KaTeX renderToString 输出
 */
function parseMathSegments(rawInput: string): Segment[] {
  const input = sanitizeMathText(rawInput);
  const segments: Segment[] = [];
  const pattern = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  let lastIndex = 0;

  for (const match of input.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      segments.push({ type: 'text', value: input.slice(lastIndex, start) });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ type: 'block', value: token.slice(2, -2).trim() });
    } else {
      segments.push({ type: 'inline', value: token.slice(1, -1).trim() });
    }
    lastIndex = start + token.length;
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return segments;
}

export function MathText({ text, className = '' }: MathTextProps) {
  const segments = useMemo(() => parseMathSegments(text), [text]);

  return (
    <span className={['whitespace-pre-line break-words', className].join(' ')}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <span key={idx}>{seg.value}</span>;
        }
        const isBlock = seg.type === 'block';
        const html = katex.renderToString(seg.value, {
          displayMode: isBlock,
          throwOnError: false,
          strict: false,
        });
        if (isBlock) {
          return (
            <span
              key={idx}
              className="block my-2 overflow-x-auto text-center"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        return (
          <span
            key={idx}
            className="inline-block align-middle mx-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
