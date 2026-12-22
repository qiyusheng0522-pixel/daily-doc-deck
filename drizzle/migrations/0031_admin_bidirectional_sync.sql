-- 各端与后台双向同步：后台仅将已生效记录回写，草稿不进入业务流程。
-- 回写期间设置 app.admin_sync，阻断各端触发器再次生成后台记录。

CREATE OR REPLACE FUNCTION public.admin_sync_scale() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE day date := NEW.created_at::date; rid uuid; actor text := coalesce(NEW.assessed_by, '评估医生');
BEGIN
  IF current_setting('app.admin_sync', true) = '1' THEN RETURN NEW; END IF;
  PERFORM set_config('app.admin_sync', '1', true);
  IF NEW.scale = 'ad8' THEN
    WITH m(old_q, new_q) AS (VALUES
      ('判断力出现问题（如做决定困难、财务决定错误）', '判断力有困难'),
      ('对活动和嗜好的兴趣降低', '对业余爱好、运动的兴趣下降'),
      ('重复相同的问题、故事或陈述', '反复重复相同的事情'),
      ('学习使用工具、电器或小器具有困难', '学习如何使用工具有困难'),
      ('忘记正确的月份或年份', '忘记正确的年份和月份'),
      ('处理复杂的财务问题有困难', '处理复杂的财务问题有困难'),
      ('记不住约会时间', '记住约定的时间有困难'),
      ('每天都有思考和记忆方面的问题', '每天都有思考和／或记忆方面的问题')),
    a AS (SELECT jsonb_object_agg(m.new_q, CASE WHEN (NEW.items ->> m.old_q)::numeric >= 1 THEN '是' ELSE '否' END) AS answers, count(*) AS answered FROM m WHERE NEW.items ? m.old_q)
    INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
    SELECT 't2', NEW.patient_id, actor, day, '已提交', jsonb_strip_nulls(jsonb_build_object('screen_date', day, 'screener', actor, 'agree', '已口头告知并同意', 'ad8', a.answers, 'refer', CASE WHEN NEW.total >= 2 THEN '是' ELSE '否' END, 'refer_date', CASE WHEN NEW.total >= 2 THEN day END, 'sign', actor)), jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text)
    FROM a WHERE a.answered = 8;
  ELSIF NEW.scale IN ('mmse','moca','scd_q9','iadl','adl') OR NEW.scale LIKE 'self_%' THEN
    SELECT id INTO rid FROM public.admin_records WHERE form_key = 't3' AND patient_id = NEW.patient_id AND record_date = day AND business->>'source' = '各端同步' ORDER BY created_at DESC LIMIT 1;
    IF rid IS NULL THEN
      INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
      VALUES ('t3', NEW.patient_id, actor, day, '已提交', jsonb_build_object('assess_date', day, 'doctor', actor, 'items', public.admin_t3_items(NEW.patient_id, day)), jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text));
    ELSE
      UPDATE public.admin_records SET data = jsonb_set(data, '{items}', coalesce(data->'items', '{}'::jsonb) || public.admin_t3_items(NEW.patient_id, day)) WHERE id = rid;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_training() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('app.admin_sync', true) = '1' THEN RETURN NEW; END IF;
  PERFORM set_config('app.admin_sync', '1', true);
  INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
  VALUES ('t6', NEW.patient_id, coalesce(NEW.operator, '训练人员'), NEW.trained_on, '已提交',
    jsonb_strip_nulls(jsonb_build_object('time', to_char(NEW.trained_on, 'YYYY-MM-DD') || 'T' || coalesce(to_char(NEW.training_time, 'HH24:MI'), '09:00'),
      'form', CASE WHEN NEW.setting LIKE '%小组%' THEN '小组训练' WHEN NEW.setting LIKE '%居家%' THEN '居家作业指导' WHEN NEW.setting LIKE '%远程%' THEN '远程指导' ELSE '个别训练' END,
      'domains', jsonb_build_array(CASE NEW.domain WHEN '记忆' THEN '记忆力' WHEN '注意力' THEN '注意力' WHEN '执行功能' THEN '执行功能' WHEN '定向力' THEN '定向力' WHEN '视空间' THEN '视空间能力' WHEN '语言' THEN '语言能力' WHEN '计算' THEN '计算能力' WHEN '逻辑推理' THEN '逻辑与问题解决' ELSE '综合性训练' END),
      'minutes', NEW.duration_min, 'completion', NEW.completion, 'adverse', nullif(concat_ws('；', NEW.activity, NEW.feedback), ''), 'sign', coalesce(NEW.operator, '训练人员'))),
    jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text));
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_referral() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid;
BEGIN
  IF current_setting('app.admin_sync', true) = '1' THEN RETURN NEW; END IF;
  PERFORM set_config('app.admin_sync', '1', true);
  SELECT id INTO rid FROM public.admin_records WHERE form_key = 't8' AND business->>'source_id' = NEW.id::text LIMIT 1;
  IF rid IS NULL THEN
    SELECT id INTO rid FROM public.admin_records WHERE form_key = 't8' AND patient_id = NEW.patient_id AND data->>'date' = to_char(NEW.created_at, 'YYYY-MM-DD')
      AND data->>'from_org' = CASE WHEN NEW.direction = '上转' THEN NEW.from_hospital ELSE NEW.from_hospital END
      AND data->>'to_org' = CASE WHEN NEW.direction = '上转' THEN NEW.to_community ELSE NEW.to_community END LIMIT 1;
  END IF;
  IF rid IS NULL THEN
    INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
    VALUES ('t8', NEW.patient_id, coalesce(NEW.doctor_name, '转诊经办人'), NEW.created_at::date, '已提交',
      jsonb_strip_nulls(jsonb_build_object('type', CASE WHEN NEW.direction = '上转' THEN '向上转诊（确诊）' ELSE '向下承接（接续干预）' END,
        'from_org', NEW.from_hospital, 'to_org', NEW.to_community,
        'date', to_char(NEW.created_at, 'YYYY-MM-DD'), 'reason', coalesce(NEW.reason, '见转诊单'), 'receive_date', to_char(NEW.received_at, 'YYYY-MM-DD'), 'conclusion', NEW.feedback, 'arrangement', NEW.approval_note)),
      jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text, 'state', CASE WHEN NEW.status = '已接收' THEN '已接收' ELSE '待接收' END));
  ELSE
    UPDATE public.admin_records SET data = data || jsonb_build_object('from_org', NEW.from_hospital, 'to_org', NEW.to_community, 'receive_date', to_char(coalesce(NEW.received_at, now()), 'YYYY-MM-DD')), business = business || jsonb_build_object('state', CASE WHEN NEW.status = '已接收' THEN '已接收' ELSE '待接收' END) WHERE id = rid;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_followup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('app.admin_sync', true) = '1' THEN RETURN NEW; END IF;
  PERFORM set_config('app.admin_sync', '1', true);
  INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
  VALUES ('t7', NEW.patient_id, '个案管理师', NEW.created_at::date, '草稿',
    jsonb_strip_nulls(jsonb_build_object('date', to_char(NEW.created_at, 'YYYY-MM-DD'), 'adherence', NEW.note, 'tool_result', NEW.item, 'sign', CASE WHEN NEW.status = '已完成' THEN '个案管理师' END)),
    jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text));
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_checkin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('app.admin_sync', true) = '1' THEN RETURN NEW; END IF;
  PERFORM set_config('app.admin_sync', '1', true);
  INSERT INTO public.admin_records (form_key, patient_id, filled_by, record_date, status, data, business)
  VALUES ('t10', NEW.patient_id, NEW.recorded_by, NEW.recorded_on, '已提交', public.admin_t10_data(NEW), jsonb_build_object('source', '各端同步', 'source_id', NEW.id::text));
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_plan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('app.admin_sync', true) = '1' THEN RETURN NEW; END IF;
  PERFORM set_config('app.admin_sync', '1', true);
  IF NEW.confirmed_at IS NOT NULL THEN PERFORM public.admin_t5_insert(NEW); END IF;
  RETURN NEW;
END $$;

-- 表3单项得分回写。后台只录入总分时 items 保存为空对象，各端会明确显示“仅保存总分”。
CREATE OR REPLACE FUNCTION public.admin_sync_t3_value(_patient uuid, _scale text, _patient_column text, _score text, _actor text, _day date, _linked uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_total integer; v_id uuid; v_ts timestamptz; v_max integer;
BEGIN
  IF _score IS NULL OR btrim(_score) !~ '^[0-9]+$' THEN RETURN NULL; END IF;
  v_total := btrim(_score)::integer;
  v_max := CASE _scale WHEN 'mmse' THEN 30 WHEN 'moca' THEN 30 WHEN 'scd_q9' THEN 9 WHEN 'iadl' THEN 24 WHEN 'adl' THEN 100 WHEN 'self_sleep' THEN 21 WHEN 'self_nutrition' THEN 14 WHEN 'self_fall' THEN 125 WHEN 'self_anxiety' THEN 100 WHEN 'self_depression' THEN 100 ELSE NULL END;
  IF v_max IS NULL OR v_total > v_max THEN RETURN NULL; END IF;
  v_id := _linked;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.scale_assessments WHERE patient_id = _patient AND scale = _scale AND created_at::date = _day ORDER BY created_at DESC LIMIT 1;
  END IF;
  SELECT _day::timestamptz + coalesce(s.created_at::time, now()::time) INTO v_ts FROM public.scale_assessments s WHERE s.id = v_id;
  IF v_ts IS NULL THEN v_ts := _day::timestamptz + now()::time; END IF;
  IF v_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.scale_assessments WHERE id = v_id AND (items = '{}'::jsonb OR total = v_total)) THEN
    UPDATE public.scale_assessments SET total = v_total, assessed_by = _actor, created_at = v_ts WHERE id = v_id;
  ELSE
    -- 已有逐题答案而总分被后台更正时，新增一条明确的无逐题答案记录，保留原评估证据。
    IF v_id IS NOT NULL THEN v_ts := v_ts + interval '1 microsecond'; END IF;
    INSERT INTO public.scale_assessments (patient_id, scale, items, total, assessed_by, created_at) VALUES (_patient, _scale, '{}'::jsonb, v_total, _actor, v_ts) RETURNING id INTO v_id;
  END IF;
  IF _patient_column IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.scale_assessments WHERE patient_id = _patient AND scale = _scale AND created_at > v_ts) THEN
    EXECUTE format('UPDATE public.patients SET %I = $1 WHERE id = $2', _patient_column) USING v_total, _patient;
  END IF;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_t1_to_end(r public.admin_records) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_age integer;
BEGIN
  IF r.patient_id IS NULL THEN RETURN jsonb_build_object('sync_state', '仅后台', 'sync_message', '未关联老人，内容仅保存在后台'); END IF;
  IF r.data->>'birth' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN v_age := date_part('year', age(r.record_date, (r.data->>'birth')::date))::integer; END IF;
  UPDATE public.patients p SET name = replace(coalesce(nullif(r.data->>'name', ''), p.name), ' · 示例', ''), gender = coalesce(nullif(r.data->>'gender', ''), p.gender),
    age = coalesce(v_age, p.age), id_no = coalesce(nullif(r.data->>'id_no', ''), p.id_no), phone = coalesce(nullif(r.data->>'phone', ''), p.phone), caregiver = coalesce(nullif(r.data->>'caregiver', ''), p.caregiver)
  WHERE p.id = r.patient_id;
  RETURN jsonb_build_object('source_id', r.patient_id::text, 'sync_state', '已同步', 'sync_message', '基本信息已同步至各端患者档案；住址、医保等后台专设字段保留在本表');
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_t2_to_end(r public.admin_records) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_items jsonb; v_answered integer; v_total integer; v_id uuid := nullif(r.business->>'source_id', '')::uuid; v_ts timestamptz;
BEGIN
  WITH m(old_q, new_q) AS (VALUES
    ('判断力出现问题（如做决定困难、财务决定错误）', '判断力有困难'), ('对活动和嗜好的兴趣降低', '对业余爱好、运动的兴趣下降'),
    ('重复相同的问题、故事或陈述', '反复重复相同的事情'), ('学习使用工具、电器或小器具有困难', '学习如何使用工具有困难'),
    ('忘记正确的月份或年份', '忘记正确的年份和月份'), ('处理复杂的财务问题有困难', '处理复杂的财务问题有困难'),
    ('记不住约会时间', '记住约定的时间有困难'), ('每天都有思考和记忆方面的问题', '每天都有思考和／或记忆方面的问题'))
  SELECT jsonb_object_agg(m.old_q, CASE WHEN r.data->'ad8'->>m.new_q = '是' THEN 1 ELSE 0 END), count(*) FILTER (WHERE r.data->'ad8'->>m.new_q IN ('是','否')) INTO v_items, v_answered FROM m;
  IF v_answered <> 8 THEN RETURN jsonb_build_object('sync_state', '仅后台', 'sync_message', 'AD-8 未答全，不同步得分，不作正常或异常判定'); END IF;
  SELECT count(*) INTO v_total FROM jsonb_each_text(v_items) WHERE value = '1';
  v_ts := coalesce(nullif(r.data->>'screen_date', '')::date, r.record_date)::timestamptz + now()::time;
  IF v_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.scale_assessments WHERE id = v_id) THEN
    UPDATE public.scale_assessments SET items = v_items, total = v_total, assessed_by = r.data->>'screener', created_at = v_ts WHERE id = v_id;
  ELSE
    INSERT INTO public.scale_assessments (patient_id, scale, items, total, assessed_by, created_at) VALUES (r.patient_id, 'ad8', v_items, v_total, r.data->>'screener', v_ts) RETURNING id INTO v_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.scale_assessments WHERE patient_id = r.patient_id AND scale = 'ad8' AND created_at > v_ts) THEN UPDATE public.patients SET ad8 = v_total WHERE id = r.patient_id; END IF;
  RETURN jsonb_build_object('source_id', v_id::text, 'sync_state', '已同步', 'sync_message', 'AD-8 逐题答案与得分已同步至社区端；转介流程仍按转诊单办理');
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_t3_to_end(r public.admin_records) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row text; v_scale text; v_column text; v_score text; v_id uuid; v_sources jsonb := coalesce(r.business->'sources', '{}'::jsonb); v_seen integer := 0; v_synced integer := 0; v_day date;
BEGIN
  IF r.patient_id IS NULL THEN RETURN jsonb_build_object('sync_state', '仅后台', 'sync_message', '未关联老人，内容仅保存在后台'); END IF;
  v_day := coalesce(nullif(r.data->>'assess_date', '')::date, r.record_date);
  FOR v_row, v_scale, v_column IN SELECT * FROM (VALUES
    ('认知功能｜MMSE（总分30）', 'mmse', 'mmse'), ('认知功能｜MoCA（总分30）', 'moca', 'moca'), ('认知功能｜SCD-Q9', 'scd_q9', 'scd_q9'),
    ('执行与工具性日常能力｜IADL', 'iadl', 'iadl'), ('基本日常活动能力｜ADL / Barthel指数', 'adl', 'adl'),
    ('跌倒风险｜跌倒风险评估量表', 'self_fall', NULL), ('营养风险｜营养风险筛查', 'self_nutrition', NULL),
    ('情绪状态｜GDS / 焦虑抑郁评估', 'self_anxiety', NULL), ('情绪状态｜GDS / 焦虑抑郁评估', 'self_depression', NULL),
    ('睡眠状况｜睡眠质量与失眠评估', 'self_sleep', NULL)) AS m(row_key, scale_key, patient_column)
  LOOP
    v_score := r.data->'items'->v_row->>'score';
    CONTINUE WHEN v_score IS NULL OR btrim(v_score) = '' OR (v_scale IN ('self_anxiety','self_depression') AND v_row <> '情绪状态｜GDS / 焦虑抑郁评估');
    IF v_scale = 'self_anxiety' THEN v_score := substring(v_score from 'SAS[^0-9]*([0-9]+)'); ELSIF v_scale = 'self_depression' THEN v_score := substring(v_score from 'SDS[^0-9]*([0-9]+)'); END IF;
    IF v_scale = 'self_depression' AND r.data->'items'->v_row->>'score' !~ 'SDS' THEN CONTINUE; END IF;
    IF v_scale = 'self_anxiety' AND r.data->'items'->v_row->>'score' !~ 'SAS' THEN CONTINUE; END IF;
    v_seen := v_seen + 1;
    v_id := public.admin_sync_t3_value(r.patient_id, v_scale, v_column, v_score, coalesce(r.data->>'doctor', r.filled_by), v_day, nullif(v_sources->>v_scale, '')::uuid);
    IF v_id IS NOT NULL THEN v_synced := v_synced + 1; v_sources := v_sources || jsonb_build_object(v_scale, v_id::text); END IF;
  END LOOP;
  SELECT v_seen + count(*) INTO v_seen FROM (VALUES
    ('视听觉功能｜视力/听力/助听器使用'), ('吞咽功能｜吞咽障碍筛查（合并者）'), ('合并症与用药｜共病诊断与现用药清单')) AS u(row_key)
  WHERE nullif(btrim(r.data->'items'->u.row_key->>'score'), '') IS NOT NULL;
  RETURN jsonb_build_object('sources', v_sources, 'sync_state', CASE WHEN v_synced = 0 THEN '仅后台' WHEN v_synced < v_seen THEN '部分同步' ELSE '已同步' END,
    'sync_message', CASE WHEN v_synced = 0 THEN '未识别可同步的数值得分，原始结果已保留' WHEN v_synced < v_seen THEN '可对应的量表得分已同步；其余结果仅保存在本表' ELSE '量表得分已同步；后台仅录入总分的记录不生成逐题答案' END);
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_t5_to_end(r public.admin_records) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_risk text; v_reassess text; v_id uuid := nullif(r.business->>'source_id', '')::uuid; v_plan jsonb; v_base jsonb; v_p public.patients%ROWTYPE; v_existing public.treatment_plans%ROWTYPE;
  v_day date; v_ts timestamptz; v_latest boolean; v_plan_current boolean; v_structured boolean;
BEGIN
  v_risk := CASE WHEN r.data->>'level' LIKE '绿色%' THEN '低风险' WHEN r.data->>'level' LIKE '黄色%' THEN '中风险' WHEN r.data->>'level' LIKE '红色%' THEN '高风险' ELSE NULL END;
  v_reassess := CASE v_risk WHEN '低风险' THEN '12个月' WHEN '中风险' THEN '6个月' WHEN '高风险' THEN '即时' ELSE NULL END;
  v_day := coalesce(nullif(r.data->>'made_date', '')::date, r.record_date); v_ts := v_day::timestamptz + now()::time;
  SELECT * INTO v_p FROM public.patients WHERE id = r.patient_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('sync_state', '仅后台', 'sync_message', '未关联老人，方案仅保存在后台'); END IF;
  IF v_id IS NOT NULL THEN SELECT * INTO v_existing FROM public.treatment_plans WHERE id = v_id FOR UPDATE; END IF;
  v_base := CASE WHEN v_existing.id IS NOT NULL THEN v_existing.plan ELSE v_p.ai_plan END;
  v_structured := v_base IS NOT NULL AND jsonb_typeof(v_base->'training') = 'array' AND jsonb_array_length(v_base->'training') > 0 AND jsonb_typeof(v_base->'interventions') = 'array';
  v_base := coalesce(v_base, '{"training":[],"interventions":[]}'::jsonb);
  v_plan := v_base || jsonb_build_object('title', coalesce(v_base->>'title', '风险分级与分类干预方案'), 'summary', r.data->>'plan');
  SELECT NOT EXISTS (SELECT 1 FROM public.admin_records o WHERE o.form_key = 't5' AND o.patient_id = r.patient_id AND o.id <> r.id AND o.status IN ('已确认','已更正')
    AND (coalesce(nullif(o.data->>'made_date', '')::date, o.record_date) > v_day OR (coalesce(nullif(o.data->>'made_date', '')::date, o.record_date) = v_day AND o.created_at > r.created_at))) INTO v_latest;
  IF v_existing.id IS NOT NULL THEN
    UPDATE public.treatment_plans SET plan = v_plan, risk = coalesce(v_risk, risk), confirmed_at = v_ts, confirmed_by = r.data->>'owner', created_at = v_ts WHERE id = v_existing.id;
    v_id := v_existing.id;
  ELSE
    INSERT INTO public.treatment_plans (patient_id, plan, risk, confirmed_at, confirmed_by, created_at) VALUES (r.patient_id, v_plan, v_risk, v_ts, r.data->>'owner', v_ts) RETURNING id INTO v_id;
  END IF;
  SELECT NOT EXISTS (SELECT 1 FROM public.treatment_plans o WHERE o.patient_id = r.patient_id AND o.id <> v_id AND o.created_at > v_ts) INTO v_plan_current;
  IF v_latest AND v_risk IS NOT NULL THEN
    IF v_structured AND v_plan_current THEN
      UPDATE public.patients SET cognitive_risk = v_risk, next_reassess = v_reassess, ai_plan = v_plan, ai_plan_at = v_ts, ai_plan_confirmed_at = v_ts, ai_plan_confirmed_by = r.data->>'owner' WHERE id = r.patient_id;
    ELSE
      UPDATE public.patients SET cognitive_risk = v_risk, next_reassess = v_reassess WHERE id = r.patient_id;
    END IF;
  END IF;
  RETURN jsonb_build_object('source_id', v_id::text, 'sync_state', CASE WHEN v_risk IS NULL OR NOT v_structured THEN '部分同步' ELSE '已同步' END,
    'sync_message', CASE WHEN v_risk IS NULL THEN '方案已归档至医生端历史记录；橙色/紫色分级暂不映射各端三级风险' WHEN NOT v_structured THEN '分级及方案摘要已同步；无具体训练内容，不生成家庭任务' WHEN NOT v_plan_current THEN '历史方案已更正并保留，不覆盖更新的当前方案' ELSE '已确认方案、分级和复评周期已同步至医生、社区与家庭端' END);
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_t6_to_end(r public.admin_records) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := nullif(r.business->>'source_id', '')::uuid; v_domains text[]; v_domain text; v_setting text; v_ts timestamptz;
BEGIN
  SELECT array_agg(value ORDER BY ordinality) INTO v_domains FROM jsonb_array_elements_text(coalesce(r.data->'domains', '[]'::jsonb)) WITH ORDINALITY AS x(value, ordinality);
  v_domain := CASE coalesce(v_domains[1], '综合性训练') WHEN '记忆力' THEN '记忆' WHEN '视空间能力' THEN '视空间' WHEN '语言能力' THEN '语言' WHEN '计算能力' THEN '计算' WHEN '逻辑与问题解决' THEN '逻辑推理' ELSE coalesce(v_domains[1], '综合性训练') END;
  v_setting := CASE r.data->>'form' WHEN '小组训练' THEN '站内小组' WHEN '居家作业指导' THEN '居家' WHEN '远程指导' THEN '远程' ELSE '站内个别' END;
  v_ts := coalesce(nullif(r.data->>'time', '')::timestamptz, r.record_date::timestamptz + now()::time);
  IF v_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.training_records WHERE id = v_id) THEN
    UPDATE public.training_records SET trained_on = v_ts::date, training_time = v_ts::time, domain = v_domain, activity = array_to_string(v_domains, '、'), setting = v_setting,
      duration_min = (r.data->>'minutes')::integer, completion = coalesce(nullif(r.data->>'completion', ''), '未记录'), feedback = nullif(r.data->>'adverse', ''), operator = r.data->>'sign', created_at = v_ts WHERE id = v_id;
  ELSE
    INSERT INTO public.training_records (patient_id, trained_on, training_time, domain, activity, setting, duration_min, completion, operator, record_type, created_at)
    VALUES (r.patient_id, v_ts::date, v_ts::time, v_domain, array_to_string(v_domains, '、'), v_setting, (r.data->>'minutes')::integer, coalesce(nullif(r.data->>'completion', ''), '未记录'), nullif(r.data->>'adverse', ''), r.data->>'sign', '非设备干预', v_ts) RETURNING id INTO v_id;
  END IF;
  RETURN jsonb_build_object('source_id', v_id::text, 'sync_state', '已同步', 'sync_message', '训练日期、内容、时长、完成情况和人员已同步至医生与社区端');
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_t7_to_end(r public.admin_records) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := nullif(r.business->>'source_id', '')::uuid; v_ts timestamptz; v_note text; v_latest boolean;
BEGIN
  v_ts := coalesce(nullif(r.data->>'date', '')::date, r.record_date)::timestamptz + now()::time;
  v_note := nullif(concat_ws('；', nullif(r.data->>'way', ''), nullif(r.data->>'adherence', ''), nullif(r.data->>'risk_control', ''), nullif(r.data->>'adjust', '')), '');
  IF v_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.followups WHERE id = v_id) THEN
    UPDATE public.followups SET status = '已完成', item = coalesce(nullif(r.data->>'tool_result', ''), '随访记录'), note = v_note, created_at = v_ts, updated_at = now() WHERE id = v_id;
  ELSE
    INSERT INTO public.followups (patient_id, status, item, note, created_at, updated_at) VALUES (r.patient_id, '已完成', coalesce(nullif(r.data->>'tool_result', ''), '随访记录'), v_note, v_ts, now()) RETURNING id INTO v_id;
  END IF;
  SELECT NOT EXISTS (SELECT 1 FROM public.followups WHERE patient_id = r.patient_id AND id <> v_id AND created_at > v_ts) INTO v_latest;
  IF v_latest AND nullif(r.data->>'next_date', '') IS NOT NULL THEN UPDATE public.patients SET next_reassess = r.data->>'next_date' WHERE id = r.patient_id; END IF;
  RETURN jsonb_build_object('source_id', v_id::text, 'sync_state', '已同步', 'sync_message', '随访结果与下次日期已同步；随访方式等完整原表字段保留在后台');
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_t8_to_end(r public.admin_records) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := nullif(r.business->>'source_id', '')::uuid; v_direction text; v_status text; v_received timestamptz; v_ts timestamptz;
BEGIN
  v_direction := CASE WHEN r.data->>'type' = '向下承接（接续干预）' THEN '下转' ELSE '上转' END;
  v_status := CASE WHEN coalesce(r.business->>'state', '待接收') = '待接收' THEN '待接收' ELSE '已接收' END;
  v_received := CASE WHEN v_status = '已接收' THEN coalesce(nullif(r.data->>'receive_date', '')::timestamptz, now()) ELSE NULL END;
  v_ts := coalesce(nullif(r.data->>'date', '')::date, r.record_date)::timestamptz + now()::time;
  IF v_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.referrals WHERE id = v_id) THEN
    UPDATE public.referrals SET from_hospital = r.data->>'from_org', to_community = r.data->>'to_org', reason = r.data->>'reason', direction = v_direction, status = v_status,
      doctor_name = r.filled_by, feedback = nullif(r.data->>'conclusion', ''), created_at = v_ts, received_at = v_received,
      approval_status = CASE WHEN v_direction = '上转' THEN coalesce(approval_status, '已转出') ELSE NULL END WHERE id = v_id;
  ELSE
    INSERT INTO public.referrals (patient_id, from_hospital, to_community, reason, direction, status, doctor_name, feedback, created_at, received_at, approval_status)
    VALUES (r.patient_id, r.data->>'from_org', r.data->>'to_org', r.data->>'reason', v_direction, v_status, r.filled_by, nullif(r.data->>'conclusion', ''), v_ts, v_received, CASE WHEN v_direction = '上转' THEN '已转出' ELSE NULL END) RETURNING id INTO v_id;
  END IF;
  RETURN jsonb_build_object('source_id', v_id::text, 'sync_state', '已同步', 'sync_message', '转诊机构、原因、方向与接收状态已同步；转诊附件保留在后台');
END $$;

CREATE OR REPLACE FUNCTION public.admin_family_task(_patient uuid, _content text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.patients%ROWTYPE; v_key text; v_category text; v_title text;
BEGIN
  SELECT * INTO p FROM public.patients WHERE id = _patient;
  IF p.ai_plan IS NULL OR (p.cognitive_risk IN ('中风险','高风险') AND (p.ai_plan_confirmed_at IS NULL OR p.ai_plan_confirmed_at < p.ai_plan_at)) THEN RETURN NULL; END IF;
  SELECT 'training-' || (ordinality - 1), '训练', item->>'activity' INTO v_key, v_category, v_title FROM jsonb_array_elements(coalesce(p.ai_plan->'training', '[]'::jsonb)) WITH ORDINALITY AS x(item, ordinality)
    WHERE item->>'activity' = _content AND coalesce(item->>'setting', '') IN ('家庭作业','家庭任务','居家','家庭') LIMIT 1;
  IF v_key IS NULL THEN
    SELECT 'intervention-' || (iord - 1) || '-' || (aord - 1), item->>'category', action INTO v_key, v_category, v_title
    FROM jsonb_array_elements(coalesce(p.ai_plan->'interventions', '[]'::jsonb)) WITH ORDINALITY AS x(item, iord)
    CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(item->'actions') = 'array' THEN item->'actions' ELSE '[]'::jsonb END) WITH ORDINALITY AS y(action, aord)
    WHERE item->>'category' IN ('营养','睡眠') AND action = _content LIMIT 1;
  END IF;
  IF v_key IS NULL AND coalesce(jsonb_array_length(p.ai_plan->'interventions'), 0) = 0 THEN
    SELECT key, category, title INTO v_key, v_category, v_title FROM (
      SELECT 'followup-' || (ordinality - 1) AS key, CASE WHEN value ~ '家庭作业' THEN '训练' WHEN value ~ '营养|饮食|食欲' THEN '营养' WHEN value ~ '睡眠|作息' THEN '睡眠' END AS category, value AS title
      FROM jsonb_array_elements_text(coalesce(p.ai_plan->'followup'->'items', '[]'::jsonb)) WITH ORDINALITY AS x(value, ordinality)
      UNION ALL
      SELECT 'caregiver-' || (ordinality - 1), CASE WHEN value ~ '家庭作业' THEN '训练' WHEN value ~ '营养|饮食|食欲' THEN '营养' WHEN value ~ '睡眠|作息' THEN '睡眠' END, value
      FROM jsonb_array_elements_text(coalesce(p.ai_plan->'caregiver_tips', '[]'::jsonb)) WITH ORDINALITY AS x(value, ordinality)) tasks
    WHERE title = _content AND category IS NOT NULL AND title !~ '用药|服药|降压药|助眠药' LIMIT 1;
  END IF;
  IF v_key IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('plan_version', coalesce(p.ai_plan_at::text, 'initial'), 'task_key', v_key, 'category', v_category, 'title', v_title);
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_t10_to_end(r public.admin_records) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := nullif(r.business->>'source_id', '')::uuid; v_task jsonb; v_duration integer; v_note text;
BEGIN
  v_duration := CASE WHEN r.data->>'actual' ~ '^[0-9]+$' AND (r.data->>'actual')::integer > 0 THEN (r.data->>'actual')::integer ELSE NULL END;
  v_note := nullif(concat_ws('；', CASE WHEN r.data->>'completion' IN ('部分','未完成') THEN '完成度：' || (r.data->>'completion') END, nullif(r.data->>'feedback', '')), '');
  IF v_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.family_task_checkins WHERE id = v_id) THEN
    UPDATE public.family_task_checkins SET recorded_on = coalesce(nullif(r.data->>'date', '')::date, r.record_date), duration_min = v_duration, note = v_note, recorded_by = coalesce(nullif(r.data->>'guide', ''), r.filled_by) WHERE id = v_id;
  ELSE
    v_task := public.admin_family_task(r.patient_id, r.data->>'content');
    IF v_task IS NULL THEN RETURN jsonb_build_object('sync_state', '仅后台', 'sync_message', '作业内容未对应当前已确认方案中的家庭任务，不生成家庭端打卡'); END IF;
    INSERT INTO public.family_task_checkins (patient_id, plan_version, task_key, category, title, recorded_on, duration_min, note, recorded_by)
    VALUES (r.patient_id, v_task->>'plan_version', v_task->>'task_key', v_task->>'category', v_task->>'title', coalesce(nullif(r.data->>'date', '')::date, r.record_date), v_duration, v_note, coalesce(nullif(r.data->>'guide', ''), r.filled_by))
    ON CONFLICT (patient_id, plan_version, task_key, recorded_on) DO UPDATE SET duration_min = excluded.duration_min, note = excluded.note, recorded_by = excluded.recorded_by RETURNING id INTO v_id;
  END IF;
  RETURN jsonb_build_object('source_id', v_id::text, 'sync_state', '已同步', 'sync_message', '对应家庭任务的打卡日期、实际时长与反馈已同步');
END $$;

CREATE OR REPLACE FUNCTION public.admin_sync_record_to_ends() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_patch jsonb;
BEGIN
  IF current_setting('app.admin_sync', true) = '1' THEN RETURN NEW; END IF;
  IF NEW.status NOT IN ('已提交','已确认','已更正') OR (NEW.form_key = 't5' AND NEW.status NOT IN ('已确认','已更正')) THEN RETURN NEW; END IF;
  PERFORM set_config('app.admin_sync', '1', true);
  v_patch := CASE NEW.form_key
    WHEN 't1' THEN public.admin_sync_t1_to_end(NEW) WHEN 't2' THEN public.admin_sync_t2_to_end(NEW) WHEN 't3' THEN public.admin_sync_t3_to_end(NEW)
    WHEN 't5' THEN public.admin_sync_t5_to_end(NEW) WHEN 't6' THEN public.admin_sync_t6_to_end(NEW) WHEN 't7' THEN public.admin_sync_t7_to_end(NEW)
    WHEN 't8' THEN public.admin_sync_t8_to_end(NEW) WHEN 't10' THEN public.admin_sync_t10_to_end(NEW)
    ELSE jsonb_build_object('sync_state', '仅后台', 'sync_message', '该表单没有对应的各端业务记录，内容完整保留在后台') END;
  UPDATE public.admin_records SET business = coalesce(NEW.business, '{}'::jsonb) || v_patch || jsonb_build_object('synced_at', now()) WHERE id = NEW.id;
  RETURN NEW;
END $$;

-- 既有表单与原业务记录建立唯一对应，后续更正不会新增重复记录。
UPDATE public.admin_records SET business = business || jsonb_build_object('source_id', patient_id::text) WHERE form_key = 't1' AND patient_id IS NOT NULL AND business->>'source_id' IS NULL;
WITH candidates AS (
  SELECT r.id AS rid, s.id AS sid, row_number() OVER (PARTITION BY r.id ORDER BY s.created_at DESC) AS rn, row_number() OVER (PARTITION BY s.id ORDER BY r.created_at DESC) AS sn
  FROM public.admin_records r JOIN public.scale_assessments s ON s.patient_id = r.patient_id AND s.scale = 'ad8' AND s.created_at::date = r.record_date
    AND s.total = (SELECT count(*) FROM jsonb_each_text(coalesce(r.data->'ad8', '{}'::jsonb)) WHERE value = '是')
  WHERE r.form_key = 't2' AND r.business->>'source_id' IS NULL)
UPDATE public.admin_records r SET business = r.business || jsonb_build_object('source_id', c.sid::text) FROM candidates c WHERE r.id = c.rid AND c.rn = 1 AND c.sn = 1;
WITH candidates AS (
  SELECT r.id AS rid, s.id AS sid, row_number() OVER (PARTITION BY r.id ORDER BY s.created_at DESC) AS rn, row_number() OVER (PARTITION BY s.id ORDER BY r.created_at DESC) AS sn
  FROM public.admin_records r JOIN public.training_records s ON s.patient_id = r.patient_id AND s.trained_on = r.record_date AND s.duration_min::text = r.data->>'minutes'
    AND coalesce(r.data->>'adverse', '') = coalesce(nullif(concat_ws('；', s.activity, s.feedback), ''), '')
  WHERE r.form_key = 't6' AND r.business->>'source_id' IS NULL)
UPDATE public.admin_records r SET business = r.business || jsonb_build_object('source_id', c.sid::text) FROM candidates c WHERE r.id = c.rid AND c.rn = 1 AND c.sn = 1;
WITH candidates AS (
  SELECT r.id AS rid, s.id AS sid, row_number() OVER (PARTITION BY r.id ORDER BY s.created_at DESC) AS rn, row_number() OVER (PARTITION BY s.id ORDER BY r.created_at DESC) AS sn
  FROM public.admin_records r JOIN public.followups s ON s.patient_id = r.patient_id AND s.created_at::date = r.record_date
    AND coalesce(r.data->>'tool_result', '') = s.item AND coalesce(r.data->>'adherence', '') = coalesce(s.note, '')
  WHERE r.form_key = 't7' AND r.business->>'source_id' IS NULL)
UPDATE public.admin_records r SET business = r.business || jsonb_build_object('source_id', c.sid::text) FROM candidates c WHERE r.id = c.rid AND c.rn = 1 AND c.sn = 1;
WITH candidates AS (
  SELECT r.id AS rid, s.id AS sid, row_number() OVER (PARTITION BY r.id ORDER BY s.created_at DESC) AS rn, row_number() OVER (PARTITION BY s.id ORDER BY r.created_at DESC) AS sn
  FROM public.admin_records r JOIN public.referrals s ON s.patient_id = r.patient_id AND s.created_at::date = r.record_date
    AND r.data->>'type' = CASE WHEN s.direction = '上转' THEN '向上转诊（确诊）' ELSE '向下承接（接续干预）' END
    AND r.data->>'from_org' = CASE WHEN s.direction = '上转' THEN s.to_community ELSE s.from_hospital END
    AND r.data->>'to_org' = CASE WHEN s.direction = '上转' THEN s.from_hospital ELSE s.to_community END
  WHERE r.form_key = 't8' AND r.business->>'source_id' IS NULL)
UPDATE public.admin_records r SET business = r.business || jsonb_build_object('source_id', c.sid::text) FROM candidates c WHERE r.id = c.rid AND c.rn = 1 AND c.sn = 1;
WITH candidates AS (
  SELECT r.id AS rid, s.id AS sid, row_number() OVER (PARTITION BY r.id ORDER BY s.created_at DESC) AS rn, row_number() OVER (PARTITION BY s.id ORDER BY r.created_at DESC) AS sn
  FROM public.admin_records r JOIN public.family_task_checkins s ON s.patient_id = r.patient_id AND s.recorded_on = r.record_date AND r.data->>'content' = s.title
  WHERE r.form_key = 't10' AND r.business->>'source_id' IS NULL)
UPDATE public.admin_records r SET business = r.business || jsonb_build_object('source_id', c.sid::text) FROM candidates c WHERE r.id = c.rid AND c.rn = 1 AND c.sn = 1;

-- 纠正早期向上转诊单转出、接收机构写反的问题；保留一条系统更正痕迹。
SELECT set_config('app.admin_sync', '1', true);
UPDATE public.admin_records SET data = data || jsonb_build_object('from_org', data->>'to_org', 'to_org', data->>'from_org'),
  corrections = corrections || jsonb_build_object('field', 'from_org', 'label', '转出/接收机构', 'from', '方向映射写反', 'to', '按向上转诊方向纠正', 'reason', '系统同步映射修正', 'by', '系统', 'at', now())
WHERE form_key = 't8' AND data->>'type' = '向上转诊（确诊）';
SELECT set_config('app.admin_sync', '0', true);

CREATE TRIGGER admin_records_to_ends AFTER INSERT OR UPDATE ON public.admin_records FOR EACH ROW EXECUTE FUNCTION public.admin_sync_record_to_ends();

REVOKE ALL ON FUNCTION public.admin_sync_t3_value(uuid,text,text,text,text,date,uuid), public.admin_sync_t1_to_end(public.admin_records), public.admin_sync_t2_to_end(public.admin_records),
  public.admin_sync_t3_to_end(public.admin_records), public.admin_sync_t5_to_end(public.admin_records), public.admin_sync_t6_to_end(public.admin_records),
  public.admin_sync_t7_to_end(public.admin_records), public.admin_sync_t8_to_end(public.admin_records), public.admin_family_task(uuid,text), public.admin_sync_t10_to_end(public.admin_records),
  public.admin_sync_record_to_ends() FROM PUBLIC, anon, authenticated;
