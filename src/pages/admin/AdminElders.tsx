import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { ageFromBirth, findDuplicates, isEffective } from "@/data/admin/logic";
import { useActor, useAdminRecords, useCreateElder, useElders } from "@/data/admin/api";
import { PageTitle } from "./AdminLayout";

const RISKS = ["全部", "低风险", "中风险", "高风险", "未评估"];
const empty = { name: "", gender: "男", birth: "", phone: "", id_no: "" };

export default function AdminElders() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const actor = useActor();
  const elders = useElders();
  const screens = useAdminRecords({ formKey: "t2" });
  const basics = useAdminRecords({ formKey: "t1" });
  const create = useCreateElder();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(empty);
  const q = sp.get("q") ?? "", risk = sp.get("risk") ?? "全部";
  const setParam = (k: string, v: string) => setSp(p => { const n = new URLSearchParams(p); if (!v || v === "全部") n.delete(k); else n.set(k, v); return n; }, { replace: true });

  const lastScreen = useMemo(() => { const m = new Map<string, string>(); for (const r of screens.data ?? []) if (r.patient_id && isEffective(r) && (m.get(r.patient_id) ?? "") < r.record_date) m.set(r.patient_id, r.record_date); return m; }, [screens.data]);
  const manager = useMemo(() => new Map((basics.data ?? []).filter(r => r.patient_id && r.data.manager).map(r => [r.patient_id!, r.data.manager as string])), [basics.data]);
  const rows = (elders.data ?? []).filter(e => (!q || e.name.includes(q) || (e.archive_no ?? "").includes(q)) && (risk === "全部" || (risk === "未评估" ? !e.cognitive_risk : e.cognitive_risk === risk)));
  const dups = f.name.trim() ? findDuplicates(elders.data ?? [], f) : [];

  const submit = async () => {
    const age = ageFromBirth(f.birth);
    if (!f.name.trim()) return toast({ title: "请填写姓名" });
    if (age === null) return toast({ title: "请填写正确的出生日期" });
    if (f.phone && !/^1\d{10}$/.test(f.phone)) return toast({ title: "联系电话须为 11 位手机号" });
    if (f.id_no && !/^\d{17}[\dXx]$/.test(f.id_no)) return toast({ title: "身份证号须为 18 位" });
    if (dups.length) return toast({ title: "已存在相同身份的档案", description: "请直接打开已有档案，避免重复建档" });
    try {
      const id = await create.mutateAsync({ name: f.name.trim().slice(0, 20), gender: f.gender, birth: f.birth, age, phone: f.phone, id_no: f.id_no.toUpperCase(), actor });
      toast({ title: "建档成功，已生成档案编号" }); setOpen(false); setF(empty); nav(`/admin/elders/${id}?form=t1`);
    } catch (e: any) { toast({ title: "建档失败", description: e.message }); }
  };

  return (<>
    <PageTitle title="老人管理" desc="一人一档，档案编号唯一；档案详情按表单分组查看历史记录"><Button onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" />新增老人</Button></PageTitle>
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <div className="w-64"><label htmlFor="el-q" className="mb-1 block text-xs text-muted-foreground">姓名 / 档案编号</label><Input id="el-q" value={q} onChange={e => setParam("q", e.target.value)} placeholder="输入关键词" /></div>
      <div className="w-36"><label className="mb-1 block text-xs text-muted-foreground">当前风险</label><Select value={risk} onValueChange={v => setParam("risk", v)}><SelectTrigger aria-label="当前风险"><SelectValue /></SelectTrigger><SelectContent>{RISKS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select></div>
      <p className="ml-auto text-sm text-muted-foreground">共 {rows.length} 位</p>
    </div>
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{["档案编号", "姓名", "年龄", "所属站点", "当前风险", "最近筛查", "管理状态", "责任人", "操作"].map(h => <th key={h} className="whitespace-nowrap px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(e => (
            <tr key={e.id} className="border-t hover:bg-muted/30">
              <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{e.archive_no ?? "待编号"}</td>
              <td className="whitespace-nowrap px-4 py-2.5 font-medium">{e.name}<span className="ml-1.5 text-xs font-normal text-muted-foreground">{e.gender}</span></td>
              <td className="px-4 py-2.5 tabular-nums">{e.age}</td>
              <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{e.source === "小市社区" ? "小市社区认知训练站" : e.source}</td>
              <td className="px-4 py-2.5">{e.cognitive_risk ? <Badge variant="outline">{e.cognitive_risk}</Badge> : <span className="text-muted-foreground">未评估</span>}</td>
              <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{lastScreen.get(e.id) ?? <span className="text-muted-foreground">未填写</span>}</td>
              <td className="whitespace-nowrap px-4 py-2.5">{e.community_stage ?? e.hospital_stage ?? <span className="text-muted-foreground">未填写</span>}</td>
              <td className="whitespace-nowrap px-4 py-2.5">{manager.get(e.id) ?? <span className="text-muted-foreground">未分配</span>}</td>
              <td className="px-4 py-2.5"><Link to={`/admin/elders/${e.id}`} className="text-primary hover:underline">查看档案</Link></td>
            </tr>))}
          {!rows.length && <tr><td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">{elders.isLoading ? "正在加载…" : elders.isError ? "老人列表读取失败，请刷新重试" : "没有符合条件的老人"}</td></tr>}
        </tbody>
      </table>
    </div>

    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader><DialogTitle>新增老人</DialogTitle><DialogDescription>保存后自动生成档案编号，并建立表 1 基本信息草稿。</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="ne-name" className="mb-1.5 block text-sm font-medium">姓名</label><Input id="ne-name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="mb-1.5 block text-sm font-medium">性别</label><Select value={f.gender} onValueChange={v => setF({ ...f, gender: v })}><SelectTrigger aria-label="性别"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="男">男</SelectItem><SelectItem value="女">女</SelectItem></SelectContent></Select></div>
          <div><label htmlFor="ne-birth" className="mb-1.5 block text-sm font-medium">出生日期</label><Input id="ne-birth" type="date" value={f.birth} onChange={e => setF({ ...f, birth: e.target.value })} /></div>
          <div><label htmlFor="ne-phone" className="mb-1.5 block text-sm font-medium">联系电话</label><Input id="ne-phone" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
          <div className="sm:col-span-2"><label htmlFor="ne-id" className="mb-1.5 block text-sm font-medium">身份证号</label><Input id="ne-id" value={f.id_no} onChange={e => setF({ ...f, id_no: e.target.value })} /></div>
        </div>
        {!!dups.length && <div role="alert" className="rounded-md bg-warning/15 p-3 text-sm"><p className="font-medium">查重提示：已存在相同身份的档案</p>{dups.map(d => <Link key={d.id} to={`/admin/elders/${d.id}`} className="mt-1 block text-primary hover:underline">{d.name} · {d.archive_no} → 打开档案</Link>)}</div>}
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>取消</Button><Button disabled={create.isPending} onClick={submit}>保存并建档</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>);
}
