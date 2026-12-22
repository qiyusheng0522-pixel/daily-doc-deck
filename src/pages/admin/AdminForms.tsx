import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { ARCHIVE_GUIDE, archiveFormOrder, CATEGORIES, ROLES, type FormDef } from "@/data/admin/forms";
import { validateSchema } from "@/data/admin/logic";
import { useActor, useAdminRecords, useDeleteForm, useForms, useSaveForm } from "@/data/admin/api";
import RecordForm from "@/components/admin/RecordForm";
import { PageTitle } from "./AdminLayout";

const TONE: Record<string, string> = { 草稿: "bg-muted text-muted-foreground", 已发布: "bg-success/15 text-success", 已停用: "bg-destructive/10 text-destructive" };
const link = "h-auto p-0 text-sm";

export default function AdminForms() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const actor = useActor();
  const forms = useForms();
  const records = useAdminRecords();
  const save = useSaveForm();
  const del = useDeleteForm();
  const [preview, setPreview] = useState<FormDef | null>(null);
  const [pdata, setPdata] = useState<Record<string, any>>({});
  const [guide, setGuide] = useState(false);
  const q = sp.get("q") ?? "", cat = sp.get("cat") ?? "全部", st = sp.get("status") ?? "全部", role = sp.get("role") ?? "全部";
  const setParam = (k: string, v: string) => setSp(p => { const n = new URLSearchParams(p); if (!v || v === "全部") n.delete(k); else n.set(k, v); return n; }, { replace: true });
  const all = [...(forms.data ?? [])].sort((a, b) => archiveFormOrder(a.key) - archiveFormOrder(b.key) || a.version - b.version);
  const rows = all.filter(f => (!q || f.name.includes(q) || f.code.includes(q)) && (cat === "全部" || f.category === cat) && (st === "全部" || f.status === st) && (role === "全部" || f.roles.includes(role)));
  const used = (f: FormDef) => (records.data ?? []).some(r => r.form_key === f.key && r.form_version === f.version);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast({ title: ok }); } catch (e: any) { toast({ title: "操作失败", description: e.message }); } };

  const create = async (base?: FormDef, sameKey = false) => {
    const key = sameKey && base ? base.key : `ext_${Date.now().toString(36)}`;
    const version = sameKey && base ? Math.max(...all.filter(f => f.key === base.key).map(f => f.version)) + 1 : 1;
    if (sameKey && all.some(f => f.key === key && f.status === "草稿")) return toast({ title: "该表单已有未发布的草稿版本", description: "请先发布或删除草稿" });
    const def: FormDef = base ? { ...base, id: undefined, key, version, status: "草稿", standard: sameKey ? base.standard : false, code: sameKey ? base.code : "扩展", name: sameKey ? base.name : `${base.name}（副本）` }
      : { key, code: "扩展", name: "新扩展表单", category: "持续管理", mode: "每次一条记录", version: 1, status: "草稿", roles: ["个案管理师"], audit: false, signature: false, source: "扩展表单", entry: "", perElder: true, standard: false, fields: [{ key: "date", label: "日期", type: "date", required: true }] };
    try { const id = await save.mutateAsync({ def, actor, action: sameKey ? "新建表单版本" : base ? "复制表单" : "新增扩展表单" }); nav(`/admin/config/forms/${id}`); }
    catch (e: any) { toast({ title: "操作失败", description: e.message }); }
  };
  const publish = (f: FormDef) => { const errs = validateSchema(f); if (errs.length) return toast({ title: "发布前校验未通过", description: errs.slice(0, 4).join("；") }); run(() => save.mutateAsync({ def: { ...f, status: "已发布" }, actor, action: "发布表单" }), "已发布，新建记录将使用该版本"); };

  return (<>
    <PageTitle title="表单管理" desc="13 张标准表单及知情同意书取自客户原表《老年认知障碍人群专项健康档案》；表1—表7、表13及知情同意书为必设表，可增补扩展表单，按表1—表13及附页排序；业务分类仅为辅助筛选，历史记录保持填写时的版本"><div className="flex gap-2"><Button variant="outline" onClick={() => setGuide(true)}>原表使用说明</Button><Button onClick={() => create()} disabled={save.isPending}><Plus className="mr-1.5 h-4 w-4" />新增扩展表单</Button></div></PageTitle>
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <div className="w-56"><label htmlFor="fm-q" className="mb-1 block text-xs text-muted-foreground">表单名称</label><Input id="fm-q" value={q} onChange={e => setParam("q", e.target.value)} placeholder="输入名称或编号" /></div>
      {([["业务分类（辅助）", "cat", cat, CATEGORIES], ["发布状态", "status", st, ["草稿", "已发布", "已停用"]], ["适用角色", "role", role, ROLES.map(r => r.name)]] as const).map(([label, k, v, opts]) => (
        <div key={k} className="w-40"><label className="mb-1 block text-xs text-muted-foreground">{label}</label><Select value={v} onValueChange={x => setParam(k, x)}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger><SelectContent>{["全部", ...opts].map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent></Select></div>))}
    </div>
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{["编号", "表单名称", "填写要求", "业务分类（辅助）", "记录方式", "版本", "状态", "修改人及时间", "操作"].map(h => <th key={h} className="whitespace-nowrap px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(f => (
            <tr key={`${f.key}-${f.version}`} className="border-t">
              <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{f.code}</td>
              <td className="min-w-64 px-4 py-2.5"><p className="font-medium">{f.name}{f.standard && <Badge variant="outline" className="ml-2 whitespace-nowrap font-normal">标准</Badge>}{f.audit && <Badge variant="outline" className="ml-1 whitespace-nowrap font-normal">需审核</Badge>}</p>{f.content && <p className="mt-0.5 text-xs text-muted-foreground">{f.content}</p>}</td>
                            <td className="whitespace-nowrap px-4 py-2.5">{f.requirement ?? "按需"}{f.mandatory && <Badge variant="outline" className="ml-1.5 whitespace-nowrap font-normal">必设</Badge>}</td>
              <td className="whitespace-nowrap px-4 py-2.5">{f.category}</td><td className="min-w-40 px-4 py-2.5 text-muted-foreground">{f.mode}</td>
              <td className="px-4 py-2.5 tabular-nums">V{f.version}.0</td>
              <td className="px-4 py-2.5"><Badge variant="outline" className={`whitespace-nowrap border-transparent ${TONE[f.status]}`}>{f.status}</Badge></td>
              <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{f.id ? `${f.updatedBy || "—"} · ${f.updatedAt?.slice(0, 16).replace("T", " ")}` : "客户原表 · 2026-12"}</td>
              <td className="min-w-44 px-4 py-2.5"><div className="flex flex-wrap gap-x-3 gap-y-1">
                <Button variant="link" className={link} onClick={() => { setPreview(f); setPdata({}); }}>预览</Button>
                {f.id && <Button variant="link" className={link} onClick={() => nav(`/admin/config/forms/${f.id}`)}>{f.status === "草稿" ? "编辑" : "查看"}</Button>}
                <Button variant="link" className={link} onClick={() => create(f)}>复制</Button>
                <Button variant="link" className={link} onClick={() => create(f, true)}>新建版本</Button>
                {f.id && f.status === "草稿" && <Button variant="link" className={link} onClick={() => publish(f)}>发布</Button>}
                {f.id && f.status === "已发布" && <Button variant="link" className={link} onClick={() => run(() => save.mutateAsync({ def: { ...f, status: "已停用" }, actor, action: "停用表单" }), "已停用，历史记录仍可查看")}>停用</Button>}
                {f.id && f.status === "已停用" && <Button variant="link" className={link} onClick={() => run(() => save.mutateAsync({ def: { ...f, status: "已发布" }, actor, action: "启用表单" }), "已重新启用")}>启用</Button>}
                {f.id && f.status === "草稿" && !used(f) && <Button variant="link" className={`${link} text-destructive`} onClick={() => run(() => del.mutateAsync({ def: f, actor }), "草稿已删除")}>删除</Button>}
              </div></td>
            </tr>))}
          {!rows.length && <tr><td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">{forms.isLoading ? "正在加载…" : "没有符合条件的表单"}</td></tr>}
        </tbody>
      </table>
    </div>
    <Dialog open={!!preview} onOpenChange={o => !o && setPreview(null)}>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col">
        <DialogHeader><DialogTitle>预览 · {preview?.code} {preview?.name} V{preview?.version}.0</DialogTitle><DialogDescription>可试填查看条件显示效果，预览内容不会保存。</DialogDescription></DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">{preview && <RecordForm def={preview} data={pdata} onChange={setPdata} />}</div>
      </DialogContent>
    </Dialog>
      <Dialog open={guide} onOpenChange={setGuide}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{ARCHIVE_GUIDE.title}</DialogTitle><DialogDescription>（{ARCHIVE_GUIDE.subtitle}）　{ARCHIVE_GUIDE.issuer}</DialogDescription></DialogHeader>
        <div className="space-y-4 text-sm leading-6">
          <section><h3 className="mb-1 font-semibold">使用说明</h3><p>{ARCHIVE_GUIDE.usage}</p></section>
          <section><h3 className="mb-1 font-semibold">填写规则</h3><ol className="list-decimal space-y-1 pl-5">{ARCHIVE_GUIDE.rules.map(r => <li key={r}>{r}</li>)}</ol></section>
          <section><h3 className="mb-1 font-semibold">档案编号</h3><p>{ARCHIVE_GUIDE.numbering}</p></section>
          <section><h3 className="mb-1 font-semibold">必设表</h3><p>{ARCHIVE_GUIDE.closing}</p></section>
        </div>
      </DialogContent>
    </Dialog>
  </>);
}
