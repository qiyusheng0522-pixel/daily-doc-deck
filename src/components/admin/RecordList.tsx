import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { currentForm, formForRecord, isEffective, listCell, recordSummary, type AdminRecord } from "@/data/admin/logic";
import { useActor, useAdminRecords, useElders, useForms, writeLog } from "@/data/admin/api";
import RecordDialog, { StatusBadge } from "./RecordDialog";
import { downloadCsv } from "./print";

const STATUSES = ["草稿", "已提交", "待审核", "已确认", "已退回", "已更正"];

/** 通用业务列表：筛选、新增、查看、编辑草稿、提交、审核、打印、授权导出。筛选条件保存在地址栏。 */
export default function RecordList({ formKey, elderId, addLabel = "新增记录" }: { formKey: string; elderId?: string; addLabel?: string }) {
  const [sp, setSp] = useSearchParams();
  const actor = useActor();
  const forms = useForms();
  const elders = useElders();
  const records = useAdminRecords({ formKey, patientId: elderId });
  const consents = useAdminRecords({ formKey: "consent", patientId: elderId });
  const [dlg, setDlg] = useState<{ record: AdminRecord | null } | null>(null);
  const embedded = !!elderId;
  const q = embedded ? "" : sp.get("q") ?? "", status = sp.get("status") ?? "全部", from = embedded ? "" : sp.get("from") ?? "", to = embedded ? "" : sp.get("to") ?? "";
  const setParam = (k: string, v: string) => setSp(p => { const n = new URLSearchParams(p); if (!v || v === "全部") n.delete(k); else n.set(k, v); return n; }, { replace: true });

  const all = forms.data ?? [];
  const cur = currentForm(all, formKey);
  const display = cur ?? formForRecord(all, formKey, 1);
  const elderMap = useMemo(() => new Map((elders.data ?? []).map(e => [e.id, e])), [elders.data]);
  const consentByPatient = useMemo(() => { const m: Record<string, string> = {}; for (const c of consents.data ?? []) if (c.patient_id && isEffective(c) && c.data.withdrawn !== "是" && (!m[c.patient_id] || c.data.sign_date > m[c.patient_id])) m[c.patient_id] = c.data.sign_date ?? c.record_date; return m; }, [consents.data]);
  const rows = useMemo(() => (records.data ?? []).filter(r => {
    const e = r.patient_id ? elderMap.get(r.patient_id) : undefined;
    return (status === "全部" || r.status === status) && (!from || r.record_date >= from) && (!to || r.record_date <= to)
      && (!q || [e?.name, e?.archive_no, r.org, r.filled_by].some(v => v?.includes(q)));
  }), [records.data, elderMap, q, status, from, to]);

  // 原表逐行登记的表单：列表按原表列序展示，替代笼统的“内容摘要”。
  const listCols = (display?.listFields ?? []).map(k => display!.fields.find(f => f.key === k)).filter(Boolean) as NonNullable<typeof display>["fields"];
  const who = display?.perElder && !embedded ? ["姓名", "档案编号"] : [];
  const heads = listCols.length ? ["序号", ...who, ...listCols.map(c => c.label), "状态", "操作"] : [...who, "记录日期", "内容摘要", "机构", "填写人", "版本", "状态", "操作"];
  if (!display) return <p className="p-6 text-sm text-muted-foreground">{forms.isLoading ? "正在加载表单…" : "未找到该表单"}</p>;
  const dlgDef = dlg?.record ? formForRecord(all, formKey, dlg.record.form_version) ?? display : cur;
  const exportCsv = () => {
    downloadCsv(`${display.code}${display.name}-${new Date().toISOString().slice(0, 10)}.csv`, ["姓名", "档案编号", "机构", "记录日期", ...(listCols.length ? listCols.map(c => c.label) : ["摘要"]), "状态", "填写人", "表单版本"],
      rows.map(r => { const e = r.patient_id ? elderMap.get(r.patient_id) : undefined; const d = formForRecord(all, formKey, r.form_version) ?? display; return [e?.name ?? "", e?.archive_no ?? "", r.org, r.record_date, ...(listCols.length ? listCols.map(c => listCell(d, c.key, r.data)) : [recordSummary(d, r)]), r.status, r.filled_by, `V${r.form_version}.0`]; }));
    writeLog(actor, "导出记录", `${display.code} ${display.name}`, `${rows.length} 条`);
    toast({ title: `已导出 ${rows.length} 条记录`, description: "导出操作已记入日志" });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {!embedded && <>
          <div className="w-56"><label htmlFor="rl-q" className="mb-1 block text-xs text-muted-foreground">姓名 / 档案编号 / 机构</label><Input id="rl-q" value={q} onChange={e => setParam("q", e.target.value)} placeholder="输入关键词" /></div>
          <div><label htmlFor="rl-from" className="mb-1 block text-xs text-muted-foreground">记录日期起</label><Input id="rl-from" type="date" value={from} onChange={e => setParam("from", e.target.value)} /></div>
          <div><label htmlFor="rl-to" className="mb-1 block text-xs text-muted-foreground">记录日期止</label><Input id="rl-to" type="date" value={to} onChange={e => setParam("to", e.target.value)} /></div>
        </>}
        <div className="w-32"><label className="mb-1 block text-xs text-muted-foreground">状态</label>
          <Select value={status} onValueChange={v => setParam("status", v)}><SelectTrigger aria-label="状态"><SelectValue /></SelectTrigger><SelectContent>{["全部", ...STATUSES].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={!rows.length}><Download className="mr-1.5 h-4 w-4" />导出</Button>
          <Button disabled={!cur} title={cur ? undefined : "该表单已停用，不能新建"} onClick={() => setDlg({ record: null })}><Plus className="mr-1.5 h-4 w-4" />{addLabel}</Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{heads.map(h => <th key={h} className="whitespace-nowrap px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, idx) => { const e = r.patient_id ? elderMap.get(r.patient_id) : undefined; const d = formForRecord(all, formKey, r.form_version) ?? display; return (
              <tr key={r.id} className="border-t align-top hover:bg-muted/30">
                {!!listCols.length && <td className="px-4 py-2.5 tabular-nums text-muted-foreground">{idx + 1}</td>}
                {display.perElder && !embedded && <><td className="whitespace-nowrap px-4 py-2.5 font-medium">{e?.name ?? "—"}</td><td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground">{e?.archive_no ?? "—"}</td></>}
                {listCols.length ? listCols.map(c => { const v = listCell(d, c.key, r.data); const long = ["textarea", "checkbox"].includes(c.type);
                  return <td key={c.key} title={long ? v : undefined} className={`px-4 py-2.5 ${long ? "min-w-40 max-w-64" : "whitespace-nowrap"} ${v ? "" : "text-muted-foreground"}`}><span className={long ? "line-clamp-2" : ""}>{v || "—"}{c.key === "type" && d.key === "t8" && r.business?.state ? <span className="ml-1.5 text-xs text-muted-foreground">{r.business.state}</span> : null}</span></td>; }) : <>
                <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{r.record_date}</td>
                <td className="max-w-md truncate px-4 py-2.5" title={recordSummary(d, r)}>{recordSummary(d, r)}{d.key === "t8" && r.business?.state ? ` · ${r.business.state}` : ""}</td>
                <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{r.org}</td>
                <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{r.filled_by || "—"}</td>
                <td className="px-4 py-2.5 text-muted-foreground">V{r.form_version}.0</td></>}
                <td className="px-4 py-2.5"><StatusBadge s={r.status} /></td>
                <td className="px-4 py-2.5"><Button size="sm" variant="link" className="h-auto p-0" onClick={() => setDlg({ record: r })}>{r.status === "草稿" || r.status === "已退回" ? "编辑" : r.status === "待审核" ? "审核" : "查看"}</Button></td>
              </tr>); })}
            {!rows.length && <tr><td colSpan={heads.length} className="px-4 py-10 text-center text-muted-foreground">{records.isLoading ? "正在加载…" : records.isError ? "记录读取失败，请刷新重试" : embedded ? "未填写" : "没有符合条件的记录"}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">共 {rows.length} 条</p>
      {dlg && dlgDef && <RecordDialog open onClose={() => setDlg(null)} def={dlgDef} record={dlg.record ? (records.data ?? []).find(x => x.id === dlg.record!.id) ?? dlg.record : null} elders={elders.data ?? []} fixedElderId={elderId} consentByPatient={consentByPatient} />}
    </div>
  );
}
