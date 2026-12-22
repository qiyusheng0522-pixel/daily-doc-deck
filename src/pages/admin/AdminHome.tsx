import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarClock, ClipboardCheck, FilePen, Wrench } from "lucide-react";
import { STANDARD_FORMS } from "@/data/admin/forms";
import { dueFollowups, rectifications } from "@/data/admin/logic";
import { todayStr, useAdminRecords, useElders } from "@/data/admin/api";
import FormUpdateHint from "@/components/admin/FormUpdateHint";
import { PageTitle } from "./AdminLayout";

const bizPath = (k: string) => (k === "t13" ? "/admin/quality/quarterly" : k === "t1" || k === "consent" ? "/admin/elders" : `/admin/biz/${k}`);

export default function AdminHome() {
  const records = useAdminRecords();
  const elders = useElders();
  const list = records.data ?? [];
  const names = useMemo(() => new Map((elders.data ?? []).map(e => [e.id, e.name])), [elders.data]);
  const drafts = list.filter(r => r.status === "草稿" || r.status === "已退回");
  const review = list.filter(r => r.status === "待审核");
  const due = useMemo(() => dueFollowups(list, todayStr()), [list]);
  const rect = useMemo(() => rectifications(list).filter(r => r.state !== "已复核"), [list]);
  const byForm = (rs: typeof list) => STANDARD_FORMS.map(f => ({ f, n: rs.filter(r => r.form_key === f.key).length })).filter(x => x.n);
  const cards = [
    { label: "待填写", n: drafts.length, icon: FilePen, desc: "草稿及被退回的记录", rows: byForm(drafts).map(x => ({ text: `${x.f.code} ${x.f.name}`, n: x.n, to: x.f.key === "t1" || x.f.key === "consent" ? "/admin/elders" : `${bizPath(x.f.key)}?status=草稿` })) },
    { label: "待审核", n: review.length, icon: ClipboardCheck, desc: "需专业审核后生效的方案", rows: byForm(review).map(x => ({ text: `${x.f.code} ${x.f.name}`, n: x.n, to: `${bizPath(x.f.key)}?status=待审核` })) },
    { label: "待随访", n: due.length, icon: CalendarClock, desc: "下次随访日期 7 天内到期或已逾期", rows: due.slice(0, 6).map(r => ({ text: `${names.get(r.patient_id!) ?? "老人"} · 应随访 ${r.data.next_date}`, n: null, to: `/admin/elders/${r.patient_id}?form=t7` })) },
    { label: "待整改", n: rect.length, icon: Wrench, desc: "季度核查不符合且未复核的项目", rows: rect.slice(0, 6).map(r => ({ text: `${r.quarter} · ${r.item}`, n: null, to: "/admin/quality/rectify" })) },
  ];
  return (<>
    <PageTitle title="综合工作台" desc="待办数量来自各业务表单的实际记录，点击进入对应列表处理" />
    {records.isError && <p role="alert" className="mb-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">记录读取失败，请刷新重试。</p>}
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
      {cards.map(c => (
        <section key={c.label} aria-label={c.label} className="flex flex-col rounded-lg border bg-card p-5 shadow-soft">
          <div className="flex items-start justify-between"><div><h2 className="text-sm text-muted-foreground">{c.label}</h2><p className="mt-1 text-4xl font-semibold tabular-nums">{records.isLoading ? "…" : c.n}</p></div><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><c.icon className="h-5 w-5" /></span></div>
          <p className="mt-1 text-xs text-muted-foreground">{c.desc}</p>
          <ul className="mt-4 flex-1 space-y-1 border-t pt-3 text-sm">
            {c.rows.map(r => <li key={r.text}><Link to={r.to} className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-muted"><span className="truncate">{r.text}</span><span className="flex shrink-0 items-center gap-1 text-muted-foreground">{r.n !== null && <span className="tabular-nums">{r.n}</span>}<ArrowRight className="h-3.5 w-3.5" /></span></Link></li>)}
            {!c.rows.length && <li className="px-2 py-1.5 text-muted-foreground">当前没有{c.label}事项</li>}
          </ul>
        </section>))}
    </div>
    <section className="mt-6 rounded-lg border bg-card p-5">
      <h2 className="mb-3 text-sm font-semibold">标准表单</h2>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{STANDARD_FORMS.map(f => (
        <div key={f.key} className="flex items-center gap-1 rounded-md border px-3 py-2 text-sm hover:border-primary hover:bg-primary/5"><Link to={bizPath(f.key)} className="flex min-w-0 flex-1 items-center justify-between gap-2"><span className="truncate"><span className="mr-2 text-muted-foreground">{f.code}</span>{f.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{list.filter(r => r.form_key === f.key).length}</span></Link><FormUpdateHint def={f} /></div>))}</div>
    </section>
  </>);
}
