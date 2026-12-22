import { useParams } from "react-router-dom";
import { BIZ_MENUS, STANDARD_FORMS } from "@/data/admin/forms";
import FormUpdateHint from "@/components/admin/FormUpdateHint";
import RecordList from "@/components/admin/RecordList";
import { PageTitle } from "./AdminLayout";
import NotFound from "../NotFound";

const ADD: Record<string, string> = { t2: "新增筛查", t3: "新增评估", t5: "制定方案", t6: "新增训练记录", t8: "发起转诊", t11: "新增事件" };

export default function AdminRecords() {
  const { formKey = "" } = useParams();
  const menu = BIZ_MENUS.find(m => m.key === formKey);
  const def = STANDARD_FORMS.find(f => f.key === formKey);
  if (!menu || !def) return <NotFound />;
  return (<>
    <PageTitle title={menu.label} annotation={<FormUpdateHint def={def} />} />
    <RecordList key={formKey} formKey={formKey} addLabel={ADD[formKey] ?? "新增记录"} />
  </>);
}
