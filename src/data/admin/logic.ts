import { AD8_QUESTIONS, QC_ITEM_KEYS, RISK_LEVELS, STANDARD_FORMS, type Field, type FormDef } from "./forms";

export type RecordStatus = "草稿" | "已提交" | "待审核" | "已确认" | "已退回" | "已更正";
export type Correction = { field: string; label: string; from: unknown; to: unknown; reason: string; by: string; at: string };
export type AdminRecord = {
  id: string; form_key: string; form_version: number; patient_id: string | null; org: string; filled_by: string; record_date: string;
  status: RecordStatus; data: Record<string, any>; business: Record<string, any>; corrections: Correction[];
  review_note: string | null; reviewed_by: string | null; reviewed_at: string | null; created_at: string; updated_at: string;
};
export type FormContext = { patientAge?: number | null; consentSigned?: string | null };

const blank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/** 字段是否显示：隐藏字段不参与必填校验，也不参与计算。 */
export function isVisible(f: Field, data: Record<string, any>, all: Field[] = [], seen: string[] = []): boolean {
  if (!f.showIf) return true;
  const { field, op, value } = f.showIf;
  const dep = all.find(x => x.key === field);
  if (dep && !seen.includes(dep.key) && !isVisible(dep, data, all, [...seen, f.key])) return false;
  const v = data[field];
  if (op === "eq") return v === value;
  if (op === "includes") return Array.isArray(v) && v.includes(value);
  const [lo, hi] = value as [number, number];
  return !blank(v) && !Number.isNaN(Number(v)) && (Number(v) < lo || Number(v) > hi);
}

/** 保存前去掉隐藏字段的旧值，避免被误用于计算或展示。 */
export function stripHidden(def: FormDef, data: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const f of def.fields) {
    if (f.type === "computed" || f.type === "static" || f.type === "group") continue;
    if (isVisible(f, data, def.fields) && !blank(data[f.key])) out[f.key] = data[f.key];
  }
  return out;
}

/** AD-8：8 题答全才出总分；缺题不出最终得分。 */
export function ad8Total(answers: Record<string, string> | undefined | null): number | null {
  if (!answers) return null;
  if (AD8_QUESTIONS.some(q => answers[q] !== "是" && answers[q] !== "否")) return null;
  return AD8_QUESTIONS.filter(q => answers[q] === "是").length;
}
export function ad8Result(total: number | null): string | null {
  if (total === null) return null;
  return total >= 2 ? "认知异常（转诊至认知训练站）" : "认知正常";
}

export function ageFromBirth(birth: string | undefined | null, today = new Date()): number | null {
  if (!birth) return null;
  const b = new Date(birth);
  if (Number.isNaN(b.getTime()) || b > today) return null;
  let age = today.getFullYear() - b.getFullYear();
  if (today.getMonth() < b.getMonth() || (today.getMonth() === b.getMonth() && today.getDate() < b.getDate())) age--;
  return age;
}

export function computeValue(f: Field, data: Record<string, any>, ctx: FormContext = {}): string {
  switch (f.compute) {
    case "age": { const a = ageFromBirth(data.birth) ?? ctx.patientAge ?? null; return a === null ? "填写出生日期后计算" : `${a}`; }
    case "ad8Total": { const s = ad8Total(data.ad8); return s === null ? "未答全，不出总分" : `${s} 分`; }
    case "ad8Result": return ad8Result(ad8Total(data.ad8)) ?? "未答全，不作判定";
    case "consent": return ctx.consentSigned ? `已签署（${ctx.consentSigned}）` : "未签署";
    case "reassess": return RISK_LEVELS.find(l => l.value === data.level)?.reassess ?? "选择分级后显示";
    default: return "—";
  }
}

/** 提交前校验：只校验当前显示的字段。 */
export function validateRecord(def: FormDef, data: Record<string, any>): string[] {
  const errors: string[] = [];
  for (const f of def.fields) {
    if (!isVisible(f, data, def.fields)) continue;
    const v = data[f.key];
    if (f.type === "scale") {
      if (f.required && (f.items ?? []).some(q => blank(v?.[q]))) errors.push(`${f.label}：请完成全部 ${(f.items ?? []).length} 项`);
      continue;
    }
    if (f.required && blank(v)) errors.push(`请填写「${f.label}」`);
    if (f.type === "number" && !blank(v)) {
      const n = Number(v);
      if (Number.isNaN(n)) errors.push(`「${f.label}」须为数字`);
      else if (f.min !== undefined && n < f.min) errors.push(`「${f.label}」不能小于 ${f.min}`);
      else if (f.max !== undefined && n > f.max) errors.push(`「${f.label}」不能大于 ${f.max}`);
    }
  }
  return errors;
}

/** 发布前校验：重复字段、缺失引用、循环依赖、缺少选项。 */
export function validateSchema(def: Pick<FormDef, "name" | "fields">): string[] {
  const errors: string[] = [];
  if (!def.name?.trim()) errors.push("表单名称不能为空");
  if (!def.fields.length) errors.push("表单至少需要一个字段");
  const keys = def.fields.map(f => f.key);
  for (const k of new Set(keys.filter((k, i) => keys.indexOf(k) !== i))) errors.push(`字段标识「${k}」重复`);
  for (const f of def.fields) {
    if (!f.key.trim()) errors.push(`字段「${f.label}」缺少唯一标识`);
    if (!f.label.trim()) errors.push(`字段「${f.key}」缺少名称`);
    if (["radio", "checkbox", "select"].includes(f.type) && !(f.options ?? []).length) errors.push(`字段「${f.label}」缺少选项`);
    if (f.type === "scale" && !(f.items ?? []).length) errors.push(`量表字段「${f.label}」缺少题目`);
    if (f.type === "table" && !(f.columns ?? []).length) errors.push(`明细表「${f.label}」缺少列`);
    if (f.showIf) {
      if (!keys.includes(f.showIf.field)) errors.push(`字段「${f.label}」的显示条件引用了不存在的字段「${f.showIf.field}」`);
      let cur: Field | undefined = f; const path: string[] = [];
      while (cur?.showIf) {
        if (path.includes(cur.key)) { errors.push(`字段「${f.label}」的显示条件存在循环依赖`); break; }
        path.push(cur.key);
        cur = def.fields.find(x => x.key === cur!.showIf!.field);
      }
    }
  }
  return [...new Set(errors)];
}

/** 早期记录的写法统一为客户原表用语（只在读取时转换，不改动已锁定的原始记录）。 */
const LEGACY_VALUES: Record<string, Record<string, Record<string, string>>> = {
  t7: { way: { 门诊: "门诊随访", 上门: "上门随访", "电话/微信": "电话/微信随访" } },
  consent: { signer_role: { 本人: "患者本人" } },
};
const MULTI_FIELDS: Record<string, string[]> = { t1: ["insurance"], t11: ["type"] };
export function normalizeLegacy(formKey: string, data: Record<string, any>): Record<string, any> {
  let out = data;
  for (const [field, map] of Object.entries(LEGACY_VALUES[formKey] ?? {})) {
    const v = out?.[field];
    if (typeof v === "string" && map[v]) out = { ...out, [field]: map[v] };
  }
  // 原为单选、现按原表改为可多选的字段：旧的单个取值读成一项。
  for (const field of MULTI_FIELDS[formKey] ?? []) if (typeof out?.[field] === "string" && out[field]) out = { ...out, [field]: [out[field]] };
  const old = out?.items?.["认知功能｜SCD"];
  if (formKey === "t3" && old !== undefined) {
    const { ["认知功能｜SCD"]: _, ...rest } = out.items;
    out = { ...out, items: { ...rest, "认知功能｜SCD-Q9": out.items["认知功能｜SCD-Q9"] ?? old } };
  }
  return out;
}

/** 提交后的状态：需审核的表单进入待审核，其余直接归档为已提交。 */
export function statusAfterSubmit(def: Pick<FormDef, "audit">): RecordStatus { return def.audit ? "待审核" : "已提交"; }
export const isLocked = (s: RecordStatus) => s !== "草稿" && s !== "已退回";
/** 已生效记录：提交归档、审核通过或经更正的记录。 */
export const isEffective = (r: Pick<AdminRecord, "status">) => r.status === "已提交" || r.status === "已确认" || r.status === "已更正";

const SYNC_FORMS = ["t1", "t2", "t3", "t5", "t6", "t7", "t8", "t10"];
export type AdminSyncNotice = { label: string; message: string; tone: "success" | "warning" | "muted" };
/** 后台记录的同步提示；实际回写由数据库触发器完成，草稿与待审核方案不下发。 */
export function adminSyncNotice(formKey: string, status: RecordStatus, business: Record<string, any> = {}): AdminSyncNotice {
  if (business.sync_state) return { label: business.sync_state, message: business.sync_message ?? "", tone: business.sync_state === "已同步" ? "success" : business.sync_state === "仅后台" ? "muted" : "warning" };
  if (business.source === "各端同步") return { label: "各端同步", message: isEffective({ status }) ? "来自业务端；在后台更正会回写原记录" : "来自业务端；补全并提交后回写原记录", tone: "muted" };
  if (business.source_id || business.sources) return { label: "已关联", message: "已与各端原记录关联；在后台更正会回写原记录", tone: "success" };
  if (!SYNC_FORMS.includes(formKey)) return { label: "仅后台", message: "该表单没有对应的各端业务记录，内容完整保留在后台", tone: "muted" };
  if (status === "草稿" || status === "已退回") return { label: "尚未同步", message: "草稿不会下发到各端，提交生效后自动同步", tone: "muted" };
  if (formKey === "t5" && status === "待审核") return { label: "待审核后同步", message: "方案审核通过前不会进入社区或家庭执行", tone: "warning" };
  return { label: "待同步", message: "保存生效后自动同步可对应的字段", tone: "warning" };
}

export function fmtValue(f: Field, v: unknown): string {
  if (blank(v)) return "未填写";
  if (Array.isArray(v)) return v.join("、");
  if (f.type === "datetime") return String(v).replace("T", " ");
  return `${v}${f.unit ? ` ${f.unit}` : ""}`;
}

/** 固定行名称按“｜”拆成原表的两列，如「认知功能｜MMSE」→ 项目、工具/量表。 */
export const rowParts = (row: string) => String(row).split("｜");

/** 业务列表单元格：按原表列展示；表12 的“内容”合并勾选项、次数金额与补充说明。 */
export function listCell(def: FormDef, key: string, data: Record<string, any>, ctx: FormContext = {}): string {
  const f = def.fields.find(x => x.key === key);
  if (!f) return "";
  if (def.key === "t12" && key === "content") {
    const items = def.fields.filter(x => x.key.endsWith("_items") && isVisible(x, data, def.fields)).flatMap(x => (Array.isArray(data[x.key]) ? data[x.key] : []));
    const pay = data.category === "医保支付" ? [!blank(data.pay_times) && `次数 ${data.pay_times}`, !blank(data.pay_amount) && `金额 ${data.pay_amount} 元`].filter(Boolean) : [];
    return [...items, ...pay, data.content].filter(v => !blank(v)).join("、");
  }
  if (!isVisible(f, data, def.fields)) return "";
  if (f.type === "computed") return blank(data.level) && f.compute === "reassess" ? "" : computeValue(f, data, ctx);
  return blank(data[key]) ? "" : fmtValue(f, data[key]);
}

/** 列表摘要：取表单前几个有值的简单字段。 */
export function recordSummary(def: FormDef, r: Pick<AdminRecord, "data">): string {
  if (def.key === "t2") { const s = ad8Total(r.data.ad8); return s === null ? (r.data.agree === "未同意" ? "未同意筛查" : "AD-8 未答全") : `AD-8 ${s} 分 · ${ad8Result(s)}`; }
  if (def.key === "t13") { const n = QC_ITEM_KEYS.filter(k => r.data.items?.[k]?.result === "不符合").length; return `${r.data.quarter ?? ""} · 不符合 ${n} 项`; }
  const parts: string[] = [];
  // 固定行表格（表3、表4）：列出已填写的项目及其首列内容；未填写的项目不出现，不推断为正常。
  const tbl = def.fields.find(f => f.type === "table" && f.rows && !f.rowHints);
  if (tbl && def.key !== "t9") {
    const col = tbl.columns?.[0]?.key ?? "";
    const filled = tbl.rows!.filter(row => !blank(r.data[tbl.key]?.[row]?.[col])).map(row => `${rowParts(row).pop()!.replace(/（.*?）/g, "")} ${r.data[tbl.key][row][col]}`);
    return filled.length ? filled.join(" · ") : "未填写";
  }
  for (const f of def.fields) {
    if (parts.length >= 3) break;
    if (["text", "radio", "select", "checkbox", "number"].includes(f.type) && !blank(r.data[f.key]) && isVisible(f, r.data, def.fields)) parts.push(fmtValue(f, r.data[f.key]));
  }
  return parts.join(" · ") || "未填写";
}

/** 原表档案目录标为必填的表1、表2、表5、表6、表7 与必签的知情同意书，为要求齐全的档案项目。 */
export const REQUIRED_ARCHIVE_FORMS = ["t1", "consent", "t2", "t5", "t6", "t7"] as const;
export function archiveCompleteness(records: Pick<AdminRecord, "form_key" | "status">[]) {
  const missing = REQUIRED_ARCHIVE_FORMS.filter(k => !records.some(r => r.form_key === k && isEffective(r)));
  return { missing, done: REQUIRED_ARCHIVE_FORMS.length - missing.length, total: REQUIRED_ARCHIVE_FORMS.length };
}

/** 待随访：每位老人最近一条生效随访记录的下次随访日期已到期（含 7 天内）。 */
export function dueFollowups<T extends Pick<AdminRecord, "form_key" | "status" | "patient_id" | "record_date" | "data">>(records: T[], today: string, withinDays = 7): T[] {
  const latest = new Map<string, T>();
  for (const r of records) {
    if (r.form_key !== "t7" || !isEffective(r) || !r.patient_id) continue;
    const cur = latest.get(r.patient_id);
    if (!cur || r.record_date > cur.record_date) latest.set(r.patient_id, r);
  }
  const limit = new Date(today); limit.setDate(limit.getDate() + withinDays);
  const lim = limit.toISOString().slice(0, 10);
  return [...latest.values()].filter(r => r.data.next_date && r.data.next_date <= lim);
}

export type Rectification = { recordId: string; quarter: string; item: string; measure: string; deadline: string; state: "待整改" | "已整改待复核" | "已复核"; note?: string };
/** 整改记录：季度核查中判定为不符合的项目，业务状态单独保存在 business.rectify。 */
export function rectifications(records: Pick<AdminRecord, "id" | "form_key" | "status" | "data" | "business">[]): Rectification[] {
  return records.filter(r => r.form_key === "t13" && isEffective(r)).flatMap(r => QC_ITEM_KEYS
    .filter(k => r.data.items?.[k]?.result === "不符合")
    .map(k => ({ recordId: r.id, quarter: r.data.quarter ?? "", item: k, measure: r.data.items[k].measure ?? "", deadline: r.data.items[k].deadline ?? r.data.deadline ?? "",
      state: r.business?.rectify?.[k]?.state ?? "待整改", note: r.business?.rectify?.[k]?.note })));
}

/** 档案编号：6 位行政区划代码＋3 位机构代码＋4 位流水号；转诊接续保留原编号并加“-转”。 */
export const ARCHIVE_NO = /^\d{6}-\d{3}-\d{4}(-转)?$/;
export const transferArchiveNo = (no: string) => (no.endsWith("-转") ? no : `${no}-转`);

/** 建档查重：身份证号相同，或姓名与电话同时相同。 */
export function findDuplicates<T extends { name: string; id_no?: string | null; phone?: string | null }>(list: T[], c: { name: string; id_no?: string; phone?: string }): T[] {
  const name = c.name.trim();
  return list.filter(p => (c.id_no && p.id_no && p.id_no === c.id_no.trim()) || (name && p.name === name && !!c.phone && p.phone === c.phone.trim()));
}

export function maskId(v: string | null | undefined) { return v ? (v.length > 8 ? `${v.slice(0, 4)}**********${v.slice(-4)}` : "****") : "未填写"; }
export function maskPhone(v: string | null | undefined) { return v ? (v.length >= 7 ? `${v.slice(0, 3)}****${v.slice(-4)}` : "****") : "未填写"; }

/** 合并标准表单与数据库中的扩展表单/新版本。 */
export function mergeForms(rows: { id: string; form_key: string; version: number; status: string; definition: any; updated_by: string; updated_at: string }[]): FormDef[] {
  const db = rows.map(r => ({ ...(r.definition as FormDef), id: r.id, key: r.form_key, version: r.version, status: r.status as FormDef["status"], updatedBy: r.updated_by, updatedAt: r.updated_at }));
  return [...STANDARD_FORMS, ...db];
}
/** 新建记录使用的版本：最新已发布版本。 */
export function currentForm(all: FormDef[], key: string): FormDef | undefined {
  return all.filter(f => f.key === key && f.status === "已发布").sort((a, b) => b.version - a.version)[0];
}
/** 历史记录按填写时的版本展示。 */
export function formForRecord(all: FormDef[], key: string, version: number): FormDef | undefined {
  return all.find(f => f.key === key && f.version === version) ?? all.filter(f => f.key === key).sort((a, b) => b.version - a.version)[0];
}
