import { describe, expect, it } from "vitest";
import { AD8_QUESTIONS, STANDARD_FORMS, type FormDef } from "@/data/admin/forms";
import { ad8Result, ad8Total, archiveCompleteness, ARCHIVE_NO, dueFollowups, findDuplicates, isLocked, rectifications, statusAfterSubmit, stripHidden, validateRecord, validateSchema } from "@/data/admin/logic";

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
    expect(ad8Result(ad8Total(answers(2)))).toContain("认知异常");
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
