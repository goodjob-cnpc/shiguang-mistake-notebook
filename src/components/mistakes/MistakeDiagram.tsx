interface MistakeDiagramProps {
  type: 'trapezoid' | 'optics';
  className?: string;
  /** 为 true 时输出极简省墨黑白考卷线稿（用于 A4 预览与打印） */
  monochrome?: boolean;
}

/** 清晰矢量几何 / 实验示意图（屏幕与 A4 省墨打印均可复用） */
export function MistakeDiagram({
  type,
  className = '',
  monochrome = false,
}: MistakeDiagramProps) {
  if (type === 'trapezoid') {
    const fill = monochrome ? 'none' : '#EFF6FF';
    const stroke = monochrome ? '#111827' : '#1D4ED8';
    const textMain = monochrome ? '#111827' : '#1E293B';
    const textHeight = monochrome ? '#111827' : '#DC2626';

    return (
      <svg
        viewBox="0 0 280 132"
        className={['w-full max-w-[250px] h-auto', className].join(' ')}
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="直角梯形菜地示意图"
      >
        <polygon
          points="56,26 176,26 236,106 56,106"
          fill={fill}
          stroke={stroke}
          strokeWidth={monochrome ? '1.8' : '2.2'}
          strokeLinejoin="round"
        />
        <polyline
          points="56,94 68,94 68,106"
          fill="none"
          stroke={stroke}
          strokeWidth={monochrome ? '1.4' : '1.8'}
        />
        <text
          x="116"
          y="18"
          textAnchor="middle"
          fontSize="12"
          fill={textMain}
          fontWeight="700"
        >
          上底 12 m
        </text>
        <text
          x="146"
          y="124"
          textAnchor="middle"
          fontSize="12"
          fill={textMain}
          fontWeight="700"
        >
          下底 18 m
        </text>
        <text
          x="27"
          y="70"
          textAnchor="middle"
          fontSize="12"
          fill={textHeight}
          fontWeight="700"
        >
          高 10m
        </text>
      </svg>
    );
  }

  const waterFill = monochrome ? 'none' : '#EFF6FF';
  const surfaceStroke = monochrome ? '#111827' : '#1D4ED8';
  const normalStroke = monochrome ? '#4B5563' : '#64748B';
  const rayIn = monochrome ? '#111827' : '#EF4444';
  const rayOut = monochrome ? '#111827' : '#8B5CF6';
  const textAir = monochrome ? '#111827' : '#334155';
  const textWater = monochrome ? '#111827' : '#1D4ED8';
  const textNormal = monochrome ? '#374151' : '#64748B';
  const textNote = monochrome ? '#111827' : '#6D28D9';

  return (
    <svg
      viewBox="0 0 286 140"
      className={['w-full max-w-[260px] h-auto', className].join(' ')}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="光从空气斜射入水中的折射示意图"
    >
      {/* 水体 */}
      <rect x="10" y="66" width="266" height="64" fill={waterFill} />
      <line x1="10" y1="66" x2="276" y2="66" stroke={surfaceStroke} strokeWidth={monochrome ? '1.8' : '2'} />
      {/* 法线 */}
      <line
        x1="140"
        y1="12"
        x2="140"
        y2="126"
        stroke={normalStroke}
        strokeWidth="1.5"
        strokeDasharray="4,4"
      />
      {/* 入射光线 */}
      <line x1="62" y1="18" x2="140" y2="66" stroke={rayIn} strokeWidth={monochrome ? '1.9' : '2.4'} />
      <polygon points="106,45 96,44 102,36" fill={rayIn} />
      {/* 折射光线（向法线偏折） */}
      <line x1="140" y1="66" x2="178" y2="124" stroke={rayOut} strokeWidth={monochrome ? '1.9' : '2.4'} />
      <polygon points="163,100 156,95 163,91" fill={rayOut} />
      <text x="34" y="54" fontSize="11.5" fill={textAir} fontWeight="700">
        空气
      </text>
      <text x="34" y="85" fontSize="11.5" fill={textWater} fontWeight="700">
        水
      </text>
      <text x="146" y="23" fontSize="10.5" fill={textNormal} fontWeight="700">
        法线
      </text>
      <text x="118" y="45" fontSize="11" fill={rayIn} fontWeight="700">
        θ
      </text>
      <text x="146" y="96" fontSize="11" fill={rayOut} fontWeight="700">
        γ
      </text>
      <text x="184" y="114" fontSize="10.5" fill={textNote} fontWeight="700">
        γ &lt; θ（靠近法线）
      </text>
    </svg>
  );
}
