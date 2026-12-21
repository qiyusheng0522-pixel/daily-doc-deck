
ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS archive_no text;
CREATE SEQUENCE IF NOT EXISTS public.patient_archive_seq;
WITH n AS (SELECT id, row_number() OVER (ORDER BY created_at, id) rn FROM public.patients WHERE archive_no IS NULL)
UPDATE public.patients p SET archive_no = '320106-045-' || lpad(n.rn::text, 4, '0') FROM n WHERE n.id = p.id;
SELECT setval('public.patient_archive_seq', GREATEST((SELECT count(*) FROM public.patients), 1));
CREATE UNIQUE INDEX IF NOT EXISTS patients_archive_no_key ON public.patients (archive_no);

CREATE OR REPLACE FUNCTION public.assign_patient_archive_no() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.archive_no IS NULL OR NEW.archive_no = '' THEN
    NEW.archive_no := '320106-045-' || lpad(nextval('public.patient_archive_seq')::text, 4, '0');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER patients_assign_archive_no BEFORE INSERT ON public.patients FOR EACH ROW EXECUTE FUNCTION public.assign_patient_archive_no();
GRANT USAGE ON SEQUENCE public.patient_archive_seq TO authenticated, service_role;

CREATE TABLE public.admin_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_key text NOT NULL,
  form_version integer NOT NULL DEFAULT 1,
  patient_id uuid REFERENCES public.patients(id) ON DELETE CASCADE,
  org text NOT NULL DEFAULT '小市社区认知训练站',
  filled_by text NOT NULL DEFAULT '',
  record_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT '草稿' CHECK (status IN ('草稿','已提交','待审核','已确认','已退回','已更正')),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  business jsonb NOT NULL DEFAULT '{}'::jsonb,
  corrections jsonb NOT NULL DEFAULT '[]'::jsonb,
  review_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_records_patient_idx ON public.admin_records (patient_id, form_key, record_date DESC);
CREATE INDEX admin_records_form_idx ON public.admin_records (form_key, record_date DESC, id);
CREATE INDEX admin_records_status_idx ON public.admin_records (status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_records TO authenticated;
GRANT ALL ON public.admin_records TO service_role;
ALTER TABLE public.admin_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read admin records" ON public.admin_records FOR SELECT TO authenticated USING ((select public.is_program_member()));
CREATE POLICY "members add admin records" ON public.admin_records FOR INSERT TO authenticated WITH CHECK ((select public.is_program_member()));
CREATE POLICY "members edit admin records" ON public.admin_records FOR UPDATE TO authenticated USING ((select public.is_program_member())) WITH CHECK ((select public.is_program_member()));
CREATE POLICY "members delete draft admin records" ON public.admin_records FOR DELETE TO authenticated USING (status = '草稿' AND (select public.is_program_member()));

CREATE OR REPLACE FUNCTION public.guard_admin_record() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status NOT IN ('草稿','已退回') THEN
    IF (NEW.data IS DISTINCT FROM OLD.data OR NEW.record_date IS DISTINCT FROM OLD.record_date OR NEW.patient_id IS DISTINCT FROM OLD.patient_id)
       AND jsonb_array_length(NEW.corrections) <= jsonb_array_length(OLD.corrections) THEN
      RAISE EXCEPTION '记录已提交，修改内容须填写更正原因';
    END IF;
    IF NEW.status = '草稿' THEN RAISE EXCEPTION '已提交的记录不能退回为草稿'; END IF;
  END IF;
  IF jsonb_array_length(NEW.corrections) < jsonb_array_length(OLD.corrections) THEN
    RAISE EXCEPTION '更正历史不可删除';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER admin_records_guard BEFORE UPDATE ON public.admin_records FOR EACH ROW EXECUTE FUNCTION public.guard_admin_record();

CREATE TABLE public.admin_form_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_key text NOT NULL,
  version integer NOT NULL,
  status text NOT NULL DEFAULT '草稿' CHECK (status IN ('草稿','已发布','已停用')),
  definition jsonb NOT NULL,
  updated_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (form_key, version)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_form_versions TO authenticated;
GRANT ALL ON public.admin_form_versions TO service_role;
ALTER TABLE public.admin_form_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read form versions" ON public.admin_form_versions FOR SELECT TO authenticated USING ((select public.is_program_member()));
CREATE POLICY "members add form versions" ON public.admin_form_versions FOR INSERT TO authenticated WITH CHECK ((select public.is_program_member()));
CREATE POLICY "members edit form versions" ON public.admin_form_versions FOR UPDATE TO authenticated USING ((select public.is_program_member())) WITH CHECK ((select public.is_program_member()));
CREATE POLICY "members delete draft form versions" ON public.admin_form_versions FOR DELETE TO authenticated USING (status = '草稿' AND (select public.is_program_member()));

CREATE OR REPLACE FUNCTION public.guard_admin_form_version() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status <> '草稿' AND (NEW.definition IS DISTINCT FROM OLD.definition OR NEW.version <> OLD.version OR NEW.form_key <> OLD.form_key) THEN
    RAISE EXCEPTION '已发布的表单版本不可修改，请新建版本';
  END IF;
  IF OLD.status <> '草稿' AND NEW.status = '草稿' THEN RAISE EXCEPTION '已发布的版本不能改回草稿'; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER admin_form_versions_guard BEFORE UPDATE ON public.admin_form_versions FOR EACH ROW EXECUTE FUNCTION public.guard_admin_form_version();

CREATE TABLE public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor text NOT NULL DEFAULT '',
  actor_id uuid DEFAULT auth.uid(),
  action text NOT NULL,
  target text NOT NULL DEFAULT '',
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_logs_time_idx ON public.admin_audit_logs (created_at DESC, id);
GRANT SELECT, INSERT ON public.admin_audit_logs TO authenticated;
GRANT ALL ON public.admin_audit_logs TO service_role;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read audit logs" ON public.admin_audit_logs FOR SELECT TO authenticated USING ((select public.is_program_member()));
CREATE POLICY "members add audit logs" ON public.admin_audit_logs FOR INSERT TO authenticated WITH CHECK ((select public.is_program_member()) AND actor_id = (select auth.uid()));

-- 初始记录：由现有筛查、量表、训练、转诊、随访数据生成对应表单记录
INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data)
SELECT 't1', p.id, '个案管理师', p.created_at::date, '草稿',
  jsonb_strip_nulls(jsonb_build_object('archive_no', p.archive_no, 'created_date', to_char(p.created_at, 'YYYY-MM-DD'), 'name', p.name, 'gender', p.gender, 'id_no', p.id_no, 'phone', p.phone))
FROM public.patients p;

INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data)
SELECT 'consent', p.id, '个案管理师', p.created_at::date, '已提交',
  jsonb_build_object('signer_role', '本人', 'signer_name', p.name, 'relation', '本人', 'sign_date', to_char(p.created_at, 'YYYY-MM-DD'), 'staff', '个案管理师', 'sign_mode', '纸质签署件', 'withdrawn', '否')
FROM public.patients p WHERE p.ad8 IS NOT NULL;

WITH m(old_q, new_q) AS (VALUES
  ('判断力出现问题（如做决定困难、财务决定错误）', '判断力有困难'),
  ('对活动和嗜好的兴趣降低', '对业余爱好、运动的兴趣下降'),
  ('重复相同的问题、故事或陈述', '反复重复相同的事情'),
  ('学习使用工具、电器或小器具有困难', '学习如何使用工具有困难'),
  ('忘记正确的月份或年份', '忘记正确的年份和月份'),
  ('处理复杂的财务问题有困难', '处理复杂的财务问题有困难'),
  ('记不住约会时间', '记住约定的时间有困难'),
  ('每天都有思考和记忆方面的问题', '每天都有思考和／或记忆方面的问题')),
a AS (
  SELECT s.id, s.patient_id, s.total, s.assessed_by, s.created_at,
    (SELECT jsonb_object_agg(m.new_q, CASE WHEN (s.items ->> m.old_q)::numeric >= 1 THEN '是' ELSE '否' END) FROM m WHERE s.items ? m.old_q) AS answers,
    (SELECT count(*) FROM m WHERE s.items ? m.old_q) AS answered
  FROM public.scale_assessments s WHERE s.scale = 'ad8' AND jsonb_typeof(s.items) = 'object')
INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data)
SELECT 't2', a.patient_id, coalesce(a.assessed_by, '筛查人员'), a.created_at::date, '已提交',
  jsonb_strip_nulls(jsonb_build_object('screen_date', to_char(a.created_at, 'YYYY-MM-DD'), 'screener', coalesce(a.assessed_by, '筛查人员'), 'agree', '已口头告知并同意',
    'ad8', a.answers, 'refer', CASE WHEN a.total >= 2 THEN '是' ELSE '否' END,
    'refer_date', CASE WHEN a.total >= 2 THEN to_char(a.created_at, 'YYYY-MM-DD') END, 'sign', coalesce(a.assessed_by, '筛查人员')))
FROM a WHERE a.answered = 8;

INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data)
SELECT 't3', p.id, '评估医师', coalesce((SELECT max(s.created_at)::date FROM public.scale_assessments s WHERE s.patient_id = p.id AND s.scale IN ('mmse','moca','adl','iadl','scd_q9')), p.updated_at::date), '已提交',
  jsonb_build_object('assess_date', to_char(coalesce((SELECT max(s.created_at) FROM public.scale_assessments s WHERE s.patient_id = p.id AND s.scale IN ('mmse','moca','adl','iadl','scd_q9')), p.updated_at), 'YYYY-MM-DD'), 'doctor', '评估医师',
    'items', jsonb_strip_nulls(jsonb_build_object(
      '认知功能｜MMSE（总分30）', CASE WHEN p.mmse IS NOT NULL THEN jsonb_build_object('score', p.mmse::text) END,
      '认知功能｜MoCA（总分30）', CASE WHEN p.moca IS NOT NULL THEN jsonb_build_object('score', p.moca::text) END,
      '认知功能｜SCD', CASE WHEN p.scd_q9 IS NOT NULL THEN jsonb_build_object('score', p.scd_q9::text) END,
      '执行与工具性日常能力｜IADL', CASE WHEN p.iadl IS NOT NULL THEN jsonb_build_object('score', p.iadl::text) END,
      '基本日常活动能力｜ADL / Barthel指数', CASE WHEN p.adl IS NOT NULL THEN jsonb_build_object('score', p.adl::text) END)))
FROM public.patients p WHERE p.mmse IS NOT NULL OR p.moca IS NOT NULL;

INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data)
SELECT 't6', r.patient_id, coalesce(r.operator, '训练人员'), r.trained_on, '已提交',
  jsonb_strip_nulls(jsonb_build_object('time', to_char(r.trained_on, 'YYYY-MM-DD') || 'T' || coalesce(to_char(r.training_time, 'HH24:MI'), '09:00'),
    'form', CASE WHEN r.setting LIKE '%小组%' THEN '小组训练' WHEN r.setting LIKE '%居家%' THEN '居家作业指导' WHEN r.setting LIKE '%远程%' THEN '远程指导' ELSE '个别训练' END,
    'domains', jsonb_build_array(CASE r.domain WHEN '记忆' THEN '记忆力' WHEN '注意力' THEN '注意力' WHEN '执行功能' THEN '执行功能' WHEN '定向力' THEN '定向力' WHEN '视空间' THEN '视空间能力' WHEN '语言' THEN '语言能力' WHEN '计算' THEN '计算能力' WHEN '逻辑推理' THEN '逻辑与问题解决' ELSE '综合性训练' END),
    'minutes', r.duration_min, 'completion', r.completion, 'adverse', nullif(concat_ws('；', r.activity, r.feedback), ''), 'sign', coalesce(r.operator, '训练人员')))
FROM public.training_records r;

INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
SELECT 't8', r.patient_id, coalesce(r.doctor_name, '转诊经办人'), r.created_at::date, '已提交',
  jsonb_strip_nulls(jsonb_build_object('type', CASE WHEN r.direction = '上转' THEN '向上转诊（确诊）' ELSE '向下承接（接续干预）' END,
    'from_org', CASE WHEN r.direction = '上转' THEN r.to_community ELSE r.from_hospital END,
    'to_org', CASE WHEN r.direction = '上转' THEN r.from_hospital ELSE r.to_community END,
    'date', to_char(r.created_at, 'YYYY-MM-DD'), 'reason', coalesce(r.reason, '见转诊单'), 'receive_date', to_char(r.received_at, 'YYYY-MM-DD'))),
  jsonb_build_object('state', CASE WHEN r.status = '已接收' THEN '已接收' ELSE '待接收' END)
FROM public.referrals r;

INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data)
SELECT 't7', f.patient_id, '个案管理师', f.created_at::date, CASE WHEN f.status = '已完成' THEN '已提交' ELSE '草稿' END,
  jsonb_strip_nulls(jsonb_build_object('date', to_char(f.created_at, 'YYYY-MM-DD'), 'way', '电话/微信', 'adherence', f.note, 'tool_result', f.item,
    'sign', CASE WHEN f.status = '已完成' THEN '个案管理师' END))
FROM public.followups f;

INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data) VALUES
('t13', NULL, '质控人员', '2026-10-10', '已提交', '{"quarter":"2026年第3季度","check_date":"2026-10-10","checker":"质控人员","leader_sign":"站点负责人","deadline":"2026-12-31","items":{"档案完整性":{"result":"符合"},"编号与归档":{"result":"符合"},"筛查转介闭环":{"result":"符合"},"分级与方案一致":{"result":"符合"},"复评及时性":{"result":"符合"},"转诊闭环":{"result":"符合"},"训练记录规范":{"result":"不符合","measure":"补齐逐次训练记录的训练人员签名","deadline":"2026-12-15"},"照护者培训":{"result":"不符合","measure":"补开第3、4节家庭课程并登记评价","deadline":"2026-12-31"},"不良事件处置":{"result":"符合"},"隐私与安全":{"result":"符合"},"数据上报":{"result":"符合"},"费用与医保":{"result":"符合"}}}'::jsonb);
