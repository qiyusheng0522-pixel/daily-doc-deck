import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, Copy, GripVertical, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { CATEGORIES, PALETTE, ROLES, TYPE_LABEL, type Field, type FieldType, type FormCategory, type FormDef } from "@/data/admin/forms";
import { validateSchema } from "@/data/admin/logic";
import { useActor, useForms, useSaveForm } from "@/data/admin/api";
import RecordForm from "@/components/admin/RecordForm";
import NotFound from "../NotFound";

const lines = (s: string) => s.split("\n").map(x => x.trim()).filter(Boolean);
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block text-xs text-muted-foreground"><span className="mb-1 block">{label}</span>{children}</label>;

export default function AdminFormDesigner() {
  const { id } = useParams();
  const actor = useActor();
  const forms = useForms();
  const save = useSaveForm();
  const source = (forms.data ?? []).find(f => f.id === id);
  const [def, setDef] = useState<FormDef | null>(null);
  const [sel, setSel] = useState(0);
  const [tab, setTab] = useState<"field" | "form" | "preview">("field");
  const [drag, setDrag] = useState<number | null>(null);
  const [pdata, setPdata] = useState<Record<string, any>>({});
  useEffect(() => { if (source && (!def || def.id !== source.id)) setDef(source); }, [source, def]);

  if (forms.isLoading || (!source && forms.isFetching)) return <p className="text-sm text-muted-foreground">正在加载表单…</p>;
  if (!source || !def) return <NotFound />;
  const editable = source.status === "草稿";
  const f = def.fields[sel];
  const setFields = (fields: Field[]) => setDef({ ...def, fields });
  const patch = (p: Partial<Field>) => setFields(def.fields.map((x, i) => (i === sel ? { ...x, ...p } : x)));
  const add = (type: FieldType) => {
    let n = def.fields.length + 1; while (def.fields.some(x => x.key === `field_${n}`)) n++;
    const nf: Field = { key: `field_${n}`, label: `${TYPE_LABEL[type]}字段`, type, ...(["radio", "checkbox", "select"].includes(type) ? { options: ["选项1", "选项2"] } : {}), ...(type === "scale" ? { items: ["题目1"], options: ["是", "否"] } : {}), ...(type === "table" ? { columns: [{ key: "c1", label: "列1", type: "text" as const }] } : {}) };
    setFields([...def.fields, nf]); setSel(def.fields.length); setTab("field");
  };
  const move = (from: number, to: number) => { if (to < 0 || to >= def.fields.length) return; const a = [...def.fields]; const [x] = a.splice(from, 1); a.splice(to, 0, x); setFields(a); setSel(to); };
  const errors = validateSchema(def);
  const persist = async (publish: boolean) => {
    if (publish && errors.length) return toast({ title: "发布前校验未通过", description: errors.slice(0, 4).join("；") });
    try { await save.mutateAsync({ def: { ...def, status: publish ? "已发布" : "草稿" }, actor, action: publish ? "发布表单" : "保存表单草稿" }); toast({ title: publish ? "已发布，新建记录将使用该版本" : "草稿已保存" }); }
    catch (e: any) { toast({ title: "保存失败", description: e.message }); }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link to="/admin/config/forms" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />表单管理</Link>
        <h1 className="text-xl font-semibold">{def.name}</h1><Badge variant="outline">V{def.version}.0</Badge><Badge variant="secondary">{source.status}</Badge>
        {editable ? <div className="ml-auto flex gap-2"><Button variant="outline" disabled={save.isPending} onClick={() => persist(false)}>保存草稿</Button><Button disabled={save.isPending} onClick={() => persist(true)}>校验并发布</Button></div>
          : <p className="ml-auto text-sm text-muted-foreground">已发布版本不可修改，如需调整请在表单管理中新建版本</p>}
      </div>
      {editable && !!errors.length && <ul role="alert" className="mb-4 list-inside list-disc rounded-md bg-warning/15 p-3 text-sm">{errors.map(e => <li key={e}>{e}</li>)}</ul>}
      <div className="grid gap-4 xl:grid-cols-[180px_minmax(0,1fr)_340px]">
        <aside className="h-fit rounded-lg border bg-card p-3"><p className="mb-2 text-xs font-semibold text-muted-foreground">组件</p>
          <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-1">{PALETTE.map(p => <Button key={p.type} variant="outline" size="sm" className="justify-start" disabled={!editable} onClick={() => add(p.type)}>{p.label}</Button>)}</div></aside>

        <section className="rounded-lg border bg-card p-3" aria-label="设计区">
          <p className="mb-2 text-xs font-semibold text-muted-foreground">设计区 · {def.fields.length} 个字段{editable ? "（拖动排序）" : ""}</p>
          <ol className="space-y-1.5">
            {def.fields.map((x, i) => (
              <li key={`${x.key}-${i}`} draggable={editable} onDragStart={() => setDrag(i)} onDragOver={e => e.preventDefault()} onDrop={() => { if (drag !== null) move(drag, i); setDrag(null); }}
                className={`flex items-center gap-2 rounded-md border px-2 py-2 text-sm ${sel === i ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}>
                {editable && <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground" />}
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setSel(i); setTab("field"); }}>
                  <span className="font-medium">{x.label}</span>{x.required && <span className="text-destructive"> *</span>}
                  <span className="ml-2 text-xs text-muted-foreground">{TYPE_LABEL[x.type]} · {x.key}{x.showIf ? ` · 当「${def.fields.find(d => d.key === x.showIf!.field)?.label ?? x.showIf.field}」${x.showIf.op === "outside" ? "超出范围" : `为 ${x.showIf.value}`}时显示` : ""}</span></button>
                {editable && <span className="flex shrink-0">
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="上移" onClick={() => move(i, i - 1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="下移" onClick={() => move(i, i + 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="复制字段" onClick={() => { const a = [...def.fields]; a.splice(i + 1, 0, { ...x, key: `${x.key}_copy` }); setFields(a); setSel(i + 1); }}><Copy className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" aria-label="删除字段" onClick={() => { setFields(def.fields.filter((_, j) => j !== i)); setSel(Math.max(0, i - 1)); }}><Trash2 className="h-3.5 w-3.5" /></Button></span>}
              </li>))}
          </ol>
        </section>

        <aside className="h-fit rounded-lg border bg-card p-3">
          <div className="mb-3 flex gap-1 rounded-md bg-muted p-1 text-sm">{([["field", "字段属性"], ["form", "表单属性"], ["preview", "预览"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`flex-1 rounded px-2 py-1 ${tab === k ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}>{l}</button>)}</div>
          <fieldset disabled={!editable} className="space-y-3">
            {tab === "field" && (f ? <>
              <Row label="字段名称"><Input value={f.label} onChange={e => patch({ label: e.target.value })} /></Row>
              <Row label="唯一标识"><Input value={f.key} onChange={e => patch({ key: e.target.value.replace(/[^\w]/g, "") })} /></Row>
              <Row label="类型"><Select value={f.type} onValueChange={v => patch({ type: v as FieldType })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{PALETTE.map(p => <SelectItem key={p.type} value={p.type}>{p.label}</SelectItem>)}{f.type === "static" && <SelectItem value="static">静态文本</SelectItem>}</SelectContent></Select></Row>
              <div className="grid grid-cols-2 gap-2"><Row label="单位"><Input value={f.unit ?? ""} onChange={e => patch({ unit: e.target.value || undefined })} /></Row><Row label="默认值"><Input value={f.defaultValue ?? ""} onChange={e => patch({ defaultValue: e.target.value || undefined })} /></Row></div>
              {f.type === "number" && <div className="grid grid-cols-2 gap-2"><Row label="最小值"><Input type="number" value={f.min ?? ""} onChange={e => patch({ min: e.target.value === "" ? undefined : Number(e.target.value) })} /></Row><Row label="最大值"><Input type="number" value={f.max ?? ""} onChange={e => patch({ max: e.target.value === "" ? undefined : Number(e.target.value) })} /></Row></div>}
              {["radio", "checkbox", "select", "scale"].includes(f.type) && <Row label="选项（每行一个）"><Textarea rows={4} value={(f.options ?? []).join("\n")} onChange={e => patch({ options: lines(e.target.value) })} /></Row>}
              {f.type === "scale" && <Row label="题目（每行一题）"><Textarea rows={5} value={(f.items ?? []).join("\n")} onChange={e => patch({ items: lines(e.target.value) })} /></Row>}
              {f.type === "table" && <><Row label="列（每行一列）"><Textarea rows={3} value={(f.columns ?? []).map(c => c.label).join("\n")} onChange={e => patch({ columns: lines(e.target.value).map((l, i) => f.columns?.find(c => c.label === l) ?? { key: `c${i + 1}`, label: l, type: "text" }) })} /></Row>
                <Row label="固定行（每行一项，留空为可重复明细）"><Textarea rows={3} value={(f.rows ?? []).join("\n")} onChange={e => patch({ rows: lines(e.target.value).length ? lines(e.target.value) : undefined })} /></Row></>}
              <Row label="填写说明"><Input value={f.help ?? ""} onChange={e => patch({ help: e.target.value || undefined })} /></Row>
              <div className="flex gap-5 text-sm"><label className="flex items-center gap-2"><Switch checked={!!f.required} onCheckedChange={c => patch({ required: c || undefined })} />必填</label><label className="flex items-center gap-2"><Switch checked={!!f.readonly} onCheckedChange={c => patch({ readonly: c || undefined })} />只读</label></div>
              <div className="space-y-2 rounded-md border p-2"><p className="text-xs font-medium">显示条件</p>
                <Select value={f.showIf?.field ?? "__none"} onValueChange={v => patch({ showIf: v === "__none" ? undefined : { field: v, op: "eq", value: "" } })}><SelectTrigger aria-label="显示条件字段"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="__none">直接展示</SelectItem>{def.fields.filter((x, i) => i !== sel && ["radio", "select", "checkbox", "number", "text"].includes(x.type)).map(x => <SelectItem key={x.key} value={x.key}>当「{x.label}」…</SelectItem>)}</SelectContent></Select>
                {f.showIf && <div className="grid grid-cols-2 gap-2">
                  <Select value={f.showIf.op} onValueChange={v => patch({ showIf: { ...f.showIf!, op: v as any, value: v === "outside" ? [0, 0] : "" } })}><SelectTrigger aria-label="条件"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="eq">等于</SelectItem><SelectItem value="includes">包含（多选）</SelectItem><SelectItem value="outside">超出范围</SelectItem></SelectContent></Select>
                  {f.showIf.op === "outside" ? <Input aria-label="范围" placeholder="如 20-30" value={(f.showIf.value as number[]).join("-")} onChange={e => { const [a, b] = e.target.value.split("-").map(Number); patch({ showIf: { ...f.showIf!, value: [a || 0, b || 0] } }); }} />
                    : <Input aria-label="条件值" placeholder="选项值" value={String(f.showIf.value)} onChange={e => patch({ showIf: { ...f.showIf!, value: e.target.value } })} />}</div>}
                <p className="text-xs text-muted-foreground">隐藏字段不参与必填校验，保存时清除旧值。</p></div>
            </> : <p className="text-sm text-muted-foreground">从左侧添加组件，或在设计区选择字段。</p>)}
            {tab === "form" && <>
              <Row label="表单名称"><Input value={def.name} onChange={e => setDef({ ...def, name: e.target.value })} /></Row>
              <Row label="归档分类"><Select value={def.category} onValueChange={v => setDef({ ...def, category: v as FormCategory })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></Row>
              <Row label="记录方式"><Input value={def.mode} onChange={e => setDef({ ...def, mode: e.target.value })} /></Row>
              <Row label="触发条件 / 入口"><Input value={def.entry} onChange={e => setDef({ ...def, entry: e.target.value })} /></Row>
              <div><p className="mb-1 text-xs text-muted-foreground">适用角色</p><div className="flex flex-wrap gap-1.5">{ROLES.map(r => { const on = def.roles.includes(r.name); return <button key={r.name} type="button" aria-pressed={on} onClick={() => setDef({ ...def, roles: on ? def.roles.filter(x => x !== r.name) : [...def.roles, r.name] })} className={`rounded-md border px-2 py-1 text-xs ${on ? "border-primary bg-primary/10 text-primary" : ""}`}>{r.name}</button>; })}</div></div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={def.perElder} onCheckedChange={c => setDef({ ...def, perElder: c })} />适用对象为老人（关联档案）</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={def.audit} onCheckedChange={c => setDef({ ...def, audit: c })} />提交后需要审核</label>
              {def.audit && <Row label="审核角色"><Select value={def.auditRole ?? "医生"} onValueChange={v => setDef({ ...def, auditRole: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{ROLES.map(r => <SelectItem key={r.name} value={r.name}>{r.name}</SelectItem>)}</SelectContent></Select></Row>}
              <label className="flex items-center gap-2 text-sm"><Switch checked={def.signature} onCheckedChange={c => setDef({ ...def, signature: c })} />要求签名</label>
              <p className="text-xs text-muted-foreground">医学规则须经专业审核后发布。</p>
            </>}
          </fieldset>
          {tab === "preview" && <RecordForm def={def} data={pdata} onChange={setPdata} />}
        </aside>
      </div>
    </div>
  );
}
