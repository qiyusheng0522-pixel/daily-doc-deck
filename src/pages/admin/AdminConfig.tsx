import { Fragment, useState } from "react";
import { useParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AD8_QUESTIONS, TYPE_LABEL } from "@/data/admin/forms";
import { SCALES } from "@/data/scales";
import { useForms } from "@/data/admin/api";
import { PageTitle } from "./AdminLayout";
import NotFound from "../NotFound";

const CONFIGURED = [
  { name: "AD-8", desc: "认知风险初筛问卷（表2）", max: "8", rule: "每项「是」计 1 分；0—1 分认知正常，2 分以上认知异常；缺题不出最终得分", items: AD8_QUESTIONS, source: "客户表2，第4页" },
  ...SCALES.map(s => ({ name: s.name, desc: s.desc, max: String(s.max), rule: s.criteria, items: s.items.map(i => i.label), source: "《老年认知训练站评估量表》" })),
];
const RESULT_ONLY = ["跌倒风险评估量表", "营养风险筛查", "GDS / 焦虑抑郁评估", "睡眠质量与失眠评估", "视力/听力/助听器使用", "吞咽障碍筛查（合并者）", "共病诊断与现用药清单"];

function Scales() {
  const [open, setOpen] = useState<string | null>(null);
  return (<>
    <PageTitle title="量表管理" desc="历史记录绑定填写时的量表版本；未提供完整题项和阈值的量表先支持结果录入，不生成自动判定" />
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{["量表", "说明", "总分", "题目数", "计分方式", "版本", "状态", "来源", "操作"].map(h => <th key={h} className="whitespace-nowrap px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {CONFIGURED.map(s => (<Fragment key={s.name}>
            <tr className="border-t align-top">
              <td className="whitespace-nowrap px-4 py-2.5 font-medium">{s.name}</td><td className="px-4 py-2.5">{s.desc}</td><td className="px-4 py-2.5 tabular-nums">{s.max}</td><td className="px-4 py-2.5 tabular-nums">{s.items.length}</td>
              <td className="px-4 py-2.5"><Badge variant="outline" className="border-transparent bg-success/15 text-success">题项计分</Badge></td><td className="px-4 py-2.5">V1.0</td><td className="px-4 py-2.5">已发布</td><td className="px-4 py-2.5 text-muted-foreground">{s.source}</td>
              <td className="px-4 py-2.5"><Button variant="link" className="h-auto p-0" aria-expanded={open === s.name} onClick={() => setOpen(open === s.name ? null : s.name)}>{open === s.name ? "收起" : "预览题目"}</Button></td>
            </tr>
            {open === s.name && <tr key={`${s.name}-d`} className="border-t bg-muted/30"><td colSpan={9} className="px-6 py-4"><p className="mb-2 text-sm"><span className="text-muted-foreground">判定区间：</span>{s.rule}</p><ol className="grid list-inside list-decimal gap-x-8 gap-y-1 text-sm md:grid-cols-2">{s.items.map(i => <li key={i}>{i}</li>)}</ol></td></tr>}
          </Fragment>))}
          {RESULT_ONLY.map(n => (
            <tr key={n} className="border-t"><td className="px-4 py-2.5 font-medium">{n}</td><td className="px-4 py-2.5">表3 综合评估项目</td><td className="px-4 py-2.5 text-muted-foreground">待确认</td><td className="px-4 py-2.5 text-muted-foreground">待确认</td>
              <td className="px-4 py-2.5"><Badge variant="outline" className="border-transparent bg-warning/15 text-warning">仅结果录入</Badge></td><td className="px-4 py-2.5">—</td><td className="px-4 py-2.5">待客户提供题项与评分标准</td><td className="px-4 py-2.5 text-muted-foreground">客户表3，第5页</td><td className="px-4 py-2.5 text-muted-foreground">—</td></tr>))}
        </tbody>
      </table>
    </div>
  </>);
}

function Dict() {
  const forms = useForms();
  const rows = (forms.data ?? []).filter(f => f.status !== "草稿").flatMap(f => f.fields.flatMap(x => [x, ...(x.columns ?? [])]).filter(x => x.options?.length && x.type !== "scale").map(x => ({ f, x })));
  return (<>
    <PageTitle title="数据字典" desc="各表单使用的选项取值，逐项来自客户原表；调整选项请在表单管理中新建版本" />
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{["所属表单", "字典项", "控件", "取值"].map(h => <th key={h} className="whitespace-nowrap px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map(({ f, x }, i) => (
          <tr key={`${f.key}-${f.version}-${x.key}-${i}`} className="border-t align-top"><td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{f.code} {f.name} V{f.version}.0</td><td className="whitespace-nowrap px-4 py-2.5 font-medium">{x.label}</td><td className="whitespace-nowrap px-4 py-2.5">{TYPE_LABEL[x.type]}</td>
            <td className="px-4 py-2.5"><div className="flex flex-wrap gap-1.5">{x.options!.map(o => <Badge key={o} variant="secondary" className="font-normal">{o}</Badge>)}</div></td></tr>))}
          {!rows.length && <tr><td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">正在加载…</td></tr>}</tbody>
      </table>
    </div>
  </>);
}

export default function AdminConfig() {
  const { section } = useParams();
  if (section === "scales") return <Scales />;
  if (section === "dict") return <Dict />;
  return <NotFound />;
}
