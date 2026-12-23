import type { Grade, KnowledgeSystem, Subject } from '../types/schema';

export interface BlindspotQuestion {
  id: string;
  knowledgeNodeId: string;
  system: KnowledgeSystem;
  grade: Grade;
  subject: Subject;
  topic: string;
  questionText: string;
  options?: string[];
  answer: string;
  analysis: string;
  mnemonic: string;
}

/** 覆盖四大知识底座中「未验证」知识点的补盲精选库（含 KaTeX 公式） */
export const BLINDSPOT_BANK: BlindspotQuestion[] = [
  {
    id: 'bs_gs_app_01',
    knowledgeNodeId: 'gs_5_app_01',
    system: '小学数学-高思',
    grade: '五年级',
    subject: '数学',
    topic: '工程问题',
    questionText:
      '一项工程，甲队单独做需要 $10$ 天，乙队单独做需要 $15$ 天。两队合作几天可以完成？',
    options: ['A. 5 天', 'B. 6 天', 'C. 8 天', 'D. 12.5 天'],
    answer: 'B. 6 天',
    analysis:
      '设总工作量为单位 $1$，效率和为 $\\frac{1}{10} + \\frac{1}{15} = \\frac{1}{6}$，合作时间为 $1 \\div \\frac{1}{6} = 6$（天）。',
    mnemonic: '工程问题没给具体总量，直接设总量为单位 $1$ 最快！',
  },
  {
    id: 'bs_gs_num_01',
    knowledgeNodeId: 'gs_5_num_01',
    system: '小学数学-高思',
    grade: '五年级',
    subject: '数学',
    topic: '整除特征（2/3/5/9）',
    questionText:
      '一个三位数 $4\\square 6$ 能同时被 $2$ 和 $3$ 整除，$\\square$ 里最大可以填几？',
    options: ['A. 5', 'B. 6', 'C. 8', 'D. 9'],
    answer: 'C. 8',
    analysis:
      '末位是 $6$ 已满足被 $2$ 整除；各位数字之和 $4 + 6 + \\square = 10 + \\square$ 需是 $3$ 的倍数，$\\square$ 可填 $2, 5, 8$，最大填 $8$。',
    mnemonic: '被 $3$ 整除看各位数字和，求“最大”记得试到 $8$ 和 $9$！',
  },
  {
    id: 'bs_gs_cmb_01',
    knowledgeNodeId: 'gs_5_cmb_01',
    system: '小学数学-高思',
    grade: '五年级',
    subject: '数学',
    topic: '抽屉原理（最不利原则）',
    questionText:
      '盒子里有红、黄、蓝三种颜色的球各 $5$ 个，至少摸出几个球，才能保证一定有 $2$ 个球颜色相同？',
    options: ['A. 3 个', 'B. 4 个', 'C. 6 个', 'D. 7 个'],
    answer: 'B. 4 个',
    analysis:
      '$3$ 种颜色相当于 $3$ 个抽屉。最不利情况每种颜色各摸 $1$ 个（共 $3$ 个），再摸 $1$ 个必同色，至少需要 $3 + 1 = 4$ 个。',
    mnemonic: '求“至少保证”，永远先想最倒霉情况，再加 $1$！',
  },
  {
    id: 'bs_gs_geo_02',
    knowledgeNodeId: 'gs_5_geo_02',
    system: '小学数学-高思',
    grade: '五年级',
    subject: '数学',
    topic: '几何计数与线段数法',
    questionText:
      '一条直线上依次有 $A, B, C, D, E$ 五个点，以这些点为端点一共可以组成多少条不同的线段？',
    options: ['A. 8 条', 'B. 10 条', 'C. 12 条', 'D. 15 条'],
    answer: 'B. 10 条',
    analysis:
      '从 $5$ 个点中任选 $2$ 个点均可组成一条线段：$4 + 3 + 2 + 1 = \\frac{5 \\times 4}{2} = 10$（条）。',
    mnemonic: '直线上 $n$ 个点数线段，公式 $\\frac{n(n-1)}{2}$ 一秒出答案！',
  },
  {
    id: 'bs_mid_phy_03',
    knowledgeNodeId: 'mid_phy_03',
    system: '初中数理化',
    grade: '初二',
    subject: '物理',
    topic: '密度与压强基础',
    questionText:
      '一块质量均匀的铁块被切去一半后，剩下那一半铁块的密度 $\\rho$ 会怎样变化？',
    options: ['A. 变为原来的一半', 'B. 变为原来的 2 倍', 'C. 保持不变', 'D. 无法确定'],
    answer: 'C. 保持不变',
    analysis:
      '密度 $\\rho = \\frac{m}{V}$ 是物质本身的特性，与质量、体积大小无关，切去一半后密度依然不变。',
    mnemonic: '同种物质状态不变，密度就像身份证号一样永远不变！',
  },
  {
    id: 'bs_mid_phy_04',
    knowledgeNodeId: 'mid_phy_04',
    system: '初中数理化',
    grade: '初二',
    subject: '物理',
    topic: '串联与并联电路识别',
    questionText:
      '教室里的几盏日光灯，其中一盏损坏熄灭后，其他灯仍正常发光，它们之间是什么连接方式？',
    options: ['A. 串联', 'B. 并联', 'C. 先串后并', 'D. 短路'],
    answer: 'B. 并联',
    analysis:
      '并联电路各支路互不影响；串联电路只有一条回路，任意一处断开则全部熄灭。',
    mnemonic: '互不影响是并联，牵一发而动全身是串联！',
  },
  {
    id: 'bs_mid_che_02',
    knowledgeNodeId: 'mid_che_02',
    system: '初中数理化',
    grade: '初三',
    subject: '化学',
    topic: '空气成分与氧气性质',
    questionText: '按体积分数计算，空气中含量最多的气体是？',
    options: ['A. 氧气（21%）', 'B. 氮气（78%）', 'C. 二氧化碳', 'D. 稀有气体'],
    answer: 'B. 氮气（78%）',
    analysis:
      '空气按体积分数计：氮气约占 $78\\%$，氧气约占 $21\\%$，稀有气体约占 $0.94\\%$，二氧化碳约占 $0.03\\%$。',
    mnemonic: '空气体积记口诀：氮七八，氧二一，零点九四是稀气！',
  },
  {
    id: 'bs_eng_ket_02',
    knowledgeNodeId: 'eng_ket_02',
    system: '英语 KET/PET',
    grade: '五年级',
    subject: '英语 KET/PET',
    topic: '高频介词与固定搭配',
    questionText:
      '[KET] My little sister is really keen ______ painting cartoon foxes in her free time.',
    options: ['A. in', 'B. at', 'C. on', 'D. for'],
    answer: 'C. on',
    analysis:
      'be keen on doing sth. 相当于 be interested in doing sth.，意为“热衷于 / 非常喜欢做某事”。',
    mnemonic: '喜欢搭配分清介词：interested in，keen on，fond of！',
  },
  {
    id: 'bs_eng_pet_02',
    knowledgeNodeId: 'eng_pet_02',
    system: '英语 KET/PET',
    grade: '初一',
    subject: '英语 KET/PET',
    topic: 'If 条件句与定语从句',
    questionText:
      '[PET] If it ______ tomorrow, we will cancel the outdoor picnic and visit the science lab instead.',
    options: ['A. will rain', 'B. rains', 'C. rained', 'D. is raining'],
    answer: 'B. rains',
    analysis:
      '真实条件句遵循“主将从现”原则：主句用一般将来时 will cancel，if 从句用一般现在时 rains。',
    mnemonic: 'If 条件句铁律：主将从现，千万别在 if 后面加 will！',
  },
  {
    id: 'bs_high_mat_01',
    knowledgeNodeId: 'high_mat_01',
    system: '高中先修',
    grade: '高一',
    subject: '数学',
    topic: '集合与常用逻辑用语',
    questionText:
      '已知集合 $A = \\{1, 2, 3\\}$，集合 $B = \\{2, 3, 4\\}$，则交集 $A \\cap B$ 等于？',
    options: ['A. {1, 2, 3, 4}', 'B. {2, 3}', 'C. {1, 4}', 'D. ∅'],
    answer: 'B. {2, 3}',
    analysis:
      '交集 $A \\cap B$ 由同时属于 $A$ 和 $B$ 的所有公共元素组成，故 $A \\cap B = \\{2, 3\\}$。',
    mnemonic: '交集 $\\cap$ 找公共部分，并集 $\\cup$ 全部合起来！',
  },
  {
    id: 'bs_high_mat_02',
    knowledgeNodeId: 'high_mat_02',
    system: '高中先修',
    grade: '高一',
    subject: '数学',
    topic: '基本不等式求最值',
    questionText: '已知正数 $x > 0$，求 $x + \\frac{4}{x}$ 的最小值是多少？',
    options: ['A. 2', 'B. 4', 'C. 6', 'D. 8'],
    answer: 'B. 4',
    analysis:
      '由基本不等式 $a + b \\ge 2\\sqrt{ab}$ 得 $x + \\frac{4}{x} \\ge 2\\sqrt{x \\cdot \\frac{4}{x}} = 4$，当且仅当 $x = 2$ 时取等号。',
    mnemonic: '基本不等式求最值：一正、二定、三相等，缺一不可！',
  },
  // 科学（六年级 / 初一）
  {
    id: 'bs_cn6_sci_01',
    knowledgeNodeId: 'cn_6_sci_01',
    system: '国家课标教材',
    grade: '六年级',
    subject: '科学',
    topic: '微小世界',
    questionText:
      '使用光学显微镜观察洋葱表皮细胞时，如果视野中图像偏向左上方，应把玻片标本往哪个方向移动才能移到中央？',
    options: ['A. 右下方', 'B. 左上方', 'C. 右上方', 'D. 左下方'],
    answer: 'B. 左上方',
    analysis:
      '显微镜成倒立的虚像，物像偏向哪个方向，玻片标本就往哪个方向移动（“偏哪往哪移”）。',
    mnemonic: '显微镜移片口诀：倒像别绕弯，偏哪往哪移！',
  },
  {
    id: 'bs_cn6_sci_02',
    knowledgeNodeId: 'cn_6_sci_02',
    system: '国家课标教材',
    grade: '六年级',
    subject: '科学',
    topic: '地球的运动',
    questionText: '下列自然现象中，主要由地球“自转”产生的是？',
    options: ['A. 四季交替', 'B. 昼夜交替', 'C. 正午影长年变化', 'D. 极昼极夜时长变化'],
    answer: 'B. 昼夜交替',
    analysis:
      '地球绕地轴自转一周约 24 小时，产生昼夜交替与东早西晚；公转产生四季交替和影长年变化。',
    mnemonic: '自转带来昼与夜，公转带来春秋冬夏！',
  },
  {
    id: 'bs_cn6_sci_03',
    knowledgeNodeId: 'cn_6_sci_03',
    system: '国家课标教材',
    grade: '六年级',
    subject: '科学',
    topic: '工具与技术',
    questionText: '下列日常工具中，属于省力杠杆的是？',
    options: ['A. 镊子', 'B. 筷子', 'C. 羊角锤拔钉子', 'D. 钓鱼竿'],
    answer: 'C. 羊角锤拔钉子',
    analysis:
      '动力臂大于阻力臂的杠杆是省力杠杆。羊角锤拔钉子动力臂明显大于阻力臂，因此省力；镊子、筷子、钓鱼竿均为费力但省距离的杠杆。',
    mnemonic: '比臂长看省力：动力臂长就省力，镊筷钓竿全费力！',
  },
  {
    id: 'bs_cn6_sci_04',
    knowledgeNodeId: 'cn_6_sci_04',
    system: '国家课标教材',
    grade: '六年级',
    subject: '科学',
    topic: '能量与电磁',
    questionText: '要增强自制电磁铁的磁力，最直接有效的方法是？',
    options: ['A. 减少线圈匝数', 'B. 增大电流或增加线圈匝数', 'C. 调换电池正负极', 'D. 抽走铁芯'],
    answer: 'B. 增大电流或增加线圈匝数',
    analysis:
      '电磁铁磁力强弱与电流大小、线圈匝数及有无铁芯有关；调换正负极只改变磁极方向，不改变磁力大小。',
    mnemonic: '电池反接换南北，增匝加电强磁力！',
  },
  // 初一数学 & 初一物理
  {
    id: 'bs_mid_mat_01',
    knowledgeNodeId: 'mid_mat_01',
    system: '初中数理化',
    grade: '初一',
    subject: '数学',
    topic: '有理数与绝对值',
    questionText: '若 $|x| = 5$ 且 $x < 0$，则 $x + 3$ 的值是多少？',
    options: ['A. 8', 'B. 2', 'C. -2', 'D. -8'],
    answer: 'C. -2',
    analysis:
      '由 $|x| = 5$ 得 $x = 5$ 或 $x = -5$；结合条件 $x < 0$ 得 $x = -5$，所以 $x + 3 = -5 + 3 = -2$。',
    mnemonic: '见绝对值先分正负，再用题目条件筛掉多余解！',
  },
  {
    id: 'bs_mid_mat_02',
    knowledgeNodeId: 'mid_mat_02',
    system: '初中数理化',
    grade: '初一',
    subject: '数学',
    topic: '一元一次方程解法',
    questionText: '解方程 $3(x - 2) = 2x + 1$，则 $x$ 等于？',
    options: ['A. 5', 'B. 7', 'C. -5', 'D. 3'],
    answer: 'B. 7',
    analysis:
      '去括号得 $3x - 6 = 2x + 1$，移项得 $3x - 2x = 1 + 6$，合并同类项得 $x = 7$。',
    mnemonic: '解方程去括号不漏乘，移项过等号必变号！',
  },
  {
    id: 'bs_mid_phy_01',
    knowledgeNodeId: 'mid_phy_01',
    system: '初中数理化',
    grade: '初一',
    subject: '物理',
    topic: '光的反射与折射规律',
    questionText: '一束光以 $40^\\circ$ 的入射角射向平面镜，反射光线与入射光线的夹角是？',
    options: ['A. 40°', 'B. 50°', 'C. 80°', 'D. 100°'],
    answer: 'C. 80°',
    analysis:
      '光的反射中反射角等于入射角（均为 $40^\\circ$），两光线分居法线两侧，夹角为 $40^\\circ + 40^\\circ = 80^\\circ$。',
    mnemonic: '入射角是与法线的夹角，求两线夹角记得乘 $2$！',
  },
  {
    id: 'bs_mid_phy_02',
    knowledgeNodeId: 'mid_phy_02',
    system: '初中数理化',
    grade: '初一',
    subject: '物理',
    topic: '声音的产生与传播',
    questionText: '宇航员在太空舱外必须使用无线电交流，是因为？',
    options: ['A. 太空温度太低', 'B. 真空不能传声', 'C. 宇航服隔绝光线', 'D. 声音跑得太快'],
    answer: 'B. 真空不能传声',
    analysis:
      '声音传播需要固体、液体或气体作为介质；太空近似真空，声音无法传播，电磁波（无线电）可在真空中传播。',
    mnemonic: '声音传播要介质，真空只放电磁波！',
  },
  // 语文（六年级 / 初一）
  {
    id: 'bs_cn6_chn_01',
    knowledgeNodeId: 'cn_6_chn_01',
    system: '国家课标教材',
    grade: '六年级',
    subject: '语文',
    topic: '阅读理解',
    questionText: '在写景或叙事散文中，开篇交代“乌云密布、狂风呼啸”的自然环境，通常不具有哪项作用？',
    options: ['A. 渲染紧张氛围', 'B. 衬托人物不安心理', 'C. 为下文故事情节作铺垫', 'D. 说明作者喜欢晴天'],
    answer: 'D. 说明作者喜欢晴天',
    analysis:
      '环境描写常用来交代背景、渲染氛围、烘托人物心情、推动情节发展。',
    mnemonic: '环境描写四作用：背景、氛围、心理、情节！',
  },
  {
    id: 'bs_cn7_chn_01',
    knowledgeNodeId: 'cn_7_chn_01',
    system: '国家课标教材',
    grade: '初一',
    subject: '语文',
    topic: '古诗文',
    questionText: '下列句子中“之”作代词用法的是？',
    options: ['A. 学而时习之', 'B. 久之，目似瞑', 'C. 予独爱莲之出淤泥而不染', 'D. 禽兽之变诈几何哉'],
    answer: 'A. 学而时习之',
    analysis:
      '“学而时习之”的“之”代指学过的知识；“久之”为音节助词；其余为取消句子独立性或结构助词“的”。',
    mnemonic: '文言“之”字先代入：能译作“它/他/这”就是代词！',
  },
];
