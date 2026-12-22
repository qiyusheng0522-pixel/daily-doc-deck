// 管理后台标准表单定义：字段与选项逐项取自客户原表《老年认知障碍人群专项健康档案（通用表单集·V1.0）》。
// 未经客户确认的医学评分与业务规则不在此补造，只配置结构。

export type FieldType =
  | "text" | "number" | "textarea" | "date" | "datetime" | "radio" | "checkbox" | "select"
  | "group" | "table" | "scale" | "signature" | "attachment" | "person" | "org" | "computed" | "static";

export type ShowIf = { field: string; op: "eq" | "includes" | "outside"; value: string | number | [number, number] };

export type Field = {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  unit?: string;
  required?: boolean;
  readonly?: boolean;
  min?: number;
  max?: number;
  defaultValue?: string;
  help?: string;
  showIf?: ShowIf;
  /** 明细表列 */
  columns?: Field[];
  /** 固定行（原表逐行列出的项目）；缺省为可重复明细 */
  rows?: string[];
  /** 固定行的只读说明（如核查要点） */
  rowHints?: Record<string, string>;
  /** 固定行的表头（原表列名），如 ["项目", "工具/量表"] */
  rowHeads?: string[];
  /** 固定行带原表的“序号”列 */
  numbered?: boolean;
  /** 量表条目 */
  items?: string[];
  /** 计算字段类型 */
  compute?: "age" | "ad8Total" | "ad8Result" | "consent" | "reassess";
  /** 静态展示文本（原表条款等） */
  text?: string[];
};

export type FormCategory = "基础档案" | "筛查评估" | "干预" | "持续管理" | "家庭照护" | "安全及质控";
export type FormStatus = "草稿" | "已发布" | "已停用";
/** 原表档案目录的填写要求 */
export type FormRequirement = "必填" | "按需" | "每季度" | "必签";

export type FormDef = {
  key: string;
  code: string;
  name: string;
  category: FormCategory;
  mode: string;
  version: number;
  status: FormStatus;
  roles: string[];
  audit: boolean;
  auditRole?: string;
  signature: boolean;
  source: string;
  entry: string;
  perElder: boolean;
  standard: boolean;
  note?: string;
  /** 原表档案目录：主要内容、填写要求 */
  content?: string;
  requirement?: FormRequirement;
  /** 原表末页：必设表，不得删减 */
  mandatory?: boolean;
  /** 原表逐行登记的列：业务列表按这些字段、按原表列序展示 */
  listFields?: string[];
  /** 原表表格下方的“说明”原文 */
  remarks?: string[];
  fields: Field[];
  updatedBy?: string;
  updatedAt?: string;
  id?: string;
};

/** 原表封面、使用说明与填写规则（逐字取自客户原表第1—2页及末页）。 */
export const ARCHIVE_GUIDE = {
  title: "老年认知障碍人群专项健康档案",
  subtitle: "江苏省社区老年认知训练站　通用表单集·V1.0",
  issuer: "省老年认知障碍防治指导中心　制",
  usage: "本档案依据《江苏省社区老年认知训练站建设标准（2026年版）》及《关于开展老年认知训练站建设工作的实施方案》设计，覆盖“筛查—评估—分级—干预—随访—转诊—照护”全流程，与居民电子健康档案同步管理。",
  rules: [
    "每人一档，一人一号，档案编号唯一；纸质档案按年度装订，电子档案随居民电子健康档案动态更新。",
    "表 1、表 2 必填；表 3 至表 12 按对象情况填写；表 13 每季度自查一次。",
    "记录使用不易褪色笔书写，修改时划改并签名，不得涂改、伪造、销毁。",
    "涉及居民健康信息严格保密，仅限本机构授权人员查阅。",
  ],
  numbering: "档案编号采用“6 位行政区划代码＋3 位机构代码＋4 位建档流水号”结构，例如：320102-045-0017，即 320102（南京市玄武区）、045（训练站机构代码）、0017（建档顺序号）。转诊接续对象保留原编号，在原编号后加“-转”字样，便于全程追溯。",
  closing: "本表单集随《江苏省社区老年认知训练站建设标准》同步使用，由省老年认知障碍防治指导中心统一制式，各地可结合辖区实际增补表单，但表 1—表 7、表 13 及知情同意书为必设表，不得删减。",
};

export const AD8_QUESTIONS = [
  "判断力有困难", "对业余爱好、运动的兴趣下降", "反复重复相同的事情", "学习如何使用工具有困难",
  "忘记正确的年份和月份", "处理复杂的财务问题有困难", "记住约定的时间有困难", "每天都有思考和／或记忆方面的问题",
];

export const RISK_LEVELS = [
  { value: "绿色（低风险）", target: "认知正常及主观认知下降", reassess: "12个月", requirement: "健康宣教＋每年随访1次" },
  { value: "黄色（中风险/可转诊）", target: "轻度认知障碍", reassess: "6个月", requirement: "开具双向转诊单，协助预约上级指导中心门诊就诊至少1次；上级指导中心专家远程指导，社区训练站治疗师、家庭医生联合制定非药物干预计划；制定基础认知训练计划：每周1-2次、每次30分钟、一周期（累计≥20小时），3—6人小组制（视情况可以增减人数），侧重单认知域训练；家庭作业每周1次、每次30分钟；开展血压/血糖/睡眠/体重等危险因素管理" },
  { value: "橙色（中高风险/需转诊）", target: "轻度、中度痴呆", reassess: "3个月", requirement: "开具双向转诊单，协助预约上级指导中心门诊/住院，进一步行确诊检查并制定治疗方案；上级医院专家与社区训练站治疗师、家庭医生联合制定非药物干预计划；制定强化认知训练计划：每周2—3次、每次20-30分钟、一周期（累计≥36小时），3—6人小班制（视情况可以增减人数），侧重多认知域联合训练与双任务练习、小组个训结合、嵌入生活化任务；家庭作业每周2次、每次20—30分钟；开展血压/血糖/睡眠/体重等危险因素管理。" },
  { value: "红色（高风险/需转诊）", target: "重度痴呆", reassess: "即时", requirement: "开具双向转诊单，协助预约上级指导中心住院，进一步行确诊检查并制定治疗方案；上级医院专家与社区训练站治疗师、家庭医生联合制定非药物干预计划；评估长期照护计划：符合家庭病床准入条件的行动不便对象，可纳入家庭病床，在家庭病床框架内开展上门评估与康复干预；开展血压/血糖/睡眠/体重等危险因素管理，必要时预约上级医院门诊。" },
  { value: "紫色（极高风险/立即转诊）", target: "急性意识障碍/卒中样症状；MMSE短期显著下降并伴ADL受损；自/他伤风险；严重药物不良反应", reassess: "原表未填", requirement: "立即纳入急救班，立即启动四级联动服务网络急救预案绿色通道，或拨打120，尽快转至上级医院就诊" },
] as const;
export const URGENT_LEVEL = "紫色（极高风险/立即转诊）";

export const CONSENT_TERMS = [
  "1.服务内容：认知功能免费初筛、老年综合评估、健康宣教、认知功能训练与康复、随访管理、双向转诊协助、家庭医生签约服务等；其中初筛、随访管理属国家基本公共卫生服务项目，免费提供。",
  "2.认知康复训练等非基本公共卫生服务项目，需经二、三级以上医疗机构确诊后由医师评估开具医嘱，并按物价和医保政策规定收费；AD-8 问卷等筛查工具不单独收费。",
  "3.训练站不承担认知障碍疾病的确诊工作，如评估发现需要进一步诊治，将按规定转诊至二、三级医疗机构，并在上级医疗机构指导下酌情开展经许可的经颅磁刺激等治疗项目。",
  "4.本人（或家属）已知悉：服务过程涉及认知功能、情绪状态、生活能力等信息采集，相关资料纳入居民电子健康档案并由训练站专人保管，仅用于服务管理；在法律法规允许范围内，可用于教学、科研与统计分析，相关信息作匿名化处理。",
  "5.本人（家属）有权了解本人服务记录、提出疑问，并对服务内容提出意见；可随时自愿退出，退出不影响其继续享有其他医疗和公共卫生服务。",
  "6.本人承诺如实提供病史、用药及照护情况，配合随访与复评；如出现病情变化（如病情快速进展、精神行为异常、急性躯体疾病）将及时告知并接受转诊。",
];

/** 知情同意书导语（原表附页首段）；签署人身份、姓名、与患者关系在下方签署栏填写。 */
export const CONSENT_PREAMBLE = "本人（□患者本人 □法定监护人 □家属，姓名、与患者关系见签署栏）已知悉社区老年认知训练站提供的服务内容，现予确认：";

const t = (key: string, label: string, extra: Partial<Field> = {}): Field => ({ key, label, type: "text", ...extra });
const std = { version: 1, status: "已发布" as FormStatus, standard: true, perElder: true, signature: true };

const ASSESS_ROWS = [
  "认知功能｜MMSE（总分30）", "认知功能｜MoCA（总分30）", "认知功能｜SCD-Q9", "执行与工具性日常能力｜IADL", "基本日常活动能力｜ADL / Barthel指数",
  "跌倒风险｜跌倒风险评估量表", "营养风险｜营养风险筛查", "情绪状态｜GDS / 焦虑抑郁评估", "睡眠状况｜睡眠质量与失眠评估",
  "视听觉功能｜视力/听力/助听器使用", "吞咽功能｜吞咽障碍筛查（合并者）", "合并症与用药｜共病诊断与现用药清单",
];
const RISK_FACTORS = ["高血压", "糖尿病", "血脂异常", "房颤", "脑卒中病史/脑血管病", "肥胖/体重管理", "吸烟", "饮酒", "体力活动不足", "睡眠障碍", "抑郁/焦虑", "听力下降", "视力下降", "跌倒既往史"];
const QC_ITEMS: Record<string, string> = {
  "档案完整性": "表1、表2、表5、表6、表7齐全，签字无缺漏",
  "编号与归档": "一人一档、编号唯一、纸质电子一致",
  "筛查转介闭环": "阳性者2周内转介并完成评估",
  "分级与方案一致": "分级与训练频次、时长、家庭作业相符",
  "复评及时性": "入组对象6个月内至少1次复评记录",
  "转诊闭环": "上下转诊单据与接续记录齐全",
  "训练记录规范": "逐次训练有日期、内容、完成度、签名",
  "照护者培训": "4节家庭课程完成情况可查",
  "不良事件处置": "事件登记、处置、复盘完整",
  "隐私与安全": "档案专人保管、查阅有记录、信息不外泄",
  "数据上报": "月度/季度数据按时报送上级指导中心",
  "费用与医保": "无违规收费、无串换项目",
};
export const QC_ITEM_KEYS = Object.keys(QC_ITEMS);

export const STANDARD_FORMS: FormDef[] = [
  {
    ...std, key: "t1", content: "编号、人口学信息、联系方式、监护/知情同意", requirement: "必填", mandatory: true, code: "表1", name: "档案首页与基本信息", category: "基础档案", mode: "一人一份，更新保留历史", roles: ["个案管理师"], audit: false,
    source: "客户表1，第3页", entry: "老人管理→新增老人/档案详情→基本信息",
    fields: [
      t("archive_no", "档案编号", { readonly: true, help: "6位行政区划代码＋3位机构代码＋4位流水号" }),
      { key: "created_date", label: "建档日期", type: "date", required: true },
      t("name", "姓名", { required: true }),
      { key: "gender", label: "性别", type: "radio", options: ["男", "女"], required: true },
      { key: "birth", label: "出生日期", type: "date", required: true },
      { key: "age", label: "年龄", type: "computed", compute: "age", unit: "岁" },
      t("id_no", "身份证号"),
      t("phone", "联系电话"),
      t("address", "现居住地址"),
      { key: "living", label: "居住类型", type: "radio", options: ["与配偶/子女同住", "独居", "养老机构", "其他"] },
      t("living_other", "其他居住类型", { showIf: { field: "living", op: "eq", value: "其他" } }),
      { key: "education", label: "文化程度", type: "radio", options: ["文盲", "小学", "初中", "高中/中专", "大专及以上"] },
      t("language", "语言/方言"),
      { key: "insurance", label: "医保类型", type: "checkbox", options: ["职工医保", "居民医保", "异地医保", "自费", "长护险"], help: "可多选，如同时参加长护险" },
      { key: "family_doctor", label: "是否签约家庭医生", type: "radio", options: ["是", "否"] },
      t("family_doctor_team", "家庭医生团队", { showIf: { field: "family_doctor", op: "eq", value: "是" } }),
      { key: "caregiver", label: "主要照护者", type: "radio", options: ["配偶", "子女", "保姆", "机构", "无固定照护者"] },
      t("caregiver_phone", "照护者联系方式"),
      { key: "ehr", label: "是否已在本机构建立居民电子健康档案", type: "radio", options: ["是", "否"] },
      { key: "ehr_date", label: "建档时间", type: "date", showIf: { field: "ehr", op: "eq", value: "是" } },
      t("ehr_no", "档案编号（居民电子健康档案）", { showIf: { field: "ehr", op: "eq", value: "是" } }),
      { key: "consent", label: "知情同意书签署", type: "computed", compute: "consent", help: "引用实际签署记录，不可手工填写" },
      { key: "manager", label: "档案管理人", type: "person" },
    ],
  },
  {
    ...std, key: "consent", content: "服务内容、隐私保护、退出机制", requirement: "必签", mandatory: true, code: "附页", name: "知情同意书", category: "基础档案", mode: "每次签署一份，保留签署文本版本", roles: ["个案管理师"], audit: false,
    source: "客户附页，第17—18页", entry: "老人档案→知情同意",
    fields: [
      { key: "terms", label: "知情同意书条款", type: "static", text: [CONSENT_PREAMBLE, ...CONSENT_TERMS] },
      { key: "signer_role", label: "签署人身份", type: "radio", options: ["患者本人", "法定监护人", "家属"], required: true },
      t("signer_name", "签署人（本人/监护人/家属）", { required: true }),
      t("relation", "与患者关系"),
      { key: "sign_date", label: "日期", type: "date", required: true },
      { key: "staff", label: "服务人员", type: "person" },
      { key: "review_sign", label: "复核签名", type: "signature" },
      { key: "sign_mode", label: "签署方式", type: "radio", options: ["纸质签署件", "经确认的电子签署方式"], help: "电子签署效力和身份核验方式待客户确认" },
      { key: "seal", label: "机构盖章 / 纸质签署件", type: "attachment" },
      { key: "withdrawn", label: "是否已退出", type: "radio", options: ["否", "是"], help: "退出后停止非必要服务，依法保留历史记录" },
    ],
  },
  {
    ...std, key: "t2", content: "AD-8条目、筛查结果、转介处理", requirement: "必填", mandatory: true, code: "表2", name: "认知风险初筛记录表（AD-8）", category: "筛查评估", mode: "每次筛查一条记录", roles: ["筛查人员"], audit: false,
    source: "客户表2，第4页", entry: "业务管理→认知筛查→新增", note: "提交后自动归档；异常结果进入待转介/待评估列表，筛查不等于确诊。",
    fields: [
      { key: "screen_date", label: "筛查日期", type: "date", required: true },
      { key: "scene", label: "筛查场景", type: "radio", options: ["年度健康体检", "门诊", "社区活动", "其他"] },
      t("scene_other", "其他筛查场景", { showIf: { field: "scene", op: "eq", value: "其他" } }),
      { key: "method", label: "筛查方式", type: "radio", options: ["纸质问卷", "电子筛查平板", "认知智能体"] },
      t("screener", "筛查人员/机构", { required: true }),
      { key: "agree", label: "知情同意", type: "radio", options: ["已口头告知并同意", "未同意"], required: true, help: "未同意时不继续未经同意的筛查" },
      { key: "refer", label: "是否转介训练站", type: "radio", options: ["是", "否"] },
      { key: "refer_date", label: "转介日期", type: "date", required: true, showIf: { field: "refer", op: "eq", value: "是" } },
      { key: "ad8", label: "AD-8 条目", type: "scale", items: AD8_QUESTIONS, options: ["是", "否"], required: true, showIf: { field: "agree", op: "eq", value: "已口头告知并同意" } },
      { key: "ad8_total", label: "AD-8总分", type: "computed", compute: "ad8Total", help: "缺题不出最终得分", showIf: { field: "agree", op: "eq", value: "已口头告知并同意" } },
      { key: "ad8_result", label: "判定", type: "computed", compute: "ad8Result", help: "0—1分：认知正常；2分以上：认知异常（转诊至认知训练站）", showIf: { field: "agree", op: "eq", value: "已口头告知并同意" } },
      { key: "opinion", label: "处理意见", type: "textarea" },
      { key: "sign", label: "签名", type: "signature", required: true },
    ],
  },
  {
    ...std, key: "t3", content: "SCD-Q9、MMSE/MoCA、ADL/IADL、跌倒、营养、情绪、睡眠", requirement: "按需", mandatory: true, code: "表3", name: "认知功能与老年综合评估表", category: "筛查评估", mode: "每次评估一份，各量表可分别完成后汇总", roles: ["医生"], audit: false,
    source: "客户表3，第5页", entry: "综合评估→新增评估", note: "未提供完整题项和阈值的量表先支持结果录入；缺失项目标记未评估，不推断正常。",
    fields: [
      { key: "assess_date", label: "评估日期", type: "date", required: true },
      { key: "doctor", label: "评估医师", type: "person", required: true },
      { key: "edu_adjust", label: "文化程度划界校正", type: "radio", options: ["已校正"], help: "原表仅设“已校正”一项，未勾选即未校正" },
      t("edu_basis", "校正依据", { showIf: { field: "edu_adjust", op: "eq", value: "已校正" } }),
      { key: "items", label: "评估项目", type: "table", rows: ASSESS_ROWS, rowHeads: ["项目", "工具/量表"], columns: [t("score", "得分/结果"), t("judge", "判定与说明")] },
    ],
  },
  {
    ...std, key: "t4", content: "慢病、吸烟饮酒、运动、视听觉等", requirement: "按需", mandatory: true, code: "表4", name: "危险因素与共病管理记录表", category: "筛查评估", mode: "每个危险因素可多次复查", roles: ["医生", "个案管理师"], audit: false,
    source: "客户表4，第6页", entry: "危险因素与共病→新增记录", note: "未填写的危险因素不判断为不存在；随访结果关联表7。",
    remarks: ["本表用于生活方式干预与随访管理，危险因素控制情况纳入认知训练效果评价；合并慢病患者按基本公共卫生服务规范同步纳入慢病管理（可与基层慢病筛防中心合并管理）。"],
    fields: [
      { key: "record_date", label: "记录日期", type: "date", required: true },
      { key: "factors", label: "危险因素", type: "table", rows: RISK_FACTORS, rowHeads: ["危险因素"], columns: [t("baseline", "基线值/现状"), t("measure", "管理措施"), { key: "follow_date", label: "随访日期", type: "date" }, t("result", "复查结果")] },
      { key: "sign", label: "签名", type: "signature" },
    ],
  },
  {
    ...std, key: "t5", content: "四色分级、训练频次时长、家庭作业", requirement: "必填", mandatory: true, code: "表5", name: "风险分级与分类干预方案表", category: "干预", mode: "按确认分级建立方案，保留历次版本", roles: ["医生"], audit: true, auditRole: "医生",
    source: "客户表5，第7—8页", entry: "风险分级与干预→制定方案", note: "方案需专业审核后生效；紫色紧急情况不等待常规审核。",
    listFields: ["level", "reassess", "owner", "made_date", "enroll_date", "plan_version"],
    remarks: ["所有需入组对象评估后 2 周内完成入组，方案调整须填写本表末栏并注明调整原因。"],
    fields: [
      { key: "level", label: "风险分级", type: "radio", options: RISK_LEVELS.map(l => l.value), required: true },
      { key: "reassess", label: "复评周期", type: "computed", compute: "reassess" },
      { key: "plan", label: "干预计划内容", type: "textarea", required: true },
      { key: "owner", label: "责任人员", type: "person", required: true },
      { key: "made_date", label: "制定日期", type: "date", required: true },
      { key: "enroll_date", label: "入组日期（评估后 2 周内）", type: "date", help: "所有需入组对象评估后 2 周内完成入组" },
      t("plan_version", "方案版本", { help: "原表末栏“方案版本/调整日期”" }),
      { key: "adjusted", label: "是否为调整方案", type: "radio", options: ["否", "是"] },
      { key: "adjust_date", label: "调整日期", type: "date", required: true, showIf: { field: "adjusted", op: "eq", value: "是" } },
      { key: "adjust_reason", label: "调整原因", type: "textarea", required: true, help: "方案调整须注明调整原因", showIf: { field: "adjusted", op: "eq", value: "是" } },
    ],
  },
  {
    ...std, key: "t6", content: "逐次训练内容、完成度、不良反应", requirement: "必填", mandatory: true, code: "表6", name: "认知训练过程记录表", category: "干预", mode: "每次训练一条记录", roles: ["训练人员"], audit: false,
    source: "客户表6，第9页", entry: "认知训练→新增训练记录", note: "出现原表所列不适应暂停并咨询医生；血压异常升高、胸痛气促、肢体言语障碍、血糖异常、精神行为异常、跌倒等立即停止并登记表11。",
    listFields: ["time", "form", "domains", "minutes", "completion", "adverse", "sign"],
    remarks: ["训练形式：小组训练/个别训练/居家作业指导/远程指导。认知域：记忆力、注意力、执行功能、定向力、视空间能力、语言能力、计算能力、逻辑与问题解决、手指精细运动、综合性训练。",
      "每次训练控制在 20—30 分钟；出现持续头痛、失眠、情绪异常等不适应立即暂停并咨询医生；血压异常升高、突发胸痛气促、肢体言语障碍、血糖异常、精神行为异常、跌倒等，立即停止训练并转填表 11。"],
    fields: [
      { key: "time", label: "日期", type: "datetime", required: true },
      { key: "form", label: "训练形式", type: "radio", options: ["小组训练", "个别训练", "居家作业指导", "远程指导"], required: true },
      { key: "domains", label: "训练内容（认知域）", type: "checkbox", options: ["记忆力", "注意力", "执行功能", "定向力", "视空间能力", "语言能力", "计算能力", "逻辑与问题解决", "手指精细运动", "综合性训练"], required: true },
      { key: "minutes", label: "时长", type: "number", unit: "分钟", min: 0, required: true, help: "原表20—30分钟，异常时记录原因" },
      t("minutes_reason", "时长异常原因", { required: true, showIf: { field: "minutes", op: "outside", value: [20, 30] } }),
      t("completion", "完成度", { help: "记录实际完成情况；量化选项待客户确认" }),
      { key: "adverse", label: "不良反应/备注", type: "textarea", help: "异常可关联表11" },
      { key: "sign", label: "签名", type: "signature", required: true },
    ],
  },
  {
    ...std, key: "t10", content: "练习完成度、问题反馈", requirement: "按需", mandatory: false, code: "表10", name: "居家巩固与家庭作业记录表", category: "干预", mode: "每次作业一条记录", roles: ["训练人员", "个案管理师"], audit: false,
    source: "客户表10，第13页", entry: "居家干预→作业记录", note: "黄色时长与表5存在差异，确认前不自动下发固定时长。",
    listFields: ["date", "content", "plan_minutes", "actual", "completion", "guide", "feedback"],
    remarks: ["黄色对象家庭作业每周 1 次×15 分钟；橙色对象每周 2 次×20—30 分钟；每两周由个案管理师电话/微信随访并记录练习完成度与问题，必要时调整下周训练脚本。"],
    fields: [
      { key: "date", label: "日期", type: "date", required: true },
      t("content", "作业内容（认知域）", { required: true }),
      { key: "plan_minutes", label: "计划时长", type: "number", unit: "分钟", min: 0 },
      t("actual", "实际完成"),
      { key: "completion", label: "完成度", type: "radio", options: ["完成", "部分", "未完成"], required: true },
      t("guide", "家属指导人"),
      { key: "feedback", label: "问题与反馈", type: "textarea" },
    ],
  },
  {
    ...std, key: "t7", content: "随访时间、复评结果、方案调整", requirement: "必填", mandatory: true, code: "表7", name: "随访与复评记录表", category: "持续管理", mode: "每次随访一条", roles: ["个案管理师"], audit: false,
    source: "客户表7，第10页", entry: "随访与复评→新增记录", note: "原表随访频率：紫色、橙色及红色每3个月，黄色每6个月，绿色每年1次；与表5差异待确认。",
    listFields: ["date", "way", "tool_result", "adherence", "risk_control", "adjust", "next_date", "sign"],
    remarks: ["随访方式包括门诊随访、上门随访、电话/微信随访、家庭医生随访；随访频率按风险分级执行（紫色、橙色及红色每3个月，黄色每6个月，绿色每年1次，特殊情况按医嘱加频）。"],
    fields: [
      { key: "date", label: "随访日期", type: "date", required: true },
      { key: "way", label: "随访方式", type: "radio", options: ["门诊随访", "上门随访", "电话/微信随访", "家庭医生随访"], required: true },
      { key: "tool_result", label: "复评工具与结果", type: "textarea" },
      { key: "adherence", label: "依从性评价", type: "textarea" },
      { key: "risk_control", label: "危险因素控制情况", type: "textarea" },
      { key: "adjust", label: "方案调整意见", type: "textarea", help: "需调整时关联表5" },
      { key: "next_date", label: "下次随访日期", type: "date" },
      { key: "sign", label: "签名", type: "signature", required: true },
    ],
  },
  {
    ...std, key: "t8", content: "向上/向下/紧急转诊及接续情况", requirement: "按需", mandatory: false, code: "表8", name: "双向转诊记录表", category: "持续管理", mode: "每次转诊独立记录", roles: ["医生"], audit: false,
    source: "客户表8，第11页", entry: "双向转诊→发起转诊", note: "紧急转诊优先处置，不等待系统状态流转。",
    listFields: ["type", "from_org", "date", "reason", "to_org", "receive_date", "conclusion", "arrangement"],
    remarks: ["向上转诊指初筛阳性、疑似认知障碍对象转至二、三级医院记忆门诊/神经内科/老年医学科；紧急转诊指病情快速进展、精神行为异常、急性躯体疾病直接转诊急诊。转诊单据与接收记录须一并归档，实现上下转诊闭环可追溯。"],
    fields: [
      { key: "type", label: "转诊类型", type: "radio", options: ["向上转诊（确诊）", "向下承接（接续干预）", "紧急转诊"], required: true },
      { key: "from_org", label: "转出机构/科室", type: "org", required: true },
      { key: "date", label: "转诊日期", type: "date", required: true },
      { key: "reason", label: "转诊原因与依据", type: "textarea", required: true },
      { key: "to_org", label: "接收机构/科室", type: "org", required: true },
      { key: "receive_date", label: "接诊日期", type: "date" },
      { key: "conclusion", label: "诊断/处理结论", type: "textarea" },
      { key: "arrangement", label: "接续安排", type: "textarea" },
      { key: "docs", label: "转诊单据与接收记录", type: "attachment", help: "原表要求归档" },
    ],
  },
  {
    ...std, key: "t12", content: "家医签约、家庭病床、上门服务、医保支付", requirement: "按需", mandatory: false, code: "表12", name: "其他服务记录表", category: "持续管理", mode: "每次服务一条记录", roles: ["个案管理师"], audit: false,
    source: "客户表12，第15页", entry: "其他服务→新增记录", note: "医保支付仅记录实际次数及金额，不提供收费、结算或服务包购买功能。",
    listFields: ["category", "content", "date", "handler"],
    fields: [
      { key: "category", label: "服务类别", type: "select", options: ["家庭医生签约", "家庭病床", "上门服务", "医保支付", "健康宣教参与", "远程会诊/专家支持", "其他"], required: true },
      { key: "fd_items", label: "服务内容", type: "checkbox", options: ["上门认知评估", "照护者指导", "居家照护宣教", "其他"], showIf: { field: "category", op: "eq", value: "家庭医生签约" } },
      { key: "bed_items", label: "服务内容", type: "checkbox", options: ["上门评估", "上门康复干预"], showIf: { field: "category", op: "eq", value: "家庭病床" } },
      { key: "home_items", label: "服务内容", type: "checkbox", options: ["行动不便对象上门评估", "送药/送教具", "其他"], showIf: { field: "category", op: "eq", value: "上门服务" } },
      { key: "pay_items", label: "服务内容", type: "checkbox", options: ["认知康复训练（按次）", "免费公卫服务"], showIf: { field: "category", op: "eq", value: "医保支付" } },
      { key: "pay_times", label: "次数", type: "number", min: 0, showIf: { field: "category", op: "eq", value: "医保支付" } },
      { key: "pay_amount", label: "金额", type: "number", unit: "元", min: 0, showIf: { field: "category", op: "eq", value: "医保支付" } },
      { key: "edu_items", label: "服务内容", type: "checkbox", options: ["讲座", "小组活动", "宣传周/阿尔茨海默病日活动"], showIf: { field: "category", op: "eq", value: "健康宣教参与" } },
      { key: "remote_items", label: "服务内容", type: "checkbox", options: ["市级专家坐诊", "远程会诊", "带教查房"], showIf: { field: "category", op: "eq", value: "远程会诊/专家支持" } },
      { key: "content", label: "内容", type: "textarea", help: "勾选项以外的内容（如“其他”）在此填写" },
      { key: "date", label: "日期", type: "date", required: true },
      { key: "handler", label: "经办人", type: "person", required: true },
    ],
  },
  {
    ...std, key: "t9", content: "照护者信息、4节家庭课程、喘息陪护", requirement: "按需", mandatory: false, code: "表9", name: "家属（照护者）信息与培训记录表", category: "家庭照护", mode: "支持多名照护者", roles: ["个案管理师", "训练人员"], audit: false,
    source: "客户表9，第12页", entry: "家属照护→照护者及培训",
    listFields: ["name", "relation", "phone", "primary", "ability", "home_safety", "lost_risk"],
    fields: [
      t("name", "家属/照护者姓名", { required: true }),
      t("relation", "与患者关系"),
      t("phone", "联系电话"),
      { key: "primary", label: "是否主要照护者", type: "radio", options: ["是", "否"] },
      { key: "ability", label: "照护能力评估", type: "radio", options: ["可独立照护", "需协助", "完全依赖"] },
      { key: "burden", label: "照护负担与困难", type: "textarea" },
      { key: "home_safety", label: "居家安全状况", type: "radio", options: ["已评估并整改", "未评估"] },
      { key: "lost_risk", label: "走失风险", type: "radio", options: ["无", "有"] },
      t("lost_measure", "走失风险措施", { showIf: { field: "lost_risk", op: "eq", value: "有" } }),
      { key: "courses", label: "家庭课程培训记录", type: "table", rows: ["第1节｜识别早期信号与就医", "第2节｜家居安全与走失预防", "第3节｜沟通与情绪管理", "第4节｜药物与随访"], rowHeads: ["家庭课程", "课程名称"],
        columns: [{ key: "date", label: "培训日期", type: "date" }, t("attendee", "参加人"), { key: "rating", label: "评价", type: "select", options: ["掌握", "基本掌握", "需再培训"] }, t("sign", "签名")] },
      { key: "respite", label: "喘息陪护（志愿者＋社工陪同训练）情况", type: "radio", options: ["有", "无"] },
      { key: "respite_date", label: "日期", type: "date", showIf: { field: "respite", op: "eq", value: "有" } },
      { key: "respite_hours", label: "时长", type: "number", unit: "小时", min: 0, showIf: { field: "respite", op: "eq", value: "有" } },
    ],
  },
  {
    ...std, key: "t11", content: "跌倒、血压异常、精神行为异常等", requirement: "按需", mandatory: false, code: "表11", name: "不良事件与应急处置记录表", category: "安全及质控", mode: "每次事件一条记录", roles: ["训练人员", "医生"], audit: false,
    source: "客户表11，第14页", entry: "不良事件→新增事件", note: "当日登记，站点例会复盘；系统提示不代替紧急救治。",
    listFields: ["time", "type", "desc", "handling", "referred", "improve", "sign"],
    remarks: ["所有不良事件须在事件发生后当日登记，并在站点工作例会上复盘分析，必要时修订个性化安全防护措施。"],
    fields: [
      { key: "time", label: "日期时间", type: "datetime", required: true },
      { key: "type", label: "事件类型", type: "checkbox", options: ["跌倒", "血压异常", "胸痛气促", "肢体言语障碍", "血糖异常", "精神行为异常", "其他"], required: true, help: "同一事件可勾选多项" },
      t("type_other", "其他事件类型", { required: true, showIf: { field: "type", op: "includes", value: "其他" } }),
      { key: "desc", label: "事件描述", type: "textarea", required: true },
      { key: "handling", label: "现场处置", type: "checkbox", options: ["停止训练", "急救", "呼叫120", "通知家属", "通知医生"] },
      { key: "referred", label: "是否转诊/就医", type: "radio", options: ["是", "否"] },
      t("hospital", "就诊机构", { required: true, showIf: { field: "referred", op: "eq", value: "是" } }),
      { key: "improve", label: "后续改进", type: "textarea", help: "记录复盘及措施" },
      { key: "sign", label: "签名", type: "signature", required: true },
    ],
  },
  {
    ...std, key: "t13", content: "季度自查、问题整改", requirement: "每季度", mandatory: true, code: "表13", name: "档案质量核查表", category: "安全及质控", mode: "每季度自查一次", roles: ["质控人员", "训练站负责人"], audit: false, perElder: false,
    source: "客户表13，第16页", entry: "质量管理→季度质量核查", note: "纸电一致、实际服务规范、费用合规等由人工核查。",
    fields: [
      t("quarter", "核查季度", { required: true, help: "如 2026年第4季度" }),
      { key: "check_date", label: "自查日期", type: "date", required: true },
      { key: "checker", label: "自查人", type: "person", required: true },
      { key: "items", label: "核查项目", type: "table", rows: QC_ITEM_KEYS, rowHints: QC_ITEMS, rowHeads: ["核查项目", "核查要点"], numbered: true,
        columns: [{ key: "result", label: "结果", type: "select", options: ["符合", "不符合"] }, t("measure", "整改措施"), { key: "deadline", label: "整改时限", type: "date" }] },
      { key: "leader_sign", label: "站点负责人签字", type: "signature" },
      { key: "deadline", label: "整改完成期限", type: "date" },
    ],
  },
];

/** 业务管理二级菜单 → 对应表单 */
export const BIZ_MENUS = [
  { key: "t2", label: "筛查" }, { key: "t3", label: "综合评估" }, { key: "t4", label: "危险因素与共病" }, { key: "t5", label: "风险分级与干预" },
  { key: "t6", label: "认知训练" }, { key: "t7", label: "随访复评" }, { key: "t8", label: "双向转诊" }, { key: "t9", label: "家属照护" },
  { key: "t10", label: "居家干预" }, { key: "t11", label: "不良事件" }, { key: "t12", label: "其他服务" },
] as const;

export const CATEGORIES: FormCategory[] = ["基础档案", "筛查评估", "干预", "持续管理", "家庭照护", "安全及质控"];

/** 设计器左侧组件 */
export const PALETTE: { type: FieldType; label: string }[] = [
  { type: "text", label: "文本" }, { type: "number", label: "数字" }, { type: "radio", label: "单选" }, { type: "checkbox", label: "多选" },
  { type: "select", label: "下拉" }, { type: "date", label: "日期" }, { type: "datetime", label: "日期时间" }, { type: "attachment", label: "附件" },
  { type: "signature", label: "签名" }, { type: "person", label: "人员" }, { type: "org", label: "机构" }, { type: "scale", label: "量表" },
  { type: "table", label: "明细表" }, { type: "computed", label: "计算字段" }, { type: "group", label: "分组标题" }, { type: "textarea", label: "多行文本" },
];
export const TYPE_LABEL: Record<string, string> = { ...Object.fromEntries(PALETTE.map(p => [p.type, p.label])), static: "静态文本" };

export const ORGS = [
  { code: "045", name: "小市社区认知训练站", type: "社区训练站", region: "320106 南京市鼓楼区", parent: "南京市鼓楼医院记忆门诊" },
  { code: "001", name: "南京市鼓楼医院记忆门诊", type: "上级指导中心", region: "320106 南京市鼓楼区", parent: "—" },
];

export const ROLES = [
  { name: "省、市、区管理人员", scope: "辖区授权汇总", ops: "监管统计、质控；个人明细另行授权", menus: ["综合工作台", "质量管理"] },
  { name: "训练站负责人", scope: "本站授权档案", ops: "业务监督、质控、分配", menus: ["综合工作台", "老人管理", "业务管理", "质量管理"] },
  { name: "医生", scope: "授权老人", ops: "评估、分级确认、方案审核、转诊", menus: ["综合工作台", "老人管理", "业务管理"] },
  { name: "筛查人员", scope: "分配对象", ops: "初筛登记", menus: ["综合工作台", "业务管理"] },
  { name: "训练人员", scope: "分配对象", ops: "训练记录、家庭指导", menus: ["综合工作台", "业务管理"] },
  { name: "个案管理师", scope: "分配对象", ops: "建档、随访、照护及服务记录", menus: ["综合工作台", "老人管理", "业务管理"] },
  { name: "质控人员", scope: "授权机构", ops: "核查、整改复核", menus: ["综合工作台", "质量管理"] },
  { name: "系统管理员", scope: "配置范围", ops: "表单、量表、账号、权限；默认不读健康明细", menus: ["系统配置", "系统管理"] },
];
