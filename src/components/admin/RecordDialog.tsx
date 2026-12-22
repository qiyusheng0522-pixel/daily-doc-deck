import { useEffect, useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import type { FormDef } from "@/data/admin/forms";
import { adminSyncNotice, fmtValue, isEffective, isLocked, isVisible, statusAfterSubmit, stripHidden, validateRecord, type AdminRecord, type FormContext } from "@/data/admin/logic";
import { todayStr, useActor, useDeleteRecord, useSaveRecord, writeLog, type Elder } from "@/data/admin/api";
import FormUpdateHint from "./FormUpdateHint";
import RecordForm from "./RecordForm";
import { printRecord } from "./print";

export const STATUS_TONE: Record<string, string> = {
  草稿: "bg-muted text-muted-foreground", 已提交: "bg-primary/10 text-primary", 待审核: "bg-warning/15 text-warning", 已确认: "bg-success/15 text-success",
  已退回: "bg-destructive/10 text-destructive", 已更正: "bg-accent/15 text-accent",
};
export const StatusBadge = ({ s }: { s: string }) => <Badge variant="outline" className={`whitespace-nowrap border-transparent ${STATUS_TONE[s] ?? ""}`}>{s}</Badge>;
const REFERRAL_STATES = ["待接收", "已接收", "已反馈", "已接续"];

type Props = { open: boolean; onClose: () => void; def: FormDef; record?: AdminRecord | null; elders: Elder[]; fixedElderId?: string; consentByPatient?: Record<string, string> };

export default function RecordDialog({ open, onClose, def, record, elders, fixedElderId, consentByPatient = {} }: Props) {
  const actor = useActor();
  const save = useSaveRecord();
  const del = useDeleteRecord();
  const [data, setData] = useState<Record<string, any>>({});
  const [patientId, setPatientId] = useState("");
  const [recordDate, setRecordDate] = useState(todayStr());
  const [org, setOrg] = useState("小市社区认知训练站");
  const [mode, setMode] = useState<"" | "return" | "correct">("");
  const [note, setNote] = useState("");
  const [corrField, setCorrField] = useState("");
  const [corrData, setCorrData] = useState<Record<string, any>>({});

  useEffect(() => {
    if (!open) return;
    setMode(""); setNote(""); setCorrField("");
    setData(record?.data ?? {}); setPatientId(record?.patient_id ?? fixedElderId ?? ""); setRecordDate(record?.record_date ?? todayStr()); setOrg(record?.org ?? "小市社区认知训练站");
  }, [open, record, fixedElderId]);

  const elder = elders.find(e => e.id === patientId) ?? null;
  const locked = !!record && isLocked(record.status);
  const ctx: FormContext = { patientAge: elder?.age, consentSigned: patientId ? consentByPatient[patientId] : null };
  const shown = def.key === "t1" && elder ? { ...data, archive_no: elder.archive_no } : data;
  const target = `${def.code} ${def.name}${elder ? ` · ${elder.name}` : ""}`;
  const busy = save.isPending || del.isPending;
  const syncNotice = record ? adminSyncNotice(def.key, record.status, record.business) : null;
  const corrFields = useMemo(() => def.fields.filter(f => !["computed", "static", "group"].includes(f.type) && !f.readonly), [def]);

  const persist = async (submit: boolean) => {
    if (def.perElder && !patientId) return toast({ title: "请选择老人" });
    const clean = stripHidden(def, shown);
    if (submit) {
      const errs = validateRecord(def, clean);
      if (errs.length) return toast({ title: "暂不能提交", description: errs.slice(0, 4).join("；") });
    }
    const status = submit ? statusAfterSubmit(def) : record?.status === "已退回" ? "已退回" : "草稿";
    try {
      await save.mutateAsync({ id: record?.id, patch: { ...(record ? {} : { form_key: def.key, form_version: def.version, filled_by: actor }), patient_id: def.perElder ? patientId : null, org, record_date: recordDate, data: clean, status },
        log: [actor, submit ? "提交记录" : record ? "保存草稿" : "新增记录", target] });
      toast({ title: submit ? (status === "待审核" ? "已提交，等待审核" : "已提交并归档") : "草稿已保存" });
      onClose();
    } catch (e: any) { toast({ title: "保存失败", description: e.message }); }
  };
  const review = async (ok: boolean) => {
    if (!record) return;
    if (!ok && !note.trim()) return toast({ title: "请填写退回原因" });
    try {
      await save.mutateAsync({ id: record.id, patch: { status: ok ? "已确认" : "已退回", review_note: ok ? null : note.trim(), reviewed_by: actor, reviewed_at: new Date().toISOString() }, log: [actor, ok ? "审核通过" : "审核退回", target, ok ? undefined : note.trim()] });
      toast({ title: ok ? "审核通过，记录已确认" : "已退回填写人" }); onClose();
    } catch (e: any) { toast({ title: "操作失败", description: e.message }); }
  };
  const correct = async () => {
    if (!record) return;
    const f = corrFields.find(x => x.key === corrField);
    if (!f) return toast({ title: "请选择要更正的字段" });
    if (!note.trim()) return toast({ title: "请填写更正原因" });
    const next = stripHidden(def, { ...record.data, [f.key]: corrData[f.key] });
    if (JSON.stringify(next[f.key] ?? null) === JSON.stringify(record.data[f.key] ?? null)) return toast({ title: "新值与原值相同" });
    const errs = validateRecord(def, next);
    if (errs.length) return toast({ title: "更正后内容不完整", description: errs.slice(0, 3).join("；") });
    try {
      await save.mutateAsync({ id: record.id, patch: { data: next, status: "已更正", corrections: [...record.corrections, { field: f.key, label: f.label, from: record.data[f.key] ?? null, to: next[f.key] ?? null, reason: note.trim(), by: actor, at: new Date().toISOString() }] },
        log: [actor, "更正记录", target, `${f.label}：${note.trim()}`] });
      toast({ title: "更正已保存，原值已留痕" }); onClose();
    } catch (e: any) { toast({ title: "更正失败", description: e.message }); }
  };
  const setBusiness = async (state: string) => {
    if (!record) return;
    try { await save.mutateAsync({ id: record.id, patch: { business: { ...record.business, state } }, log: [actor, "更新转诊状态", target, state] }); toast({ title: `转诊状态已更新为${state}` }); }
    catch (e: any) { toast({ title: "更新失败", description: e.message }); }
  };
  const print = () => { if (!record) return; if (printRecord(def, record, elder, ctx)) writeLog(actor, "打印记录", target); else toast({ title: "浏览器拦截了打印窗口", description: "请允许弹出窗口后重试" }); };

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-4xl flex-col gap-0 p-0">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6">{def.name}<FormUpdateHint def={def} />{record && <StatusBadge s={record.status} />}<Badge variant="outline">V{record?.form_version ?? def.version}.0</Badge></DialogTitle>
          <DialogDescription className="sr-only">填写或查看记录，移入标题旁的信息图标可查看更新逻辑。</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {record?.status === "已退回" && record.review_note && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">退回原因：{record.review_note}（{record.reviewed_by}）</p>}
          <div className="grid gap-4 rounded-md border bg-muted/30 p-4 md:grid-cols-3">
            {def.perElder && <div><label className="mb-1.5 block text-sm font-medium" htmlFor="rec-elder">老人</label>
              {locked || fixedElderId || record ? <p className="rounded-md bg-background px-3 py-2 text-sm">{elder ? `${elder.name} · ${elder.archive_no ?? "待编号"}` : "未选择"}</p> : (
                <Select value={patientId} onValueChange={setPatientId}><SelectTrigger id="rec-elder" aria-label="老人"><SelectValue placeholder="选择老人" /></SelectTrigger>
                  <SelectContent>{elders.map(e => <SelectItem key={e.id} value={e.id}>{e.name} · {e.archive_no}</SelectItem>)}</SelectContent></Select>)}</div>}
            <div><label className="mb-1.5 block text-sm font-medium" htmlFor="rec-date">记录日期</label>{locked ? <p className="rounded-md bg-background px-3 py-2 text-sm">{recordDate}</p> : <Input id="rec-date" type="date" value={recordDate} onChange={e => setRecordDate(e.target.value)} />}</div>
            <div><label className="mb-1.5 block text-sm font-medium" htmlFor="rec-org">机构</label>{locked ? <p className="rounded-md bg-background px-3 py-2 text-sm">{org}</p> : <Input id="rec-org" value={org} onChange={e => setOrg(e.target.value)} />}</div>
            {record && <p className="text-xs text-muted-foreground md:col-span-3">填写人：{record.filled_by || "未填写"} · 最近更新：{record.updated_at.slice(0, 16).replace("T", " ")}{record.reviewed_by ? ` · 审核人：${record.reviewed_by}` : ""}</p>}
          </div>
          {syncNotice && <div className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm ${syncNotice.tone === "success" ? "border-success/30 bg-success/5" : syncNotice.tone === "warning" ? "border-warning/30 bg-warning/5" : "bg-muted/30"}`} role="status">
            <Badge variant="outline" className="border-transparent bg-background/70">{syncNotice.label}</Badge><span className="text-muted-foreground">{syncNotice.message}</span>
          </div>}
          {def.note && <p className="rounded-md border-l-4 border-primary/50 bg-primary/5 px-3 py-2 text-sm text-muted-foreground">{def.note}</p>}
          <RecordForm def={def} data={shown} onChange={setData} readOnly={locked} ctx={ctx} />
          {!!def.remarks?.length && <div className="space-y-1.5 rounded-md border bg-muted/30 p-3 text-sm leading-6 text-muted-foreground"><p className="font-medium text-foreground">原表说明</p>{def.remarks.map(m => <p key={m}>{m}</p>)}</div>}

          {record && def.key === "t8" && isEffective(record) && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm"><span className="font-medium">转诊业务状态</span>
              {REFERRAL_STATES.map(s => <Button key={s} size="sm" variant={(record.business?.state ?? "待接收") === s ? "default" : "outline"} disabled={busy} onClick={() => setBusiness(s)}>{s}</Button>)}
              <span className="text-xs text-muted-foreground">业务状态与表单状态分开保存</span></div>)}

          {!!record?.corrections.length && (
            <div><h4 className="mb-2 text-sm font-semibold">更正记录</h4>
              <div className="overflow-x-auto rounded-md border"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{["字段", "原值", "新值", "原因", "人员", "时间"].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>{record.corrections.map((c, i) => { const f = def.fields.find(x => x.key === c.field); const show = (v: unknown) => (f && typeof v !== "object" ? fmtValue(f, v) : v == null ? "未填写" : Array.isArray(v) ? v.join("、") : "见明细");
                  return <tr key={i} className="border-t"><td className="px-3 py-2">{c.label}</td><td className="px-3 py-2">{show(c.from)}</td><td className="px-3 py-2">{show(c.to)}</td><td className="px-3 py-2">{c.reason}</td><td className="px-3 py-2">{c.by}</td><td className="px-3 py-2">{c.at.slice(0, 16).replace("T", " ")}</td></tr>; })}</tbody></table></div></div>)}

          {mode === "return" && <div className="space-y-2 rounded-md border border-destructive/40 p-4"><label htmlFor="ret-note" className="text-sm font-medium">退回原因</label><Textarea id="ret-note" value={note} onChange={e => setNote(e.target.value)} rows={2} />
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setMode("")}>取消</Button><Button variant="destructive" disabled={busy} onClick={() => review(false)}>确认退回</Button></div></div>}

          {mode === "correct" && record && (
            <div className="space-y-3 rounded-md border border-primary/40 p-4">
              <h4 className="text-sm font-semibold">更正已提交记录</h4>
              <Select value={corrField} onValueChange={k => { setCorrField(k); setCorrData({ ...record.data }); }}><SelectTrigger aria-label="更正字段"><SelectValue placeholder="选择要更正的字段" /></SelectTrigger>
                <SelectContent>{corrFields.filter(f => isVisible(f, record.data, def.fields)).map(f => <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>)}</SelectContent></Select>
              {corrField && <RecordForm def={{ ...def, fields: def.fields.filter(f => f.key === corrField).map(f => ({ ...f, showIf: undefined })) }} data={corrData} onChange={setCorrData} ctx={ctx} />}
              <div><label htmlFor="corr-note" className="mb-1.5 block text-sm font-medium">更正原因</label><Textarea id="corr-note" value={note} onChange={e => setNote(e.target.value)} rows={2} /></div>
              <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setMode("")}>取消</Button><Button disabled={busy} onClick={correct}>保存更正</Button></div>
            </div>)}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t px-6 py-3">
          {record && <Button variant="outline" onClick={print}><Printer className="mr-1.5 h-4 w-4" />打印</Button>}
          {record?.status === "草稿" && <Button variant="outline" className="mr-auto text-destructive" disabled={busy} onClick={async () => { try { await del.mutateAsync({ id: record.id, log: [actor, "删除草稿", target] }); toast({ title: "草稿已删除" }); onClose(); } catch (e: any) { toast({ title: "删除失败", description: e.message }); } }}>删除草稿</Button>}
          {!locked && <><Button variant="outline" disabled={busy} onClick={() => persist(false)}>保存草稿</Button><Button disabled={busy} onClick={() => persist(true)}>提交</Button></>}
          {record?.status === "待审核" && mode === "" && <><Button variant="outline" disabled={busy} onClick={() => { setMode("return"); setNote(""); }}>退回</Button><Button disabled={busy} onClick={() => review(true)}>审核通过</Button></>}
          {record && isEffective(record) && mode === "" && <Button variant="outline" onClick={() => { setMode("correct"); setNote(""); setCorrField(""); }}>更正</Button>}
          <Button variant="ghost" onClick={onClose}>关闭</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
