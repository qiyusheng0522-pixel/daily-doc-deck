import { ARCHIVE_GUIDE, type Field, type FormDef } from "@/data/admin/forms";
import { computeValue, fmtValue, isVisible, type AdminRecord, type FormContext } from "@/data/admin/logic";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

function fieldHtml(f: Field, data: Record<string, any>, ctx: FormContext): string {
  const v = data[f.key];
  if (f.type === "group") return `<tr><th colspan="2" class="g">${esc(f.label)}</th></tr>`;
  if (f.type === "static") return `<tr><td colspan="2">${(f.text ?? []).map(p => `<p>${esc(p)}</p>`).join("")}</td></tr>`;
  if (f.type === "scale") return `<tr><td colspan="2"><b>${esc(f.label)}</b><table>${(f.items ?? []).map((q, i) => `<tr><td>${i + 1}. ${esc(q)}</td><td class="c">${esc(v?.[q] ?? "未作答")}</td></tr>`).join("")}</table></td></tr>`;
  if (f.type === "table") {
    const cols = f.columns ?? []; const rows: any[] = f.rows ?? (Array.isArray(v) ? v : []);
    return `<tr><td colspan="2"><b>${esc(f.label)}</b><table><tr>${f.rows ? "<th>项目</th>" : ""}${cols.map(c => `<th>${esc(c.label)}</th>`).join("")}</tr>${rows.map((r, i) => `<tr>${f.rows ? `<td>${esc(String(r).replace("｜", " · "))}${f.rowHints?.[r] ? `<br><small>${esc(f.rowHints[r])}</small>` : ""}</td>` : ""}${cols.map(c => `<td>${esc((f.rows ? v?.[r]?.[c.key] : rows[i]?.[c.key]) ?? "")}</td>`).join("")}</tr>`).join("")}</table></td></tr>`;
  }
  return `<tr><th>${esc(f.label)}</th><td>${esc(f.type === "computed" ? computeValue(f, data, ctx) : fmtValue(f, v))}</td></tr>`;
}

/** 按原表结构生成打印页，内容与记录一致。 */
export function printRecord(def: FormDef, r: AdminRecord, elder: { name: string; archive_no: string | null } | null, ctx: FormContext = {}) {
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) return false;
  const rows = def.fields.filter(f => isVisible(f, r.data, def.fields)).map(f => fieldHtml(f, r.data, ctx)).join("");
  const corr = r.corrections.length ? `<h3>更正记录</h3><table><tr><th>字段</th><th>原值</th><th>新值</th><th>原因</th><th>人员</th><th>时间</th></tr>${r.corrections.map(c => `<tr><td>${esc(c.label)}</td><td>${esc(JSON.stringify(c.from ?? "未填写"))}</td><td>${esc(JSON.stringify(c.to ?? "未填写"))}</td><td>${esc(c.reason)}</td><td>${esc(c.by)}</td><td>${esc(c.at.slice(0, 16).replace("T", " "))}</td></tr>`).join("")}</table>` : "";
  w.document.write(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(def.code)} ${esc(def.name)}</title><style>
body{font-family:"SimSun","Songti SC",serif;margin:32px;color:#000;font-size:14px}h1{font-size:20px;text-align:center;margin:0 0 4px}h3{font-size:15px;margin:18px 0 6px}
.meta{display:flex;flex-wrap:wrap;gap:6px 24px;margin:12px 0;font-size:13px}table{width:100%;border-collapse:collapse;margin-top:6px}th,td{border:1px solid #000;padding:6px 8px;text-align:left;vertical-align:top}
th{width:28%;font-weight:600;background:#f3f3f3}th.g{text-align:center}td.c{width:80px;text-align:center}table table th{width:auto}p{margin:4px 0;line-height:1.7}small{color:#444}.a{text-align:center;font-size:13px;margin:0 0 6px}@media print{body{margin:12mm}}
</style></head><body><p class="a">${def.standard ? esc(ARCHIVE_GUIDE.title) : ""}</p><h1>${esc(def.code)} ${esc(def.name)}</h1><div class="meta">${elder ? `<span>姓名：${esc(elder.name)}</span><span>档案编号：${esc(elder.archive_no ?? "")}</span>` : ""}<span>机构：${esc(r.org)}</span><span>记录日期：${esc(r.record_date)}</span><span>填写人：${esc(r.filled_by)}</span><span>表单版本：V${r.form_version}.0</span><span>状态：${esc(r.status)}</span></div><table>${rows}</table>${corr}</body></html>`);
  w.document.close(); w.focus(); w.print();
  return true;
}

export function downloadCsv(name: string, header: string[], rows: (string | number | null)[][]) {
  const csv = [header, ...rows].map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
