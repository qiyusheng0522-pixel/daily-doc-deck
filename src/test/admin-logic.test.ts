import { describe, expect, it } from "vitest";
import { AD8_QUESTIONS, STANDARD_FORMS, type FormDef } from "@/data/admin/forms";
import { normalizeLegacy, ad8Result, ad8Total, archiveCompleteness, ARCHIVE_NO, dueFollowups, findDuplicates, isLocked, rectifications, statusAfterSubmit, stripHidden, validateRecord, validateSchema } from "@/data/admin/logic";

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
