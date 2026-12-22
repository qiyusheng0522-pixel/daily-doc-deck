import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMyProfile } from "@/data/patients";
import { normalizeLegacy, mergeForms, type AdminRecord } from "./logic";
import type { FormDef } from "./forms";

const db = supabase as any;

export type Elder = {
  id: string; name: string; gender: string; age: number; phone: string | null; id_no: string | null; source: string; archive_no: string | null;
  cognitive_risk: string | null; community_stage: string | null; hospital_stage: string | null; ad8: number | null; mmse: number | null; moca: number | null;
  adl: number | null; iadl: number | null; scd_q9: number | null; caregiver: string | null; created_at: string;
};
const ELDER_COLS = "id,name,gender,age,phone,id_no,source,archive_no,cognitive_risk,community_stage,hospital_stage,ad8,mmse,moca,adl,iadl,scd_q9,caregiver,created_at";

export function useElders() {
  return useQuery({ queryKey: ["admin-elders"], queryFn: async () => {
    const { data, error } = await db.from("patients").select(ELDER_COLS).order("archive_no", { ascending: true }).limit(1000);
    if (error) throw error;
    return (data ?? []) as Elder[];
  } });
}
export function useElder(id?: string) {
  return useQuery({ queryKey: ["admin-elder", id], enabled: !!id, queryFn: async () => {
    const { data, error } = await db.from("patients").select(ELDER_COLS).eq("id", id).maybeSingle();
    if (error) throw error;
    return (data ?? null) as Elder | null;
  } });
}

export function useAdminRecords(filter: { formKey?: string; patientId?: string } = {}) {
  return useQuery({ queryKey: ["admin-records", filter.formKey ?? "", filter.patientId ?? ""], queryFn: async () => {
    const all: AdminRecord[] = [];
    for (let from = 0; ; from += 1000) {
      let q = db.from("admin_records").select("*").order("record_date", { ascending: false }).order("id").range(from, from + 999);
      if (filter.formKey) q = q.eq("form_key", filter.formKey);
      if (filter.patientId) q = q.eq("patient_id", filter.patientId);
      const { data, error } = await q;
      if (error) throw error;
      all.push(...((data ?? []) as AdminRecord[]).map(r => ({ ...r, data: normalizeLegacy(r.form_key, r.data) })));
      if (!data || data.length < 1000) break;
    }
    return all;
  } });
}

export function useForms() {
  return useQuery({ queryKey: ["admin-forms"], queryFn: async () => {
    const { data, error } = await db.from("admin_form_versions").select("*").order("form_key").order("version");
    if (error) throw error;
    return mergeForms(data ?? []);
  } });
}

export function useAuditLogs() {
  return useQuery({ queryKey: ["admin-logs"], queryFn: async () => {
    const { data, error } = await db.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).order("id").limit(300);
    if (error) throw error;
    return (data ?? []) as { id: string; actor: string; action: string; target: string; detail: string | null; created_at: string }[];
  } });
}

export function useActor() {
  const { data } = useMyProfile();
  return data?.full_name || "后台管理员";
}

/** 写操作日志；日志失败不阻断业务，但会在控制台留痕。 */
export async function writeLog(actor: string, action: string, target: string, detail?: string) {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  const { error } = await db.from("admin_audit_logs").insert({ actor, actor_id: data.user.id, action, target, detail: detail ?? null });
  if (error) console.warn("操作日志写入失败", error.message);
}

export function useSaveRecord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: { id?: string; patch: Partial<AdminRecord>; log: [string, string, string, string?] }) => {
      const res = r.id ? await db.from("admin_records").update(r.patch).eq("id", r.id).select("*").single() : await db.from("admin_records").insert(r.patch).select("*").single();
      if (res.error) throw res.error;
      await writeLog(...r.log);
      return res.data as AdminRecord;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-records"] }); qc.invalidateQueries({ queryKey: ["admin-logs"] }); },
  });
}
export function useDeleteRecord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: { id: string; log: [string, string, string, string?] }) => {
      const { error } = await db.from("admin_records").delete().eq("id", r.id);
      if (error) throw error;
      await writeLog(...r.log);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-records"] }); qc.invalidateQueries({ queryKey: ["admin-logs"] }); },
  });
}

export function useSaveForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (f: { def: FormDef; actor: string; action: string }) => {
      const { id, updatedAt, updatedBy, ...definition } = f.def;
      const row = { form_key: f.def.key, version: f.def.version, status: f.def.status, definition, updated_by: f.actor };
      const res = id ? await db.from("admin_form_versions").update(row).eq("id", id).select("id").single() : await db.from("admin_form_versions").insert(row).select("id").single();
      if (res.error) throw res.error;
      await writeLog(f.actor, f.action, `${f.def.name} V${f.def.version}.0`);
      return res.data.id as string;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-forms"] }); qc.invalidateQueries({ queryKey: ["admin-logs"] }); },
  });
}
export function useDeleteForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (f: { def: FormDef; actor: string }) => {
      const { error } = await db.from("admin_form_versions").delete().eq("id", f.def.id);
      if (error) throw error;
      await writeLog(f.actor, "删除草稿表单", `${f.def.name} V${f.def.version}.0`);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-forms"] }); qc.invalidateQueries({ queryKey: ["admin-logs"] }); },
  });
}

export function useCreateElder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (f: { name: string; gender: string; birth: string; age: number; phone: string; id_no: string; actor: string }) => {
      const { data, error } = await db.from("patients").insert({ name: f.name, gender: f.gender, age: f.age, phone: f.phone || null, id_no: f.id_no || null, diagnosis: "待进一步评估", source: "小市社区", community_stage: "新接收" }).select("id,archive_no,created_at").single();
      if (error) throw error;
      // 患者建档触发器已生成表1草稿；只回填本页额外采集的出生日期，不再重复插入。
      const { error: e2 } = await db.from("admin_records").update({ filled_by: f.actor,
        data: { archive_no: data.archive_no, created_date: String(data.created_at).slice(0, 10), name: f.name, gender: f.gender, birth: f.birth, ...(f.phone ? { phone: f.phone } : {}), ...(f.id_no ? { id_no: f.id_no } : {}) } })
        .eq("patient_id", data.id).eq("form_key", "t1").eq("status", "草稿").select("id").single();
      if (e2) throw new Error(`老人已建档（${data.archive_no}），但出生日期未写入基本信息表：${e2.message}`);
      await writeLog(f.actor, "新建老人档案", `${f.name} ${data.archive_no}`);
      return data.id as string;
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}

export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
