import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Activity, ChevronDown, ClipboardCheck, FolderCog, LayoutDashboard, ListChecks, Settings, Users } from "lucide-react";
import { BIZ_MENUS } from "@/data/admin/forms";
import { useActor } from "@/data/admin/api";

const MENU = [
  { label: "综合工作台", icon: LayoutDashboard, to: "/admin" },
  { label: "老人管理", icon: Users, to: "/admin/elders" },
  { label: "业务管理", icon: ListChecks, base: "/admin/biz", children: BIZ_MENUS.map(m => ({ label: m.label, to: `/admin/biz/${m.key}` })) },
  { label: "质量管理", icon: ClipboardCheck, base: "/admin/quality", children: [{ label: "档案完整性", to: "/admin/quality/completeness" }, { label: "季度质量核查", to: "/admin/quality/quarterly" }, { label: "整改记录", to: "/admin/quality/rectify" }] },
  { label: "系统配置", icon: FolderCog, base: "/admin/config", children: [{ label: "表单管理", to: "/admin/config/forms" }, { label: "量表管理", to: "/admin/config/scales" }, { label: "数据字典", to: "/admin/config/dict" }] },
  { label: "系统管理", icon: Settings, base: "/admin/system", children: [{ label: "机构", to: "/admin/system/orgs" }, { label: "用户", to: "/admin/system/users" }, { label: "角色权限", to: "/admin/system/roles" }, { label: "操作日志", to: "/admin/system/logs" }] },
];
const item = "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors";

export default function AdminLayout() {
  const { pathname } = useLocation();
  const actor = useActor();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="flex min-h-screen bg-muted/40">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r bg-sidebar">
        <Link to="/admin" className="flex items-center gap-2.5 border-b px-4 py-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-primary text-primary-foreground"><Activity className="h-5 w-5" /></span>
          <span className="leading-tight"><span className="block text-sm font-semibold">认知训练站管理后台</span><span className="block text-xs text-muted-foreground">V1.0 · 标准表单与档案</span></span>
        </Link>
        <nav aria-label="后台菜单" className="flex-1 space-y-1 overflow-y-auto p-3">
          {MENU.map(m => {
            if (!m.children) return <NavLink key={m.label} to={m.to!} end={m.to === "/admin"} className={({ isActive }) => `${item} ${isActive ? "bg-primary text-primary-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent"}`}><m.icon className="h-4 w-4" />{m.label}</NavLink>;
            const active = pathname.startsWith(m.base!);
            const expanded = open[m.label] ?? active;
            return (
              <div key={m.label}>
                <button type="button" aria-expanded={expanded} onClick={() => setOpen(o => ({ ...o, [m.label]: !expanded }))} className={`${item} w-full ${active ? "font-semibold text-primary" : "text-sidebar-foreground"} hover:bg-sidebar-accent`}>
                  <m.icon className="h-4 w-4" />{m.label}<ChevronDown className={`ml-auto h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} /></button>
                {expanded && <div className="ml-4 mt-1 space-y-0.5 border-l pl-2">{m.children.map(c => (
                  <NavLink key={c.to} to={c.to} className={({ isActive }) => `block rounded-md px-3 py-1.5 text-sm ${isActive ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"}`}>{c.label}</NavLink>))}</div>}
              </div>);
          })}
        </nav>
        <Link to="/" className="border-t px-4 py-3 text-xs text-muted-foreground hover:text-foreground">← 返回工作入口</Link>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b bg-background/95 px-6 backdrop-blur">
          <span className="text-sm text-muted-foreground">小市社区认知训练站</span>
          <span className="flex items-center gap-2 text-sm"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">{actor.slice(0, 1)}</span>{actor}</span>
        </header>
        <main className="min-w-0 flex-1 p-6"><Outlet /></main>
      </div>
    </div>
  );
}

export function PageTitle({ title, desc, annotation, children }: { title: string; desc?: string; annotation?: React.ReactNode; children?: React.ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="flex items-center gap-2 text-xl font-semibold">{title}{annotation}</h1>{desc && <p className="mt-1 text-sm text-muted-foreground">{desc}</p>}</div>{children}</div>;
}
