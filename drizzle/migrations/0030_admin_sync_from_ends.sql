
CREATE OR REPLACE FUNCTION public.guard_admin_record() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- 各端同步：同一天的评估汇总进同一份记录、转诊接收回写，由系统触发器完成
  IF current_setting('app.admin_sync', true) = '1' THEN NEW.updated_at := now(); RETURN NEW; END IF;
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

CREATE INDEX IF NOT EXISTS admin_records_source_idx ON public.admin_records ((business->>'source_id')) WHERE business ? 'source_id';

-- 表3 固定行：各端量表 → 原表项目
CREATE OR REPLACE FUNCTION public.admin_t3_row(_scale text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _scale
    WHEN 'mmse' THEN '认知功能｜MMSE（总分30）' WHEN 'moca' THEN '认知功能｜MoCA（总分30）' WHEN 'scd_q9' THEN '认知功能｜SCD-Q9'
    WHEN 'iadl' THEN '执行与工具性日常能力｜IADL' WHEN 'adl' THEN '基本日常活动能力｜ADL / Barthel指数'
    WHEN 'self_fall' THEN '跌倒风险｜跌倒风险评估量表' WHEN 'self_nutrition' THEN '营养风险｜营养风险筛查'
    WHEN 'self_anxiety' THEN '情绪状态｜GDS / 焦虑抑郁评估' WHEN 'self_depression' THEN '情绪状态｜GDS / 焦虑抑郁评估'
    WHEN 'self_sleep' THEN '睡眠状况｜睡眠质量与失眠评估' END $$;

-- 一位老人某一天的各端量表结果，汇总成表3 的“评估项目”；每个量表取当天最新一次
CREATE OR REPLACE FUNCTION public.admin_t3_items(_patient uuid, _day date) RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  WITH latest AS (
    SELECT DISTINCT ON (s.scale) s.scale, s.total, s.assessed_by FROM public.scale_assessments s
    WHERE s.patient_id = _patient AND s.created_at::date = _day AND public.admin_t3_row(s.scale) IS NOT NULL
    ORDER BY s.scale, s.created_at DESC),
  r AS (
    SELECT public.admin_t3_row(scale) AS row_name,
      string_agg(CASE scale WHEN 'self_anxiety' THEN '焦虑 SAS ' WHEN 'self_depression' THEN '抑郁 SDS ' ELSE '' END || total::text, '；' ORDER BY scale) AS score,
      string_agg(DISTINCT CASE scale WHEN 'self_fall' THEN 'Morse 自评' WHEN 'self_nutrition' THEN 'MNA 自评' WHEN 'self_sleep' THEN 'PSQI 自评'
        WHEN 'self_anxiety' THEN 'SAS/SDS 自评' WHEN 'self_depression' THEN 'SAS/SDS 自评' END, '；') AS judge
    FROM latest GROUP BY 1)
  SELECT coalesce(jsonb_object_agg(row_name, jsonb_strip_nulls(jsonb_build_object('score', score, 'judge', judge))), '{}'::jsonb) FROM r $$;

CREATE OR REPLACE FUNCTION public.admin_sync_scale() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE answers jsonb; n int; day date := NEW.created_at::date; rid uuid; who text := replace(coalesce(NEW.assessed_by, ''), ' · 示例', '');
BEGIN
  IF NEW.scale = 'ad8' AND jsonb_typeof(NEW.items) = 'object' THEN
    SELECT jsonb_object_agg(m.new_q, CASE WHEN (NEW.items ->> m.old_q)::numeric >= 1 THEN '是' ELSE '否' END), count(*) INTO answers, n
    FROM (VALUES
      ('判断力出现问题（如做决定困难、财务决定错误）', '判断力有困难'), ('对活动和嗜好的兴趣降低', '对业余爱好、运动的兴趣下降'),
      ('重复相同的问题、故事或陈述', '反复重复相同的事情'), ('学习使用工具、电器或小器具有困难', '学习如何使用工具有困难'),
      ('忘记正确的月份或年份', '忘记正确的年份和月份'), ('处理复杂的财务问题有困难', '处理复杂的财务问题有困难'),
      ('记不住约会时间', '记住约定的时间有困难'), ('每天都有思考和记忆方面的问题', '每天都有思考和／或记忆方面的问题')) AS m(old_q, new_q)
    WHERE NEW.items ? m.old_q;
    IF n = 8 THEN
      INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
      VALUES ('t2', NEW.patient_id, coalesce(nullif(who, ''), '筛查人员'), day, '已提交',
        jsonb_strip_nulls(jsonb_build_object('screen_date', to_char(day, 'YYYY-MM-DD'), 'screener', coalesce(nullif(who, ''), '筛查人员'), 'agree', '已口头告知并同意', 'ad8', answers,
          'refer', CASE WHEN NEW.total >= 2 THEN '是' ELSE '否' END, 'refer_date', CASE WHEN NEW.total >= 2 THEN to_char(day, 'YYYY-MM-DD') END, 'sign', coalesce(nullif(who, ''), '筛查人员'))),
        jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text));
    END IF;
  ELSIF public.admin_t3_row(NEW.scale) IS NOT NULL THEN
    SELECT id INTO rid FROM public.admin_records WHERE form_key = 't3' AND patient_id = NEW.patient_id AND record_date = day AND business->>'source' = '各端同步' ORDER BY created_at DESC LIMIT 1;
    IF rid IS NULL THEN
      INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
      VALUES ('t3', NEW.patient_id, '评估医师', day, '已提交',
        jsonb_build_object('assess_date', to_char(day, 'YYYY-MM-DD'), 'doctor', '评估医师', 'items', public.admin_t3_items(NEW.patient_id, day)),
        jsonb_build_object('source', '各端同步'));
    ELSE
      PERFORM set_config('app.admin_sync', '1', true);
      UPDATE public.admin_records SET data = jsonb_set(data, '{items}', coalesce(data->'items', '{}'::jsonb) || public.admin_t3_items(NEW.patient_id, day)) WHERE id = rid;
      PERFORM set_config('app.admin_sync', '', true);
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER scale_assessments_admin_sync AFTER INSERT ON public.scale_assessments FOR EACH ROW EXECUTE FUNCTION public.admin_sync_scale();

CREATE OR REPLACE FUNCTION public.admin_sync_training() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who text := coalesce(nullif(replace(coalesce(NEW.operator, ''), ' · 示例', ''), ''), '训练人员');
BEGIN
  INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
  VALUES ('t6', NEW.patient_id, who, NEW.trained_on, '已提交',
    jsonb_strip_nulls(jsonb_build_object('time', to_char(NEW.trained_on, 'YYYY-MM-DD') || 'T' || coalesce(to_char(NEW.training_time, 'HH24:MI'), '09:00'),
      'form', CASE WHEN NEW.setting LIKE '%小组%' THEN '小组训练' WHEN NEW.setting LIKE '%居家%' OR NEW.setting LIKE '%家庭%' THEN '居家作业指导' WHEN NEW.setting LIKE '%远程%' THEN '远程指导' ELSE '个别训练' END,
      'domains', jsonb_build_array(CASE WHEN NEW.domain LIKE '记忆%' THEN '记忆力' WHEN NEW.domain LIKE '注意%' THEN '注意力' WHEN NEW.domain LIKE '执行%' THEN '执行功能' WHEN NEW.domain LIKE '定向%' THEN '定向力'
        WHEN NEW.domain LIKE '视空间%' THEN '视空间能力' WHEN NEW.domain LIKE '语言%' THEN '语言能力' WHEN NEW.domain LIKE '计算%' THEN '计算能力' WHEN NEW.domain LIKE '逻辑%' THEN '逻辑与问题解决' WHEN NEW.domain LIKE '%精细%' THEN '手指精细运动' ELSE '综合性训练' END),
      'minutes', NEW.duration_min, 'minutes_reason', CASE WHEN NEW.duration_min < 20 OR NEW.duration_min > 30 THEN '按各端训练记录的实际时长登记' END,
      'completion', NEW.completion, 'adverse', nullif(concat_ws('；', NEW.activity, NEW.feedback), ''), 'sign', who)),
    jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text));
  RETURN NEW;
END $$;
CREATE TRIGGER training_records_admin_sync AFTER INSERT ON public.training_records FOR EACH ROW EXECUTE FUNCTION public.admin_sync_training();

CREATE OR REPLACE FUNCTION public.admin_sync_referral() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
    VALUES ('t8', NEW.patient_id, coalesce(nullif(NEW.doctor_name, ''), '转诊经办人'), NEW.created_at::date, '已提交',
      jsonb_strip_nulls(jsonb_build_object('type', CASE WHEN NEW.direction = '上转' THEN '向上转诊（确诊）' ELSE '向下承接（接续干预）' END,
        'from_org', CASE WHEN NEW.direction = '上转' THEN NEW.to_community ELSE NEW.from_hospital END,
        'to_org', CASE WHEN NEW.direction = '上转' THEN NEW.from_hospital ELSE NEW.to_community END,
        'date', to_char(NEW.created_at, 'YYYY-MM-DD'), 'reason', coalesce(nullif(NEW.reason, ''), '见转诊单'), 'receive_date', to_char(NEW.received_at, 'YYYY-MM-DD'))),
      jsonb_build_object('state', CASE WHEN NEW.status = '已接收' THEN '已接收' ELSE '待接收' END, 'source', '各端同步', 'source_id', NEW.id::text));
  ELSIF NEW.status = '已接收' AND OLD.status IS DISTINCT FROM '已接收' THEN
    SELECT id INTO rid FROM public.admin_records WHERE form_key = 't8' AND business->>'source_id' = NEW.id::text LIMIT 1;
    IF rid IS NULL THEN
      SELECT id INTO rid FROM public.admin_records WHERE form_key = 't8' AND patient_id = NEW.patient_id AND data->>'date' = to_char(NEW.created_at, 'YYYY-MM-DD')
        AND data->>'type' = CASE WHEN NEW.direction = '上转' THEN '向上转诊（确诊）' ELSE '向下承接（接续干预）' END AND coalesce(business->>'state', '待接收') = '待接收' ORDER BY created_at LIMIT 1;
    END IF;
    IF rid IS NOT NULL THEN
      PERFORM set_config('app.admin_sync', '1', true);
      UPDATE public.admin_records SET data = data || jsonb_build_object('receive_date', to_char(coalesce(NEW.received_at, now()), 'YYYY-MM-DD')), business = business || jsonb_build_object('state', '已接收') WHERE id = rid;
      PERFORM set_config('app.admin_sync', '', true);
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER referrals_admin_sync AFTER INSERT OR UPDATE OF status ON public.referrals FOR EACH ROW EXECUTE FUNCTION public.admin_sync_referral();

CREATE OR REPLACE FUNCTION public.admin_sync_followup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- 各端随访不记录随访方式，生成草稿，由后台补填方式后提交
  INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
  VALUES ('t7', NEW.patient_id, '个案管理师', NEW.created_at::date, '草稿',
    jsonb_strip_nulls(jsonb_build_object('date', to_char(NEW.created_at, 'YYYY-MM-DD'), 'tool_result', NEW.item, 'adherence', NEW.note)),
    jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text));
  RETURN NEW;
END $$;
CREATE TRIGGER followups_admin_sync AFTER INSERT ON public.followups FOR EACH ROW EXECUTE FUNCTION public.admin_sync_followup();

CREATE OR REPLACE FUNCTION public.admin_t10_data(c public.family_task_checkins) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('date', to_char(c.recorded_on, 'YYYY-MM-DD'), 'content', c.title, 'actual', CASE WHEN c.duration_min IS NOT NULL THEN c.duration_min || ' 分钟' END,
    'completion', '完成', 'guide', CASE WHEN c.recorded_by LIKE '%家属%' THEN c.recorded_by END, 'feedback', c.note)) $$;
CREATE OR REPLACE FUNCTION public.admin_sync_checkin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
  VALUES ('t10', NEW.patient_id, NEW.recorded_by, NEW.recorded_on, '已提交', public.admin_t10_data(NEW), jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text));
  RETURN NEW;
END $$;
CREATE TRIGGER family_task_checkins_admin_sync AFTER INSERT ON public.family_task_checkins FOR EACH ROW EXECUTE FUNCTION public.admin_sync_checkin();

-- 表5：医生确认方案后生成已确认记录；低/中/高风险按原表分级名称对应绿色/黄色/红色
CREATE OR REPLACE FUNCTION public.admin_t5_level(_risk text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _risk LIKE '低%' THEN '绿色（低风险）' WHEN _risk LIKE '中%' THEN '黄色（中风险/可转诊）' WHEN _risk LIKE '高%' THEN '红色（高风险/需转诊）' END $$;
CREATE OR REPLACE FUNCTION public.admin_t5_insert(t public.treatment_plans) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who text := coalesce(nullif(replace(coalesce(t.confirmed_by, ''), ' · 示例', ''), ''), '评估医生'); lvl text := public.admin_t5_level(t.risk);
BEGIN
  IF EXISTS (SELECT 1 FROM public.admin_records WHERE form_key = 't5' AND business->>'source_id' = t.id::text) THEN RETURN; END IF;
  INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business, reviewed_by, reviewed_at)
  VALUES ('t5', t.patient_id, who, t.created_at::date, CASE WHEN lvl IS NULL THEN '草稿' ELSE '已确认' END,
    jsonb_strip_nulls(jsonb_build_object('level', lvl, 'plan', coalesce(nullif(t.plan->>'summary', ''), '见各端已确认的干预方案'), 'owner', who, 'made_date', to_char(t.created_at, 'YYYY-MM-DD'),
      'plan_version', to_char(t.created_at, 'YYYY-MM-DD HH24:MI'), 'adjusted', '否')),
    jsonb_build_object('source', '各端同步', 'source_id', t.id::text), CASE WHEN lvl IS NOT NULL THEN who END, CASE WHEN lvl IS NOT NULL THEN t.confirmed_at END);
END $$;
CREATE OR REPLACE FUNCTION public.admin_sync_plan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.confirmed_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.confirmed_at IS NULL) THEN PERFORM public.admin_t5_insert(NEW); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER treatment_plans_admin_sync AFTER INSERT OR UPDATE OF confirmed_at ON public.treatment_plans FOR EACH ROW EXECUTE FUNCTION public.admin_sync_plan();

CREATE OR REPLACE FUNCTION public.admin_sync_patient() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
  VALUES ('t1', NEW.id, '个案管理师', NEW.created_at::date, '草稿',
    jsonb_strip_nulls(jsonb_build_object('archive_no', NEW.archive_no, 'created_date', to_char(NEW.created_at, 'YYYY-MM-DD'), 'name', NEW.name, 'gender', NEW.gender, 'id_no', NEW.id_no, 'phone', NEW.phone)),
    jsonb_build_object('source', '各端同步'));
  RETURN NEW;
END $$;
CREATE TRIGGER patients_admin_sync AFTER INSERT ON public.patients FOR EACH ROW EXECUTE FUNCTION public.admin_sync_patient();

REVOKE EXECUTE ON FUNCTION public.admin_sync_scale(), public.admin_sync_training(), public.admin_sync_referral(), public.admin_sync_followup(), public.admin_sync_checkin(),
  public.admin_sync_plan(), public.admin_sync_patient(), public.admin_t5_insert(public.treatment_plans) FROM PUBLIC, anon, authenticated;

-- 补入已有数据
SELECT set_config('app.admin_sync', '1', true);
-- 已有表3 记录补上家庭端自评结果（取每位老人最近一次自评）
UPDATE public.admin_records r SET data = jsonb_set(r.data, '{items}', coalesce(r.data->'items', '{}'::jsonb) || x.items)
FROM (SELECT d.patient_id, public.admin_t3_items(d.patient_id, d.day) AS items
      FROM (SELECT patient_id, max(created_at::date) AS day FROM public.scale_assessments WHERE scale LIKE 'self\_%' GROUP BY 1) d) x
WHERE r.form_key = 't3' AND r.patient_id = x.patient_id
  AND r.id = (SELECT id FROM public.admin_records r2 WHERE r2.form_key = 't3' AND r2.patient_id = x.patient_id ORDER BY r2.record_date DESC, r2.created_at DESC LIMIT 1);
SELECT set_config('app.admin_sync', '', true);

SELECT public.admin_t5_insert(t) FROM public.treatment_plans t WHERE t.confirmed_at IS NOT NULL ORDER BY t.created_at;

INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
SELECT 't10', c.patient_id, c.recorded_by, c.recorded_on, '已提交', public.admin_t10_data(c), jsonb_build_object('source', '各端同步', 'source_id', c.id::text)
FROM public.family_task_checkins c;
