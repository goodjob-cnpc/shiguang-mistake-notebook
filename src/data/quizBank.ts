import type { QuizQuestion } from '../types/schema';

/** 覆盖全学科、全学段的本地闯关题库（含选择题 / 填空题 / 解答思路自评题） */
export const QUIZ_BANK: QuizQuestion[] = [
  // ================= 小学数学（高思底座） =================
  {
    id: 'qz_m_01',
    type: 'choice',
    grade: '五年级',
    subject: '数学',
    knowledgeNodeId: 'gs_5_num_01',
    knowledgeNodeName: '整除特征（2/3/5/9）',
    questionText:
      '一个三位数 $4\\square 6$ 能同时被 $2$ 和 $3$ 整除，$\\square$ 里最大可以填几？',
    options: ['A. 5', 'B. 6', 'C. 8', 'D. 9'],
    answer: 'C',
    analysis:
      '末位是 $6$ 已满足被 $2$ 整除；各位数字之和 $4 + 6 + \\square = 10 + \\square$ 需是 $3$ 的倍数，$\\square$ 可填 $2, 5, 8$，最大填 $8$。',
    mnemonic: '被 $3$ 整除看各位数字和，求“最大”记得试到 $8$ 和 $9$！',
  },
  {
    id: 'qz_m_02',
    type: 'choice',
    grade: '五年级',
    subject: '数学',
    knowledgeNodeId: 'gs_5_app_01',
    knowledgeNodeName: '工程问题',
    questionText:
      '一项工程，甲队单独做需要 $10$ 天，乙队单独做需要 $15$ 天。两队合作几天可以完成？',
    options: ['A. 5 天', 'B. 6 天', 'C. 8 天', 'D. 12.5 天'],
    answer: 'B',
    analysis:
      '设总工作量为单位 $1$，效率和 $= \\frac{1}{10} + \\frac{1}{15} = \\frac{1}{6}$，合作时间 $= 1 \\div \\frac{1}{6} = 6$（天）。',
    mnemonic: '工程问题没给具体总量，直接设总量为单位 $1$ 最快！',
  },
  {
    id: 'qz_m_03',
    type: 'fill',
    grade: '五年级',
    subject: '数学',
    knowledgeNodeId: 'gs_5_cmb_01',
    knowledgeNodeName: '抽屉原理（最不利原则）',
    questionText:
      '盒子里有红、黄、蓝三种颜色的球各 $5$ 个，至少摸出（    ）个球，才能保证一定有 $2$ 个球颜色相同。',
    answer: '4',
    acceptableAnswers: ['4', '4个', '四', '四个'],
    analysis:
      '$3$ 种颜色相当于 $3$ 个抽屉。最不利情况每种颜色各摸 $1$ 个（共 $3$ 个），再摸 $1$ 个必同色，至少 $3 + 1 = 4$ 个。',
    mnemonic: '求“至少保证”，先想最倒霉情况，再加 $1$！',
  },
  {
    id: 'qz_m_04',
    type: 'choice',
    grade: '五年级',
    subject: '数学',
    knowledgeNodeId: 'gs_5_geo_02',
    knowledgeNodeName: '几何计数与线段数法',
    questionText:
      '一条直线上依次有 $A, B, C, D, E$ 五个点，以这些点为端点一共可以组成多少条不同的线段？',
    options: ['A. 8 条', 'B. 10 条', 'C. 12 条', 'D. 15 条'],
    answer: 'B',
    analysis:
      '从 $5$ 个点中任选 $2$ 个点都能组成一条线段：$4 + 3 + 2 + 1 = \\frac{5 \\times 4}{2} = 10$（条）。',
    mnemonic: '直线上 $n$ 个点数线段，公式 $\\frac{n(n-1)}{2}$ 一秒出答案！',
  },
  {
    id: 'qz_m_05',
    type: 'self_eval',
    grade: '五年级',
    subject: '数学',
    knowledgeNodeId: 'gs_5_geo_01',
    knowledgeNodeName: '直线形计算（梯形与组合图形）',
    questionText:
      '【解答思路】一块梯形菜地上底 $10\\text{ m}$、下底 $14\\text{ m}$、高 $8\\text{ m}$，如果每平方米收青菜 $3\\text{ kg}$，一共能收多少千克青菜？请写出两步解题思路。',
    answer: '$288\\text{ kg}$',
    analysis:
      '第一步：求梯形面积 $S = \\frac{(10 + 14) \\times 8}{2} = 96\\text{ m}^2$；第二步：总产量 $= 96 \\times 3 = 288\\text{ kg}$。',
    mnemonic: '算完面积先圈“每平方米收多少（乘）”还是“每棵占多少（除）”！',
  },
  {
    id: 'qz_m_06',
    type: 'fill',
    grade: '五年级',
    subject: '数学',
    knowledgeNodeId: 'gs_5_cal_01',
    knowledgeNodeName: '分数简便计算与去括号',
    questionText:
      '简便计算：$\\frac{11}{12} - \\left(\\frac{5}{12} - \\frac{1}{6}\\right) =$（    ）。（填最简分数，如 2/3）',
    answer: '2/3',
    acceptableAnswers: ['2/3', '\\frac{2}{3}'],
    analysis:
      '括号前是减号，去括号后减号变加号：$\\frac{11}{12} - \\frac{5}{12} + \\frac{1}{6} = \\frac{1}{2} + \\frac{1}{6} = \\frac{2}{3}$。',
    mnemonic: '减号后面去括号，加变减来减变加！',
  },
  {
    id: 'qz_m_07',
    type: 'choice',
    grade: '五年级',
    subject: '数学',
    knowledgeNodeId: 'gs_5_cnt_02',
    knowledgeNodeName: '排列与组合基础',
    questionText:
      '从 $4$ 名同学中选出 $2$ 名参加数学竞赛，一共有多少种不同的选法？',
    options: ['A. 4 种', 'B. 6 种', 'C. 8 种', 'D. 12 种'],
    answer: 'B',
    analysis:
      '选人参加竞赛不区分先后顺序，属于组合问题：$\\frac{4 \\times 3}{2} = 6$（种）。',
    mnemonic: '排队有顺序用排列，选人握手无顺序记得除以重复！',
  },
  {
    id: 'qz_m_08',
    type: 'fill',
    grade: '五年级',
    subject: '数学',
    knowledgeNodeId: 'gs_5_app_02',
    knowledgeNodeName: '行程相遇与追及',
    questionText:
      '甲乙两车同时从相距 $360\\text{ km}$ 的两地相向而行，甲速 $50\\text{ km/h}$，乙速 $40\\text{ km/h}$，（    ）小时后相遇。',
    answer: '4',
    acceptableAnswers: ['4', '4小时', '四'],
    analysis:
      '相遇时间 $= \\frac{360}{50 + 40} = \\frac{360}{90} = 4$（小时）。',
    mnemonic: '相向而行用速度和，同向追及用速度差！',
  },

  // ================= 高中数学先修 =================
  {
    id: 'qz_hm_01',
    type: 'choice',
    grade: '高一',
    subject: '数学',
    knowledgeNodeId: 'high_mat_01',
    knowledgeNodeName: '集合与常用逻辑用语',
    questionText:
      '已知集合 $A = \\{1, 2, 3\\}$，集合 $B = \\{2, 3, 4\\}$，则交集 $A \\cap B$ 等于？',
    options: ['A. {1, 2, 3, 4}', 'B. {2, 3}', 'C. {1, 4}', 'D. ∅'],
    answer: 'B',
    analysis: '交集 $A \\cap B$ 取同时属于 $A$ 和 $B$ 的公共元素 $\\{2, 3\\}$。',
    mnemonic: '交集 $\\cap$ 找公共部分，并集 $\\cup$ 全部合起来！',
  },
  {
    id: 'qz_hm_02',
    type: 'fill',
    grade: '高一',
    subject: '数学',
    knowledgeNodeId: 'high_mat_02',
    knowledgeNodeName: '基本不等式求最值',
    questionText: '已知正数 $x > 0$，则 $x + \\frac{4}{x}$ 的最小值是（    ）。',
    answer: '4',
    acceptableAnswers: ['4', '四'],
    analysis:
      '由基本不等式 $x + \\frac{4}{x} \\ge 2\\sqrt{x \\cdot \\frac{4}{x}} = 4$，当且仅当 $x = 2$ 时取等号。',
    mnemonic: '基本不等式求最值：一正、二定、三相等！',
  },
  {
    id: 'qz_hm_03',
    type: 'choice',
    grade: '高一',
    subject: '数学',
    knowledgeNodeId: 'high_mat_01',
    knowledgeNodeName: '集合与常用逻辑用语',
    questionText: '“$x > 2$” 是 “$x > 1$” 的什么条件？',
    options: [
      'A. 充分不必要条件',
      'B. 必要不充分条件',
      'C. 充要条件',
      'D. 既不充分也不必要',
    ],
    answer: 'A',
    analysis:
      '$x > 2$ 一定能推出 $x > 1$（充分），但 $x > 1$ 未必满足 $x > 2$（如 $x = 1.5$，不必要）。',
    mnemonic: '小范围推大范围：前面范围小就是充分不必要！',
  },

  // ================= 初中物理 =================
  {
    id: 'qz_p_01',
    type: 'choice',
    grade: '初一',
    subject: '物理',
    knowledgeNodeId: 'mid_phy_01',
    knowledgeNodeName: '光的反射与折射规律',
    questionText:
      '一束光以 $40^\\circ$ 的入射角射向平面镜，反射光线与入射光线之间的夹角是多少度？',
    options: ['A. 40°', 'B. 50°', 'C. 80°', 'D. 100°'],
    answer: 'C',
    analysis:
      '反射角等于入射角，均为 $40^\\circ$，所以两光线夹角为 $40^\\circ + 40^\\circ = 80^\\circ$。',
    mnemonic: '入射角是与“法线”的夹角，求两光线夹角记得乘 $2$！',
  },
  {
    id: 'qz_p_02',
    type: 'choice',
    grade: '初二',
    subject: '物理',
    knowledgeNodeId: 'mid_phy_03',
    knowledgeNodeName: '密度与压强基础',
    questionText: '一块均匀的铁块被切去一半后，剩下那一半铁块的密度 $\\rho$ 会怎样变化？',
    options: ['A. 变为一半', 'B. 变为 2 倍', 'C. 保持不变', 'D. 无法确定'],
    answer: 'C',
    analysis: '密度 $\\rho = \\frac{m}{V}$ 是物质特性，与质量、体积大小无关。',
    mnemonic: '同种物质状态不变，密度就像身份证号一样永远不变！',
  },
  {
    id: 'qz_p_03',
    type: 'fill',
    grade: '初二',
    subject: '物理',
    knowledgeNodeId: 'mid_phy_04',
    knowledgeNodeName: '串联与并联电路识别',
    questionText:
      '教室里的日光灯一盏坏了不影响其他灯发光，说明它们之间是（    ）联。（填“串”或“并”）',
    answer: '并',
    acceptableAnswers: ['并', '并联'],
    analysis: '并联电路各支路互不影响；串联电路一处断开则全部熄灭。',
    mnemonic: '互不影响是并联，牵一发而动全身是串联！',
  },
  {
    id: 'qz_p_04',
    type: 'self_eval',
    grade: '初一',
    subject: '物理',
    knowledgeNodeId: 'mid_phy_02',
    knowledgeNodeName: '声音的产生与传播',
    questionText:
      '【解答思路】宇航员在太空中面对面说话却听不见声音，必须用无线电交流，请说出背后的物理原因。',
    answer: '声音传播需要介质，真空不能传声；无线电波可以在真空中传播。',
    analysis:
      '声波是机械波，必须靠固体、液体或气体介质传播；太空中近似真空，无法传声，必须依靠电磁波（无线电）。',
    mnemonic: '声音怕真空，电磁波（光/无线电）不怕真空！',
  },

  // ================= 初中化学 =================
  {
    id: 'qz_c_01',
    type: 'choice',
    grade: '初三',
    subject: '化学',
    knowledgeNodeId: 'mid_che_01',
    knowledgeNodeName: '物理变化与化学变化',
    questionText: '下列诗句中隐含了“化学变化”的是哪一句？',
    options: [
      'A. 只要功夫深，铁杵磨成针',
      'B. 夜来风雨声，花落知多少',
      'C. 春蚕到死丝方尽，蜡炬成灰泪始干',
      'D. 千里冰封，万里雪飘',
    ],
    answer: 'C',
    analysis:
      '“蜡炬成灰”指蜡烛燃烧生成二氧化碳（$\\text{CO}_2$）和水（$\\text{H}_2\\text{O}$）等新物质，属于化学变化。',
    mnemonic: '燃烧、生锈、发酵、变质，有新物质生成就是化学变化！',
  },
  {
    id: 'qz_c_02',
    type: 'fill',
    grade: '初三',
    subject: '化学',
    knowledgeNodeId: 'mid_che_02',
    knowledgeNodeName: '空气成分与氧气性质',
    questionText: '按体积分数计算，空气中含量最多的气体约占（    ）%。',
    answer: '78',
    acceptableAnswers: ['78', '78%'],
    analysis: '空气体积分数：氮气约占 $78\\%$，氧气约占 $21\\%$。',
    mnemonic: '空气体积记口诀：氮七八，氧二一，零点九四是稀气！',
  },
  {
    id: 'qz_c_03',
    type: 'choice',
    grade: '初三',
    subject: '化学',
    knowledgeNodeId: 'mid_che_03',
    knowledgeNodeName: '常见元素符号与化合价',
    questionText: '下列常见元素与化学符号对应完全正确的一组是？',
    options: ['A. 钠 — Na', 'B. 氯 — CL', 'C. 钙 — CA', 'D. 镁 — mg'],
    answer: 'A',
    analysis:
      '元素符号书写规则“一大二小”：首字母大写，次字母必须小写（氯 Cl、钙 Ca、镁 Mg）。',
    mnemonic: '元素符号“一大二小”，第二个字母千万别大写！',
  },

  // ================= 英语 KET/PET =================
  {
    id: 'qz_e_01',
    type: 'choice',
    grade: '六年级',
    subject: '英语 KET/PET',
    knowledgeNodeId: 'eng_pet_01',
    knowledgeNodeName: 'PET 语境词汇辨析',
    questionText:
      '[PET] The museum was so crowded that we had to ______ in a long queue for 40 minutes.',
    options: ['A. wait', 'B. expect', 'C. hope', 'D. stay'],
    answer: 'A',
    analysis: 'wait in a queue 是剑桥 PET 高频固定搭配，意为“排队等候”。',
    mnemonic: '排队等候记搭配：wait in a queue / stand in line。',
  },
  {
    id: 'qz_e_02',
    type: 'fill',
    grade: '初一',
    subject: '英语 KET/PET',
    knowledgeNodeId: 'eng_pet_02',
    knowledgeNodeName: 'If 条件句与定语从句',
    questionText:
      '[PET] If it ______ (rain) tomorrow, we will cancel the outdoor picnic.',
    answer: 'rains',
    acceptableAnswers: ['rains'],
    analysis: '真实条件句遵循“主将从现”原则：主句用 will cancel，if 从句用一般现在时 rains。',
    mnemonic: 'If 条件句铁律：主将从现，if 后面别加 will！',
  },
  {
    id: 'qz_e_03',
    type: 'choice',
    grade: '五年级',
    subject: '英语 KET/PET',
    knowledgeNodeId: 'eng_ket_02',
    knowledgeNodeName: '高频介词与固定搭配',
    questionText:
      '[KET] My little sister is really keen ______ painting cartoon foxes.',
    options: ['A. in', 'B. at', 'C. on', 'D. for'],
    answer: 'C',
    analysis: 'be keen on doing sth. 表示“热衷于 / 非常喜欢做某事”。',
    mnemonic: '喜欢搭配记介词：interested in，keen on，fond of！',
  },
  {
    id: 'qz_e_04',
    type: 'self_eval',
    grade: '初一',
    subject: '英语 KET/PET',
    knowledgeNodeId: 'eng_pet_03',
    knowledgeNodeName: 'PET 阅读细节定位',
    questionText:
      '【解答思路】做 PET 阅读理解细节题时，为了避免被同义干扰项误导，你会按哪三步作答？',
    answer: '先划题干关键词 → 回原文找对应句（注意同义替换）→ 核对时态与限定词。',
    analysis:
      'PET 阅读很少原词照搬，先锁定专有名词/数字/核心动词回文定位，再比对选项是否改变范围或否定词。',
    mnemonic: 'PET 阅读三步走：划词、定位、核替换！',
  },

  // ================= 语文 =================
  {
    id: 'qz_y_01',
    type: 'fill',
    grade: '五年级',
    subject: '语文',
    knowledgeNodeId: null,
    knowledgeNodeName: '古诗默写与字形',
    questionText: '默写《题西林壁》名句：“不识庐山真面目，（          ）。”',
    answer: '只缘身在此山中',
    acceptableAnswers: ['只缘身在此山中'],
    analysis: '注意“缘”是绞丝旁（纟），意为“因为”，切勿写成“原”。',
    mnemonic: '古诗易错字先做记忆锚点，“缘”字带绞丝表示“因缘/因为”。',
  },
  {
    id: 'qz_y_02',
    type: 'choice',
    grade: '五年级',
    subject: '语文',
    knowledgeNodeId: null,
    knowledgeNodeName: '古今异义词辨析',
    questionText: '“可怜九月初三夜，露似真珠月似弓”中“可怜”的意思是？',
    options: ['A. 值得同情', 'B. 可爱', 'C. 可惜', 'D. 寒冷'],
    answer: 'B',
    analysis: '古诗中“可怜”常作古今异义词，此处意为“可爱”。',
    mnemonic: '古诗赏析切忌白话直译，遇到熟词先查古义！',
  },
];

/** 当某单科题量不足时，用参数化基础计算/规律题安全补齐至目标题量 */
export function buildSupplementalMathQuestion(seedIndex: number): QuizQuestion {
  const a = 12 + seedIndex * 3;
  const b = 8 + seedIndex * 2;
  const h = 6 + (seedIndex % 4) * 2;
  const area = ((a + b) * h) / 2;
  return {
    id: `qz_gen_${seedIndex}_${Date.now()}`,
    type: 'fill',
    grade: '五年级',
    subject: '数学',
    knowledgeNodeId: 'gs_5_geo_01',
    knowledgeNodeName: '直线形计算（梯形与组合图形）',
    questionText: `拓展巩固：一个梯形上底 $${a}\\text{ m}$、下底 $${b}\\text{ m}$、高 $${h}\\text{ m}$，它的面积是（    ）$\\text{m}^2$。`,
    answer: String(area),
    acceptableAnswers: [String(area), `${area}平方米`],
    analysis: `代入梯形面积公式 $S = \\frac{(${a} + ${b}) \\times ${h}}{2} = ${area}\\text{ m}^2$。`,
    mnemonic: '梯形面积公式记牢：上底加下底，乘高除以 $2$！',
  };
}
