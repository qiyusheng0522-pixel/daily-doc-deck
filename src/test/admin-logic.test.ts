import { describe, expect, it } from "vitest";
import { AD8_QUESTIONS, STANDARD_FORMS, type FormDef } from "@/data/admin/forms";
import { normalizeLegacy, ad8Result, ad8Total, adminSyncNotice, archiveCompleteness, ARCHIVE_NO, dueFollowups, findDuplicates, isLocked, rectifications, statusAfterSubmit, stripHidden, validateRecord, validateSchema } from "@/data/admin/logic";

const form = (k: string) => STANDARD_FORMS.find(f => f.key === k)!;
const answers = (yes: number) => Object.fromEntries(AD8_QUESTIONS.map((q, i) => [q, i < yes ? "是" : "否"]));

describe("管理后台表单规则", () => {
  it("标准表单为 13 张表加知情同意书", () => {
    expect(STANDARD_FORMS).toHaveLength(14);
    expect(STANDARD_FORMS.every(f => validateSchema(f).length === 0)).toBe(true);
  });
  it("AD-8 共 8 题，0—1 分认知正常，2 分以上认知异常", () => {
    expect(AD8_QUESTIONS).toHaveLength(8);
    expect(ad8Result(ad8Total(answers(0)))).toBe("认知正常");
    expect(ad8Result(ad8Total(answers(1)))).toBe("认知正常");
    expect(ad8Result(ad8Total(answers(2)))).toBe("认知异常（转诊至认知训练站）");
  });
  it("AD-8 缺题不出最终得分", () => {
    const a = answers(3); delete a[AD8_QUESTIONS[7]];
    expect(ad8Total(a)).toBeNull();
    expect(ad8Result(null)).toBeNull();
  });
  it("未同意时不要求 AD-8 条目；转介选是时要求日期", () => {
    const base = { screen_date: "2026-12-01", screener: "张", sign: "张" };
    expect(validateRecord(form("t2"), { ...base, agree: "未同意" })).toEqual([]);
    expect(validateRecord(form("t2"), { ...base, agree: "已口头告知并同意" }).some(e => e.includes("8 项"))).toBe(true);
    expect(validateRecord(form("t2"), { ...base, agree: "已口头告知并同意", ad8: answers(2), refer: "是" })).toEqual(["请填写「转介日期」"]);
  });
  it("隐藏字段的旧值在保存时清除", () => {
    const out = stripHidden(form("t1"), { name: "王", family_doctor: "否", family_doctor_team: "旧团队", ehr: "是", ehr_no: "A1" });
    expect(out.family_doctor_team).toBeUndefined();
    expect(out.ehr_no).toBe("A1");
  });
  it("训练时长超出 20—30 分钟时要求记录原因", () => {
    const base = { time: "2026-12-01T09:00", form: "小组训练", domains: ["记忆力"], sign: "李" };
    expect(validateRecord(form("t6"), { ...base, minutes: 25 })).toEqual([]);
    expect(validateRecord(form("t6"), { ...base, minutes: 45 })).toEqual(["请填写「时长异常原因」"]);
  });
  it("只有方案表需要审核，其余提交后直接归档并锁定", () => {
    expect(statusAfterSubmit(form("t5"))).toBe("待审核");
    expect(statusAfterSubmit(form("t2"))).toBe("已提交");
    expect(isLocked("已提交")).toBe(true);
    expect(isLocked("已退回")).toBe(false);
  });
  it("双向同步不下发草稿或未审核方案，无对应业务的表单只留后台", () => {
    expect(adminSyncNotice("t2", "草稿").label).toBe("尚未同步");
    expect(adminSyncNotice("t5", "待审核").label).toBe("待审核后同步");
    expect(adminSyncNotice("t13", "已提交").label).toBe("仅后台");
    expect(adminSyncNotice("t2", "已更正", { sync_state: "已同步", sync_message: "已回写原记录" })).toMatchObject({ label: "已同步", tone: "success" });
  });
  it("发布前发现重复字段、缺失引用和循环依赖", () => {
    const def: Pick<FormDef, "name" | "fields"> = { name: "扩展", fields: [
      { key: "a", label: "A", type: "text", showIf: { field: "b", op: "eq", value: "1" } },
      { key: "b", label: "B", type: "text", showIf: { field: "a", op: "eq", value: "1" } },
      { key: "b", label: "B2", type: "radio" },
      { key: "c", label: "C", type: "text", showIf: { field: "x", op: "eq", value: "1" } },
    ] };
    const e = validateSchema(def).join("|");
    expect(e).toContain("重复"); expect(e).toContain("循环依赖"); expect(e).toContain("不存在的字段"); expect(e).toContain("缺少选项");
  });
  it("档案完整性只认已生效记录，草稿不算齐全", () => {
    const c = archiveCompleteness([{ form_key: "t1", status: "草稿" }, { form_key: "t2", status: "已提交" }, { form_key: "t5", status: "待审核" }, { form_key: "t5", status: "已确认" }]);
    expect(c.missing).toEqual(["t1", "consent", "t6", "t7"]);
  });
  it("待随访取每人最近一次随访的下次随访日期", () => {
    const r = (patient_id: string, record_date: string, next_date?: string) => ({ form_key: "t7", status: "已提交" as const, patient_id, record_date, data: { next_date } });
    const due = dueFollowups([r("a", "2026-06-01", "2026-09-01"), r("a", "2026-09-01", "2027-03-01"), r("b", "2026-09-01", "2026-12-20")], "2026-12-21");
    expect(due.map(d => d.patient_id)).toEqual(["b"]);
  });
  it("季度核查不符合项进入整改记录", () => {
    const list = rectifications([{ id: "1", form_key: "t13", status: "已提交", data: { quarter: "Q3", items: { "转诊闭环": { result: "不符合", measure: "补单据" }, "数据上报": { result: "符合" } } }, business: { rectify: { "转诊闭环": { state: "已复核" } } } }]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ item: "转诊闭环", state: "已复核" });
  });
  it("原表档案目录：表1、2、5、6、7 必填，知情同意书必签，表13 每季度；表1—表7、表13 及知情同意书为必设表", () => {
    const by = (r: string) => STANDARD_FORMS.filter(f => f.requirement === r).map(f => f.key).sort();
    expect(by("必填")).toEqual(["t1", "t2", "t5", "t6", "t7"]);
    expect(by("必签")).toEqual(["consent"]);
    expect(by("每季度")).toEqual(["t13"]);
    expect(STANDARD_FORMS.filter(f => f.mandatory).map(f => f.key).sort()).toEqual(["consent", "t1", "t13", "t2", "t3", "t4", "t5", "t6", "t7"]);
  });
  it("选项用语与原表一致，早期记录读取时统一为原表写法", () => {
    expect(form("t7").fields.find(f => f.key === "way")!.options).toEqual(["门诊随访", "上门随访", "电话/微信随访", "家庭医生随访"]);
    expect(form("consent").fields.find(f => f.key === "signer_role")!.options).toEqual(["患者本人", "法定监护人", "家属"]);
    expect(form("t3").fields.find(f => f.key === "items")!.rows).toContain("认知功能｜SCD-Q9");
    expect(normalizeLegacy("t7", { way: "电话/微信" }).way).toBe("电话/微信随访");
    expect(normalizeLegacy("consent", { signer_role: "本人", relation: "本人" })).toEqual({ signer_role: "患者本人", relation: "本人" });
    expect(normalizeLegacy("t3", { items: { "认知功能｜SCD": { score: "5" } } }).items).toEqual({ "认知功能｜SCD-Q9": { score: "5" } });
  });
  it("档案编号格式与建档查重", () => {
    expect(ARCHIVE_NO.test("320102-045-0017")).toBe(true);
    expect(ARCHIVE_NO.test("320102-045-0017-转")).toBe(true);
    expect(ARCHIVE_NO.test("32010-045-0017")).toBe(false);
    const list = [{ name: "王建国", id_no: "320106194001011234", phone: "13800000000" }];
    expect(findDuplicates(list, { name: "别名", id_no: "320106194001011234" })).toHaveLength(1);
    expect(findDuplicates(list, { name: "王建国", phone: "13800000000" })).toHaveLength(1);
    expect(findDuplicates(list, { name: "王建国", phone: "13900000000" })).toHaveLength(0);
  });
});

import { listCell, recordSummary as summary } from "@/data/admin/logic";
import { printRows } from "@/components/admin/print";

describe("管理后台与客户原表版式一致", () => {
  const f = (k: string) => STANDARD_FORMS.find(x => x.key === k)!;
  it("逐行登记的表单按原表列序列出，列均来自表单字段", () => {
    expect(f("t6").listFields!.map(k => f("t6").fields.find(x => x.key === k)!.label)).toEqual(["日期", "训练形式", "训练内容（认知域）", "时长", "完成度", "不良反应/备注", "签名"]);
    expect(f("t7").listFields!.map(k => f("t7").fields.find(x => x.key === k)!.label)).toEqual(["随访日期", "随访方式", "复评工具与结果", "依从性评价", "危险因素控制情况", "方案调整意见", "下次随访日期", "签名"]);
    expect(f("t8").listFields!.map(k => f("t8").fields.find(x => x.key === k)!.label)).toEqual(["转诊类型", "转出机构/科室", "转诊日期", "转诊原因与依据", "接收机构/科室", "接诊日期", "诊断/处理结论", "接续安排"]);
    for (const d of STANDARD_FORMS) for (const k of d.listFields ?? []) expect(d.fields.some(x => x.key === k)).toBe(true);
  });
  it("表3 摘要只列已填写的量表，未填写不显示为正常", () => {
    expect(summary(f("t3"), { data: { items: { "认知功能｜MMSE（总分30）": { score: "20" }, "认知功能｜SCD-Q9": { score: "9" } } } })).toBe("MMSE 20 · SCD-Q9 9");
    expect(summary(f("t3"), { data: {} })).toBe("未填写");
  });
  it("表12 内容合并勾选项与次数金额；隐藏字段不出现在列表", () => {
    expect(listCell(f("t12"), "content", { category: "医保支付", pay_items: ["认知康复训练（按次）"], pay_times: 3, pay_amount: 120 })).toBe("认知康复训练（按次）、次数 3、金额 120 元");
    expect(listCell(f("t5"), "reassess", {})).toBe("");
    expect(listCell(f("t5"), "reassess", { level: "黄色（中风险/可转诊）" })).toBe("6个月");
  });
  it("表2 字段顺序同原表：是否转介训练站在 AD-8 条目之前；表3 校正只设“已校正”", () => {
    const keys = f("t2").fields.map(x => x.key);
    expect(keys.indexOf("refer")).toBeLessThan(keys.indexOf("ad8"));
    expect(f("t3").fields.find(x => x.key === "edu_adjust")!.options).toEqual(["已校正"]);
  });
  it("打印按原表四列版式并排短字段", () => {
    const html = printRows(f("t1"), { name: "张三", gender: "男" });
    expect(html).toContain("<th>姓名</th><td>张三</td><th>性别</th><td>男</td>");
  });
});

describe("客户原表明细无遗漏", () => {
  const f = (k: string) => STANDARD_FORMS.find(x => x.key === k)!;
  /** 表单中出现的全部文字：字段名、选项、固定行、列名、量表条目、条款。 */
  const words = (k: string) => f(k).fields.flatMap(x => [x.label, ...(x.options ?? []), ...(x.rows ?? []), ...(x.items ?? []), ...(x.text ?? []), ...Object.values(x.rowHints ?? {}),
    ...(x.columns ?? []).flatMap(c => [c.label, ...(c.options ?? [])])]).join("\n");
  // 逐项取自《认知障碍专项健康档案10-29-2》各表的项目名与勾选项。
  const ORIGINAL: Record<string, string[]> = {
    t1: ["档案编号", "建档日期", "姓名", "性别", "男", "女", "出生日期", "年龄", "身份证号", "联系电话", "现居住地址", "居住类型", "与配偶/子女同住", "独居", "养老机构", "其他", "文化程度", "文盲", "小学", "初中", "高中/中专", "大专及以上", "语言/方言",
      "医保类型", "职工医保", "居民医保", "异地医保", "自费", "长护险", "是否签约家庭医生", "团队", "主要照护者", "配偶", "子女", "保姆", "机构", "无固定照护者", "照护者联系方式", "是否已在本机构建立居民电子健康档案", "建档时间", "知情同意书签署", "档案管理人"],
    t2: ["筛查日期", "筛查场景", "年度健康体检", "门诊", "社区活动", "其他", "筛查方式", "纸质问卷", "电子筛查平板", "认知智能体", "筛查人员/机构", "知情同意", "已口头告知并同意", "未同意", "是否转介训练站", "转介日期",
      "判断力有困难", "对业余爱好、运动的兴趣下降", "反复重复相同的事情", "学习如何使用工具有困难", "忘记正确的年份和月份", "处理复杂的财务问题有困难", "记住约定的时间有困难", "每天都有思考和／或记忆方面的问题", "AD-8总分", "判定", "处理意见", "签名"],
    t3: ["评估日期", "评估医师", "文化程度划界校正", "已校正", "得分/结果", "判定与说明", "认知功能｜MMSE（总分30）", "认知功能｜MoCA（总分30）", "认知功能｜SCD-Q9", "执行与工具性日常能力｜IADL", "基本日常活动能力｜ADL / Barthel指数", "跌倒风险｜跌倒风险评估量表",
      "营养风险｜营养风险筛查", "情绪状态｜GDS / 焦虑抑郁评估", "睡眠状况｜睡眠质量与失眠评估", "视听觉功能｜视力/听力/助听器使用", "吞咽功能｜吞咽障碍筛查（合并者）", "合并症与用药｜共病诊断与现用药清单"],
    t4: ["基线值/现状", "管理措施", "随访日期", "复查结果", "高血压", "糖尿病", "血脂异常", "房颤", "脑卒中病史/脑血管病", "肥胖/体重管理", "吸烟", "饮酒", "体力活动不足", "睡眠障碍", "抑郁/焦虑", "听力下降", "视力下降", "跌倒既往史"],
    t5: ["绿色（低风险）", "黄色（中风险/可转诊）", "橙色（中高风险/需转诊）", "红色（高风险/需转诊）", "紫色（极高风险/立即转诊）", "复评周期", "责任人员", "制定日期", "入组日期", "方案版本", "调整日期", "调整原因"],
    t6: ["日期", "训练形式", "小组训练", "个别训练", "居家作业指导", "远程指导", "训练内容（认知域）", "记忆力", "注意力", "执行功能", "定向力", "视空间能力", "语言能力", "计算能力", "逻辑与问题解决", "手指精细运动", "综合性训练", "时长", "完成度", "不良反应/备注", "签名"],
    t7: ["随访日期", "随访方式", "门诊随访", "上门随访", "电话/微信随访", "家庭医生随访", "复评工具与结果", "依从性评价", "危险因素控制情况", "方案调整意见", "下次随访日期", "签名"],
    t8: ["转诊类型", "向上转诊（确诊）", "向下承接（接续干预）", "紧急转诊", "转出机构/科室", "转诊日期", "转诊原因与依据", "接收机构/科室", "接诊日期", "诊断/处理结论", "接续安排"],
    t9: ["家属/照护者姓名", "与患者关系", "联系电话", "是否主要照护者", "照护能力评估", "可独立照护", "需协助", "完全依赖", "照护负担与困难", "居家安全状况", "已评估并整改", "未评估", "走失风险", "措施", "第1节｜识别早期信号与就医", "第2节｜家居安全与走失预防", "第3节｜沟通与情绪管理", "第4节｜药物与随访",
      "培训日期", "参加人", "评价", "掌握", "基本掌握", "需再培训", "签名", "喘息陪护（志愿者＋社工陪同训练）情况", "时长"],
    t10: ["日期", "作业内容（认知域）", "计划时长", "实际完成", "完成度", "完成", "部分", "未完成", "家属指导人", "问题与反馈"],
    t11: ["日期时间", "事件类型", "跌倒", "血压异常", "胸痛气促", "肢体言语障碍", "血糖异常", "精神行为异常", "其他", "事件描述", "现场处置", "停止训练", "急救", "呼叫120", "通知家属", "通知医生", "是否转诊/就医", "就诊机构", "后续改进", "签名"],
    t12: ["服务类别", "家庭医生签约", "上门认知评估", "照护者指导", "居家照护宣教", "家庭病床", "上门评估", "上门康复干预", "上门服务", "行动不便对象上门评估", "送药/送教具", "医保支付", "认知康复训练（按次）", "次数", "金额", "免费公卫服务",
      "健康宣教参与", "讲座", "小组活动", "宣传周/阿尔茨海默病日活动", "远程会诊/专家支持", "市级专家坐诊", "远程会诊", "带教查房", "内容", "日期", "经办人"],
    t13: ["档案完整性", "编号与归档", "筛查转介闭环", "分级与方案一致", "复评及时性", "转诊闭环", "训练记录规范", "照护者培训", "不良事件处置", "隐私与安全", "数据上报", "费用与医保", "表1、表2、表5、表6、表7齐全，签字无缺漏", "无违规收费、无串换项目",
      "符合", "不符合", "整改措施", "整改时限", "自查日期", "自查人", "站点负责人", "整改完成期限"],
    consent: ["已知悉社区老年认知训练站提供的服务内容，现予确认", "患者本人", "法定监护人", "家属", "1.服务内容", "2.认知康复训练", "3.训练站不承担", "4.本人（或家属）已知悉", "5.本人（家属）有权", "6.本人承诺", "签署人（本人/监护人/家属）", "与患者关系", "日期", "服务人员", "复核", "盖章"],
  };
  it.each(Object.keys(ORIGINAL))("%s 含原表全部项目与勾选项", k => {
    const all = words(k);
    expect(ORIGINAL[k].filter(w => !all.includes(w))).toEqual([]);
  });
  it("表11 事件类型可多选，勾选“其他”须写明；表13 带序号", () => {
    const type = f("t11").fields.find(x => x.key === "type")!;
    expect(type.type).toBe("checkbox");
    expect(validateRecord(f("t11"), { time: "2026-12-01T09:00", type: ["跌倒", "其他"], desc: "x", sign: "y" })).toEqual(["请填写「其他事件类型」"]);
    expect(normalizeLegacy("t11", { type: "跌倒" }).type).toEqual(["跌倒"]);
    expect(f("t13").fields.find(x => x.key === "items")!.numbered).toBe(true);
  });
});
