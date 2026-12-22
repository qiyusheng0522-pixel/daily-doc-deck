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
    INSERT INTO public.training_records (patient_id, trained_on, training_time, domain, activity, setting, duration_min, completion, feedback, operator, record_type, created_at)
    VALUES (r.patient_id, v_ts::date, v_ts::time, v_domain, array_to_string(v_domains, '、'), v_setting, (r.data->>'minutes')::integer, coalesce(nullif(r.data->>'completion', ''), '未记录'), nullif(r.data->>'adverse', ''), r.data->>'sign', '非设备干预', v_ts) RETURNING id INTO v_id;
  END IF;
  RETURN jsonb_build_object('source_id', v_id::text, 'sync_state', '已同步', 'sync_message', '训练日期、内容、时长、完成情况和人员已同步至医生与社区端');
END $$;
REVOKE ALL ON FUNCTION public.admin_sync_t6_to_end(public.admin_records) FROM PUBLIC, anon, authenticated;
