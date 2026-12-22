import { useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { STANDARD_FORMS } from "@/data/admin/forms";
import { archiveCompleteness, rectifications, REQUIRED_ARCHIVE_FORMS, type Rectification } from "@/data/admin/logic";
import { useActor, useAdminRecords, useElders, useSaveRecord } from "@/data/admin/api";
import FormUpdateHint from "@/components/admin/FormUpdateHint";
import RecordList from "@/components/admin/RecordList";
import { PageTitle } from "./AdminLayout";
import NotFound from "../NotFound";

function Completeness() {
  const [sp, setSp] = useSearchParams();
  const elders = useElders();
  const records = useAdminRecords();
  const onlyMissing = sp.get("missing") === "1";
  const rows = useMemo(() => (elders.data ?? []).map(e => ({ e, c: archiveCompleteness((records.data ?? []).filter(r => r.patient_id === e.id)) })).filter(x => !onlyMissing || x.c.missing.length), [elders.data, records.data, onlyMissing]);
  const forms = REQUIRED_ARCHIVE_FORMS.map(k => STANDARD_FORMS.find(f => f.key === k)!);
  return (<>
    <PageTitle title="档案完整性" desc="按原表核查要点自动检查表1、表2、表5、表6、表7及知情同意书是否有已生效记录；草稿不计入">
      <label className="flex items-center gap-2 text-sm"><Switch checked={onlyMissing} onCheckedChange={c => setSp(c ? { missing: "1" } : {}, { replace: true })} />仅看有缺失</label></PageTitle>
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-2.5 font-medium">档案编号</th><th className="px-4 py-2.5 font-medium">姓名</th>{forms.map(f => <th key={f.key} className="px-3 py-2.5 text-center font-medium">{f.code}</th>)}<th className="px-4 py-2.5 font-medium">完整度</th><th className="px-4 py-2.5 font-medium">操作</th></tr></thead>
        <tbody>
          {rows.map(({ e, c }) => (
            <tr key={e.id} className="border-t">
              <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{e.archive_no}</td><td className="whitespace-nowrap px-4 py-2.5 font-medium">{e.name}</td>
              {forms.map(f => { const miss = c.missing.includes(f.key as any); return <td key={f.key} className="px-3 py-2.5 text-center">{miss ? <X className="mx-auto h-4 w-4 text-destructive" aria-label={`${f.code}缺失`} /> : <Check className="mx-auto h-4 w-4 text-success" aria-label={`${f.code}已有`} />}</td>; })}
              <td className="px-4 py-2.5 tabular-nums">{c.done}/{c.total}</td>
              <td className="px-4 py-2.5"><Link className="text-primary hover:underline" to={`/admin/elders/${e.id}${c.missing[0] ? `?form=${c.missing[0]}` : ""}`}>{c.missing.length ? "去补全" : "查看档案"}</Link></td>
            </tr>))}
          {!rows.length && <tr><td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">{elders.isLoading || records.isLoading ? "正在加载…" : "所有档案的必设项目均已齐全"}</td></tr>}
        </tbody>
      </table>
    </div>
    <p className="mt-2 text-xs text-muted-foreground">共 {rows.length} 位 · 纸电一致、签字无缺漏等项目需在季度质量核查中人工确认</p>
  </>);
}

const TONE: Record<string, string> = { 待整改: "bg-destructive/10 text-destructive", 已整改待复核: "bg-warning/15 text-warning", 已复核: "bg-success/15 text-success" };

function Rectify() {
  const actor = useActor();
  const records = useAdminRecords({ formKey: "t13" });
  const save = useSaveRecord();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const rows = useMemo(() => rectifications(records.data ?? []), [records.data]);
  const act = async (r: Rectification, state: Rectification["state"]) => {
    const rec = (records.data ?? []).find(x => x.id === r.recordId); if (!rec) return;
    const k = `${r.recordId}-${r.item}`;
    if (state === "已整改待复核" && !notes[k]?.trim()) return toast({ title: "请先填写整改情况" });
    const prev = rec.business?.rectify?.[r.item] ?? {};
    const entry = state === "已整改待复核" ? { ...prev, state, note: notes[k].trim(), done_by: actor, done_at: new Date().toISOString() } : { ...prev, state, reviewed_by: actor, reviewed_at: new Date().toISOString() };
    try { await save.mutateAsync({ id: rec.id, patch: { business: { ...rec.business, rectify: { ...(rec.business?.rectify ?? {}), [r.item]: entry } } }, log: [actor, state === "已复核" ? "整改复核通过" : state === "待整改" ? "整改复核退回" : "登记整改完成", `${r.quarter} ${r.item}`] }); toast({ title: state === "已复核" ? "已复核通过" : state === "待整改" ? "已退回重新整改" : "已登记，等待复核" }); }
    catch (e: any) { toast({ title: "操作失败", description: e.message }); }
  };
  return (<>
    <PageTitle title="整改记录" desc="来自季度质量核查中判定为不符合的项目；整改完成后由质控人员复核" />
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{["核查季度", "核查项目", "整改措施", "整改时限", "整改情况", "状态", "操作"].map(h => <th key={h} className="whitespace-nowrap px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => { const k = `${r.recordId}-${r.item}`; return (
            <tr key={k} className="border-t align-top">
              <td className="whitespace-nowrap px-4 py-3">{r.quarter}</td><td className="whitespace-nowrap px-4 py-3 font-medium">{r.item}</td>
              <td className="px-4 py-3">{r.measure || <span className="text-muted-foreground">未填写</span>}</td><td className="whitespace-nowrap px-4 py-3 tabular-nums">{r.deadline || <span className="text-muted-foreground">未填写</span>}</td>
              <td className="min-w-56 px-4 py-3">{r.state === "待整改" ? <Input aria-label={`${r.item}整改情况`} value={notes[k] ?? ""} onChange={e => setNotes({ ...notes, [k]: e.target.value })} placeholder="填写整改完成情况" /> : r.note}</td>
              <td className="px-4 py-3"><Badge variant="outline" className={`border-transparent ${TONE[r.state]}`}>{r.state}</Badge></td>
              <td className="whitespace-nowrap px-4 py-3">
                {r.state === "待整改" && <Button size="sm" disabled={save.isPending} onClick={() => act(r, "已整改待复核")}>登记整改完成</Button>}
                {r.state === "已整改待复核" && <div className="flex gap-2"><Button size="sm" disabled={save.isPending} onClick={() => act(r, "已复核")}>复核通过</Button><Button size="sm" variant="outline" disabled={save.isPending} onClick={() => act(r, "待整改")}>退回</Button></div>}
                {r.state === "已复核" && <span className="text-muted-foreground">已闭环</span>}
              </td>
            </tr>); })}
          {!rows.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">{records.isLoading ? "正在加载…" : "季度核查中没有不符合项目"}</td></tr>}
        </tbody>
      </table>
    </div>
  </>);
}

export default function AdminQuality() {
  const { section } = useParams();
  if (section === "completeness") return <Completeness />;
  if (section === "rectify") return <Rectify />;
  if (section === "quarterly") return (<><PageTitle title="季度质量核查" annotation={<FormUpdateHint def={STANDARD_FORMS.find(f => f.key === "t13")!} />} /><RecordList formKey="t13" addLabel="新增季度核查" /></>);
  return <NotFound />;
}
