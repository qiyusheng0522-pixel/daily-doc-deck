import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ORGS, RISK_LEVELS, URGENT_LEVEL, type Field, type FormDef } from "@/data/admin/forms";
import { computeValue, fmtValue, isVisible, rowParts, type FormContext } from "@/data/admin/logic";

type Props = { def: FormDef; data: Record<string, any>; onChange?: (d: Record<string, any>) => void; readOnly?: boolean; ctx?: FormContext };
const wide = (f: Field) => ["textarea", "table", "scale", "static", "group", "checkbox"].includes(f.type) || (f.type === "radio" && (f.options ?? []).join("").length > 16);

function Simple({ f, value, set, readOnly }: { f: Field; value: any; set: (v: any) => void; readOnly?: boolean }) {
  if (readOnly || f.readonly) return <p className={`min-h-9 rounded-md bg-muted/50 px-3 py-2 text-sm ${value === undefined || value === "" || value === null ? "text-muted-foreground" : ""}`}>{fmtValue(f, value)}</p>;
  const id = `f-${f.key}`;
  switch (f.type) {
    case "textarea": return <Textarea id={id} rows={3} value={value ?? ""} onChange={e => set(e.target.value)} />;
    case "number": return <div className="flex items-center gap-2"><Input id={id} type="number" min={f.min} max={f.max} value={value ?? ""} onChange={e => set(e.target.value === "" ? "" : Number(e.target.value))} />{f.unit && <span className="shrink-0 text-sm text-muted-foreground">{f.unit}</span>}</div>;
    case "date": return <Input id={id} type="date" value={value ?? ""} onChange={e => set(e.target.value)} />;
    case "datetime": return <Input id={id} type="datetime-local" value={value ?? ""} onChange={e => set(e.target.value)} />;
    case "radio": return <div role="radiogroup" aria-label={f.label} className="flex flex-wrap gap-2">{(f.options ?? []).map(o => (
      <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => set(value === o ? "" : o)}
        className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${value === o ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}>{o}</button>))}</div>;
    case "checkbox": return <div className="flex flex-wrap gap-x-5 gap-y-2">{(f.options ?? []).map(o => { const arr: string[] = Array.isArray(value) ? value : []; return (
      <label key={o} className="flex items-center gap-2 text-sm"><Checkbox checked={arr.includes(o)} onCheckedChange={c => set(c ? [...arr, o] : arr.filter(x => x !== o))} />{o}</label>); })}</div>;
    case "select": return <Select value={value ?? ""} onValueChange={set}><SelectTrigger id={id} aria-label={f.label}><SelectValue placeholder="请选择" /></SelectTrigger><SelectContent>{(f.options ?? []).map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent></Select>;
    case "org": return <><Input id={id} list={`${id}-orgs`} value={value ?? ""} onChange={e => set(e.target.value)} placeholder="选择或填写机构/科室" /><datalist id={`${id}-orgs`}>{ORGS.map(o => <option key={o.code} value={o.name} />)}</datalist></>;
    case "attachment": return <Input id={id} value={value ?? ""} onChange={e => set(e.target.value)} placeholder="填写纸质单据编号或存放位置" />;
    case "signature": return <Input id={id} value={value ?? ""} onChange={e => set(e.target.value)} placeholder="签名人姓名" />;
    default: return <Input id={id} value={value ?? ""} onChange={e => set(e.target.value)} />;
  }
}

function TableField({ f, value, set, readOnly }: { f: Field; value: any; set: (v: any) => void; readOnly?: boolean }) {
  const cols = f.columns ?? [];
  const fixed = !!f.rows;
  const rows: any[] = fixed ? f.rows! : Array.isArray(value) ? value : [];
  const heads = f.rowHeads ?? ["项目"];
  // 固定行按原表拆成一列或两列：「项目｜工具/量表」或「核查项目 + 核查要点」。
  const lead = (r: string): string[] => { const parts = f.rowHints ? [r, f.rowHints[r] ?? ""] : rowParts(r); return heads.length > 1 ? [parts[0], parts.slice(1).join("｜")] : [parts[parts.length - 1]]; };
  const cell = (r: any, i: number, c: Field) => fixed ? value?.[r]?.[c.key] : rows[i]?.[c.key];
  const setCell = (r: any, i: number, c: Field, v: any) => {
    if (fixed) { const row = { ...(value?.[r] ?? {}), [c.key]: v }; if (v === "" || v === undefined) delete row[c.key]; const next = { ...(value ?? {}), [r]: row }; if (!Object.keys(row).length) delete next[r]; set(next); }
    else set(rows.map((x, j) => (j === i ? { ...x, [c.key]: v } : x)));
  };
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{f.numbered && <th className="w-12 px-3 py-2 font-medium">序号</th>}{fixed && heads.map(h => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}{cols.map(c => <th key={c.key} className="px-3 py-2 font-medium">{c.label}</th>)}{!fixed && !readOnly && <th className="w-10" />}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={fixed ? r : i} className="border-t align-top">
              {f.numbered && <td className="px-3 py-2.5 text-muted-foreground">{i + 1}</td>}
              {fixed && lead(r).map((t, k) => <td key={k} className={`px-3 py-2.5 ${k === 0 ? "w-40 font-medium" : "w-52 text-muted-foreground"}`}>{t}</td>)}
              {cols.map(c => <td key={c.key} className="min-w-32 px-2 py-1.5"><Simple f={{ ...c, key: `${f.key}-${i}-${c.key}`, label: `${fixed ? rowParts(r).pop() : `第${i + 1}行`} ${c.label}` }} value={cell(r, i, c)} set={v => setCell(r, i, c, v)} readOnly={readOnly} /></td>)}
              {!fixed && !readOnly && <td className="px-1 py-1.5"><Button type="button" size="icon" variant="ghost" aria-label="删除该行" onClick={() => set(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></td>}
            </tr>))}
          {!rows.length && <tr><td colSpan={cols.length + 3} className="px-3 py-4 text-center text-muted-foreground">未填写</td></tr>}
        </tbody>
      </table>
      {!fixed && !readOnly && <div className="border-t p-2"><Button type="button" size="sm" variant="outline" onClick={() => set([...rows, {}])}><Plus className="mr-1 h-4 w-4" />添加一行</Button></div>}
    </div>
  );
}

function ScaleField({ f, value, set, readOnly }: { f: Field; value: any; set: (v: any) => void; readOnly?: boolean }) {
  const opts = f.options?.length ? f.options : ["是", "否"];
  return (
    <ol className="divide-y rounded-md border">
      {(f.items ?? []).map((q, i) => (
        <li key={q} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
          <span>{i + 1}. {q}</span>
          {readOnly ? <span className={value?.[q] ? "font-medium" : "text-muted-foreground"}>{value?.[q] ?? "未作答"}</span> : (
            <div role="radiogroup" aria-label={`第${i + 1}题 ${q}`} className="flex gap-2">{opts.map(o => (
              <button key={o} type="button" role="radio" aria-checked={value?.[q] === o} onClick={() => set({ ...(value ?? {}), [q]: o })}
                className={`min-w-14 rounded-md border px-3 py-1 ${value?.[q] === o ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{o}</button>))}</div>)}
        </li>))}
    </ol>
  );
}

/** 按表单定义渲染填写或查看界面；隐藏字段不渲染。 */
export default function RecordForm({ def, data, onChange, readOnly, ctx }: Props) {
  const set = (k: string, v: any) => onChange?.({ ...data, [k]: v });
  const level = def.key === "t5" ? RISK_LEVELS.find(l => l.value === data.level) : undefined;
  return (
    <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
      {def.fields.filter(f => isVisible(f, data, def.fields)).map(f => (
        <div key={f.key} className={wide(f) ? "md:col-span-2" : ""}>
          {f.type === "group" ? <h4 className="border-b pb-1 text-sm font-semibold">{f.label}</h4> : (
            <>
              <label htmlFor={`f-${f.key}`} className="mb-1.5 block text-sm font-medium">{f.label}{f.required && !readOnly && <span className="ml-0.5 text-destructive">*</span>}</label>
              {f.type === "static" ? <div className="space-y-2 rounded-md border bg-muted/30 p-4 text-sm leading-6">{(f.text ?? []).map(p => <p key={p}>{p}</p>)}</div>
                : f.type === "computed" ? <p className="min-h-9 rounded-md border border-dashed bg-muted/40 px-3 py-2 text-sm">{computeValue(f, data, ctx)}{f.unit && computeValue(f, data, ctx).match(/^\d+$/) ? ` ${f.unit}` : ""}</p>
                : f.type === "table" ? <TableField f={f} value={data[f.key]} set={v => set(f.key, v)} readOnly={readOnly} />
                : f.type === "scale" ? <ScaleField f={f} value={data[f.key]} set={v => set(f.key, v)} readOnly={readOnly} />
                : <Simple f={f} value={data[f.key]} set={v => set(f.key, v)} readOnly={readOnly} />}
              {f.help && <p className="mt-1 text-xs text-muted-foreground">{f.help}</p>}
              {f.key === "level" && def.standard && (
                <div className="mt-3 space-y-2">
                  {level?.value === URGENT_LEVEL && <p role="alert" className="flex items-start gap-2 rounded-md bg-destructive/10 p-2 text-sm font-medium text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />紧急情况不等待常规审核，请立即按机构急救预案处理或拨打 120。</p>}
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-sm" aria-label="原表分级与分类干预方案">
                      <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{["分级", "分类对象", "干预方案", "复评周期"].map(h => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                      <tbody>{RISK_LEVELS.filter(l => !readOnly || !level || l.value === level.value).map(l => (
                        <tr key={l.value} aria-selected={l.value === level?.value} className={`border-t align-top ${l.value === level?.value ? "bg-primary/5" : level ? "text-muted-foreground" : ""}`}>
                          <td className="w-40 px-3 py-2 font-medium">{l.value}</td><td className="w-44 px-3 py-2">{l.target}</td>
                          <td className="px-3 py-2 leading-6">{l.requirement}</td><td className="whitespace-nowrap px-3 py-2">{l.reassess}</td>
                        </tr>))}</tbody>
                    </table>
                  </div>
                </div>)}
            </>)}
        </div>))}
    </div>
  );
}
