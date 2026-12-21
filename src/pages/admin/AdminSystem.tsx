import { useParams, useSearchParams } from "react-router-dom";
import { Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ORGS, ROLES } from "@/data/admin/forms";
import { useAuditLogs } from "@/data/admin/api";
import { useMyProfile, useMyRoles } from "@/data/patients";
import { PageTitle } from "./AdminLayout";
import NotFound from "../NotFound";

const MENUS = ["综合工作台", "老人管理", "业务管理", "质量管理", "系统配置", "系统管理"];
const ROLE_LABEL: Record<string, string> = { doctor: "医生", nurse: "评估师", community: "社区训练站", patient: "家庭" };
const th = "whitespace-nowrap px-4 py-2.5 font-medium";
const Table = ({ head, children }: { head: string[]; children: React.ReactNode }) => (
  <div className="overflow-x-auto rounded-lg border bg-card"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{head.map(h => <th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>);

function Logs() {
  const [sp, setSp] = useSearchParams();
  const logs = useAuditLogs();
  const q = sp.get("q") ?? "";
  const rows = (logs.data ?? []).filter(l => !q || [l.actor, l.action, l.target, l.detail].some(v => v?.includes(q)));
  return (<>
    <PageTitle title="操作日志" desc="新增、提交、审核、更正、打印、导出及查看敏感信息均留痕；日志只增不改" />
    <div className="mb-4 w-64"><label htmlFor="lg-q" className="mb-1 block text-xs text-muted-foreground">人员 / 操作 / 对象</label><Input id="lg-q" value={q} onChange={e => setSp(e.target.value ? { q: e.target.value } : {}, { replace: true })} placeholder="输入关键词" /></div>
    <Table head={["时间", "人员", "操作", "对象", "说明"]}>
      {rows.map(l => <tr key={l.id} className="border-t"><td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground">{new Date(l.created_at).toLocaleString("zh-CN", { hour12: false })}</td><td className="whitespace-nowrap px-4 py-2.5">{l.actor}</td><td className="whitespace-nowrap px-4 py-2.5 font-medium">{l.action}</td><td className="px-4 py-2.5">{l.target}</td><td className="px-4 py-2.5 text-muted-foreground">{l.detail ?? "—"}</td></tr>)}
      {!rows.length && <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">{logs.isLoading ? "正在加载…" : logs.isError ? "日志读取失败" : "还没有操作记录"}</td></tr>}
    </Table>
    <p className="mt-2 text-xs text-muted-foreground">显示最近 300 条</p>
  </>);
}

function Users() {
  const profile = useMyProfile();
  const roles = useMyRoles();
  return (<>
    <PageTitle title="用户" desc="当前仅显示本人账号；新增账号、分配机构与角色的功能待客户确认角色与机构权限后开通" />
    <Table head={["姓名", "科室 / 机构", "联系电话", "系统职务", "状态"]}>
      <tr className="border-t"><td className="px-4 py-2.5 font-medium">{profile.data?.full_name ?? "—"}</td><td className="px-4 py-2.5">{profile.data?.department ?? "—"}</td><td className="px-4 py-2.5 tabular-nums">{profile.data?.phone ? `${profile.data.phone.slice(0, 3)}****${profile.data.phone.slice(-4)}` : "未填写"}</td>
        <td className="px-4 py-2.5"><div className="flex flex-wrap gap-1.5">{(roles.data ?? []).map(r => <Badge key={r} variant="secondary">{ROLE_LABEL[r] ?? r}</Badge>)}</div></td><td className="px-4 py-2.5">启用</td></tr>
    </Table>
  </>);
}

export default function AdminSystem() {
  const { section } = useParams();
  if (section === "logs") return <Logs />;
  if (section === "users") return <Users />;
  if (section === "orgs") return (<>
    <PageTitle title="机构" desc="档案编号中的 3 位机构代码取自此处；首期试点为小市社区认知训练站" />
    <Table head={["机构代码", "机构名称", "类型", "行政区划", "上级指导中心", "状态"]}>{ORGS.map(o => <tr key={o.code} className="border-t"><td className="px-4 py-2.5 tabular-nums">{o.code}</td><td className="px-4 py-2.5 font-medium">{o.name}</td><td className="px-4 py-2.5">{o.type}</td><td className="px-4 py-2.5">{o.region}</td><td className="px-4 py-2.5">{o.parent}</td><td className="px-4 py-2.5">启用</td></tr>)}</Table>
  </>);
  if (section === "roles") return (<>
    <PageTitle title="角色权限" desc="角色、数据范围与操作为需求文档中的建议方案，待客户确认后按角色启用菜单、操作及数据范围控制" />
    <Table head={["角色", "数据范围", "操作", ...MENUS]}>{ROLES.map(r => <tr key={r.name} className="border-t"><td className="whitespace-nowrap px-4 py-2.5 font-medium">{r.name}</td><td className="whitespace-nowrap px-4 py-2.5">{r.scope}</td><td className="px-4 py-2.5 text-muted-foreground">{r.ops}</td>{MENUS.map(m => <td key={m} className="px-4 py-2.5 text-center">{r.menus.includes(m) ? <Check className="mx-auto h-4 w-4 text-success" aria-label="可访问" /> : <span className="text-muted-foreground">—</span>}</td>)}</tr>)}</Table>
  </>);
  return <NotFound />;
}
