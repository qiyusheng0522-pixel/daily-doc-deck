import { useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CATEGORIES } from "@/data/admin/forms";
import { archiveCompleteness, currentForm, isEffective, maskId, maskPhone } from "@/data/admin/logic";
import { useActor, useAdminRecords, useElder, useForms, writeLog } from "@/data/admin/api";
import RecordList from "@/components/admin/RecordList";
import NotFound from "../NotFound";

export default function AdminElderDetail() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const actor = useActor();
  const elder = useElder(id);
  const forms = useForms();
  const records = useAdminRecords({ patientId: id });
  const [reveal, setReveal] = useState(false);
  const formKey = sp.get("form") ?? "t1";
  const keys = useMemo(() => [...new Set((forms.data ?? []).filter(f => f.perElder).map(f => f.key))], [forms.data]);
  const defs = keys.map(k => currentForm(forms.data ?? [], k) ?? (forms.data ?? []).find(f => f.key === k)!).filter(Boolean);
  const list = records.data ?? [];
  const comp = archiveCompleteness(list);
  const consent = list.filter(r => r.form_key === "consent" && isEffective(r) && r.data.withdrawn !== "是").sort((a, b) => (a.record_date < b.record_date ? 1 : -1))[0];

  if (elder.isLoading) return <p className="text-sm text-muted-foreground">正在加载档案…</p>;
  if (elder.isError) return <p role="alert" className="text-sm text-destructive">档案读取失败，请刷新重试。</p>;
  if (!elder.data) return <NotFound />;
  const e = elder.data;
  const active = defs.find(d => d.key === formKey) ?? defs[0];
  const score = (v: number | null) => (v === null ? "未填写" : `${v} 分`);
  const toggle = () => { if (!reveal) writeLog(actor, "查看敏感信息", `${e.name} ${e.archive_no ?? ""}`, "身份证号、联系电话"); setReveal(!reveal); };

  return (
    <div>
      <Link to="/admin/elders" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />返回老人列表</Link>
      <section className="rounded-lg border bg-card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold">{e.name}</h1><span className="text-sm text-muted-foreground">{e.gender} · {e.age} 岁</span>
          <Badge variant="outline" className="tabular-nums">{e.archive_no ?? "待编号"}</Badge>
          {e.cognitive_risk ? <Badge>{e.cognitive_risk}</Badge> : <Badge variant="secondary">风险未评估</Badge>}
          <Badge variant="outline">{consent ? `知情同意已签署 ${consent.data.sign_date ?? consent.record_date}` : "知情同意未签署"}</Badge>
          <span className="ml-auto text-sm text-muted-foreground">必填档案 {comp.done}/{comp.total}</span>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">所属站点</dt><dd>{e.source === "小市社区" ? "小市社区认知训练站" : e.source}</dd></div>
          <div><dt className="text-xs text-muted-foreground">管理状态</dt><dd>{e.community_stage ?? e.hospital_stage ?? "未填写"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">身份证号</dt><dd className="tabular-nums">{reveal ? e.id_no ?? "未填写" : maskId(e.id_no)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">联系电话</dt><dd className="flex items-center gap-2 tabular-nums">{reveal ? e.phone ?? "未填写" : maskPhone(e.phone)}<Button size="sm" variant="ghost" className="h-6 px-1.5 text-xs" onClick={toggle}>{reveal ? <EyeOff className="mr-1 h-3.5 w-3.5" /> : <Eye className="mr-1 h-3.5 w-3.5" />}{reveal ? "隐藏" : "显示完整"}</Button></dd></div>
        </dl>
        <div className="mt-4 border-t pt-3">
          <p className="mb-2 text-xs text-muted-foreground">最近有效评估（无记录显示未填写，不以零分替代）</p>
          <div className="grid gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">{[["AD-8", e.ad8], ["MMSE", e.mmse], ["MoCA", e.moca], ["SCD-Q9", e.scd_q9], ["ADL", e.adl], ["IADL", e.iadl]].map(([n, v]) => (
            <div key={n as string} className="rounded-md bg-muted/50 px-3 py-2"><p className="text-xs text-muted-foreground">{n}</p><p className={`font-medium tabular-nums ${v === null ? "text-muted-foreground" : ""}`}>{score(v as number | null)}</p></div>))}</div>
        </div>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="档案分组" className="h-fit rounded-lg border bg-card p-3">
          {CATEGORIES.map(c => { const fs = defs.filter(d => d.category === c); if (!fs.length) return null; return (
            <div key={c} className="mb-3 last:mb-0"><p className="px-2 pb-1 text-xs font-semibold text-muted-foreground">{c}</p>
              {fs.map(d => { const n = list.filter(r => r.form_key === d.key).length; const must = d.requirement === "必填" || d.requirement === "必签"; return (
                <button key={d.key} type="button" aria-current={active?.key === d.key} onClick={() => setSp({ form: d.key }, { replace: true })}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm ${active?.key === d.key ? "bg-primary/10 font-medium text-primary" : "hover:bg-muted"}`}>
                  <span className="truncate"><span className="mr-1.5 text-xs text-muted-foreground">{d.code}</span>{d.name.replace(/记录表|表$/, "")}</span>
                  <span className={`shrink-0 text-xs tabular-nums ${n || !must ? "text-muted-foreground" : "font-medium text-warning"}`}>{n || (must ? `${d.requirement}·未填写` : d.requirement ?? "未填写")}</span></button>); })}</div>); })}
        </nav>
        <section className="min-w-0 rounded-lg border bg-card p-5">
          {active && <><div className="mb-4"><h2 className="flex flex-wrap items-center gap-2 font-semibold">{active.code} {active.name}{active.requirement && <Badge variant="outline" className="font-normal">{active.requirement}</Badge>}</h2><p className="mt-1 text-xs text-muted-foreground">{active.content ? `${active.content} · ` : ""}{active.source} · {active.mode}</p></div>
            <RecordList key={`${id}-${active.key}`} formKey={active.key} elderId={id} addLabel={active.key === "consent" ? "登记签署" : "新增记录"} /></>}
        </section>
      </div>
    </div>
  );
}
