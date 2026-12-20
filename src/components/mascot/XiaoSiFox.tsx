export type FoxMood = 'happy' | 'thinking' | 'celebrate';

interface XiaoSiFoxProps {
  size?: number;
  mood?: FoxMood;
  className?: string;
}

/** 拾光吉祥物「小思狐」轻量 SVG */
export function XiaoSiFox({ size = 40, mood = 'happy', className = '' }: XiaoSiFoxProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="小思狐吉祥物"
    >
      {/* 庆祝小星光 */}
      {mood === 'celebrate' && (
        <g fill="#F59E0B">
          <path d="M9 12l1.6 3.4L14 17l-3.4 1.6L9 22l-1.6-3.4L4 17l3.4-1.6z" />
          <path d="M55 10l1.4 2.8L59 14l-2.6 1.2L55 18l-1.4-2.8L51 14l2.6-1.2z" />
        </g>
      )}
      {/* 思考小问号气泡 */}
      {mood === 'thinking' && (
        <g>
          <circle cx="53" cy="13" r="8" fill="#F5F3FF" stroke="#8B5CF6" strokeWidth="2" />
          <text
            x="53"
            y="17"
            textAnchor="middle"
            fontSize="11"
            fontWeight="800"
            fill="#6D28D9"
          >
            ?
          </text>
        </g>
      )}
      {/* 耳朵 */}
      <polygon
        points="11,25 18,7 28,21"
        fill="#F59E0B"
        stroke="#7C2D12"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <polygon
        points="53,25 46,7 36,21"
        fill="#F59E0B"
        stroke="#7C2D12"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <polygon points="15.5,21 19.5,12 24.5,19.5" fill="#FFFDF7" />
      <polygon points="48.5,21 44.5,12 39.5,19.5" fill="#FFFDF7" />
      {/* 头部 */}
      <ellipse
        cx="32"
        cy="37"
        rx="22"
        ry="19"
        fill="#F59E0B"
        stroke="#7C2D12"
        strokeWidth="2.5"
      />
      {/* 白颊 */}
      <path
        d="M12,39 Q22,35 32,46 Q42,35 52,39 Q48,55 32,56 Q16,55 12,39 Z"
        fill="#FFFDF7"
      />
      {/* 腮红 */}
      <ellipse cx="18" cy="43" rx="3.2" ry="1.8" fill="#FDA4AF" opacity="0.7" />
      <ellipse cx="46" cy="43" rx="3.2" ry="1.8" fill="#FDA4AF" opacity="0.7" />
      {/* 冒险蓝小眼镜 */}
      <circle cx="23" cy="34" r="6.5" fill="#EFF6FF" stroke="#1E293B" strokeWidth="2.4" />
      <circle cx="41" cy="34" r="6.5" fill="#EFF6FF" stroke="#1E293B" strokeWidth="2.4" />
      <line x1="29.5" y1="34" x2="34.5" y2="34" stroke="#1E293B" strokeWidth="2.4" />
      {/* 眼睛 */}
      {mood === 'celebrate' ? (
        <>
          <path
            d="M19.5 34.5 Q23 30.5 26.5 34.5"
            fill="none"
            stroke="#1E293B"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M37.5 34.5 Q41 30.5 44.5 34.5"
            fill="none"
            stroke="#1E293B"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <circle cx={mood === 'thinking' ? '24.2' : '23.4'} cy="34" r="2.3" fill="#1E293B" />
          <circle cx={mood === 'thinking' ? '42.2' : '41.4'} cy="34" r="2.3" fill="#1E293B" />
          <circle cx="22.4" cy="32.9" r="0.8" fill="#FFFFFF" />
          <circle cx="40.4" cy="32.9" r="0.8" fill="#FFFFFF" />
        </>
      )}
      {/* 鼻子与嘴 */}
      <ellipse cx="32" cy="43.5" rx="3" ry="2" fill="#1E293B" />
      {mood === 'thinking' ? (
        <path
          d="M28.5,48.5 Q32,47.5 35.5,48.5"
          fill="none"
          stroke="#7C2D12"
          strokeWidth="2"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M27.5,47.5 Q32,52 36.5,47.5"
          fill="none"
          stroke="#7C2D12"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
