-- 원생 수정에서 학원레슨 레슨비를 바꿀 때 반영 시점을 고른다(2026-12-04 Kody).
-- '이번 달부터'면 이번 달 월 수강료 기록(fixed_income_snapshots) 중 입금 전인 것을 새 레슨비로 다시 계산한다.
-- 입금 완료한 달은 그대로 두고, 그대로 둔 수강이 있으면 저장 결과로 알린다.
-- '다음 달부터'(기본, 기존 동작)는 아무것도 하지 않는다. 다음 달 기록은 만들 때 새 레슨비를 읽는다.

-- 이번 달(서울 기준) 기록 하나를 수강의 현재 레슨비·할인으로 다시 계산한다.
-- 계산은 월 기록을 만들 때(ensure_monthly_fixed_income_snapshots)와 같다: 소개 할인은 그 달이 소개 할인 달일 때만 최종 수강료 안에서.
-- 돌려주는 값: 'updated'(바꿈), 'paid'(이미 입금 완료라 그대로), 'none'(이번 달 기록 없음).
create function private.apply_student_fee_to_current_month(p_academy_id uuid, p_student_id uuid, p_student_instrument_id uuid)
returns text language plpgsql security definer set search_path = public, private, pg_temp as $$
declare
  v_month_start date := date_trunc('month', now() at time zone 'Asia/Seoul')::date;
  v_month text := to_char(v_month_start, 'YYYY-MM');
  v_instrument public.student_instruments%rowtype;
  v_snapshot public.fixed_income_snapshots%rowtype;
  v_referral integer;
  v_label text;
begin
  select * into v_instrument from public.student_instruments
    -- 다른 원생의 수강 id를 넘겨도 이 원생 것만 다시 계산한다.
    where academy_id = p_academy_id and student_id = p_student_id and id = p_student_instrument_id
      and lesson_type = 'academy';
  if not found then return 'none'; end if;

  select * into v_snapshot from public.fixed_income_snapshots
    where academy_id = p_academy_id and month = v_month
      and student_id = v_instrument.student_id and student_instrument_id = v_instrument.id
    for update;
  if not found then return 'none'; end if;
  if v_snapshot.status not in ('unpaid', 'overdue') then return 'paid'; end if;

  v_referral := case when v_instrument.referral_discount_month = v_month_start
    then least(v_instrument.referral_discount_amount, v_instrument.final_monthly_fee) else 0 end;
  v_label := case when 'referral' = any (v_instrument.discount_kinds) and v_referral = 0
    then nullif(array_to_string(array_remove(string_to_array(v_instrument.discount_label, ', '), '지인 소개 할인'), ', '), '')
    else v_instrument.discount_label end;

  update public.fixed_income_snapshots
    set lesson_fee = v_instrument.lesson_fee,
      discount_total = v_instrument.discount_total + v_referral,
      amount = v_instrument.final_monthly_fee - v_referral,
      discount_label = v_label,
      referral_discount_applied = v_referral
    where id = v_snapshot.id;

  insert into public.audit_events (academy_id, actor_id, event_type, entity_table, entity_id, metadata)
  values (p_academy_id, (select auth.uid()), 'tuition.fee_synced', 'fixed_income_snapshots', v_snapshot.id::text,
    jsonb_build_object('month', v_month, 'previous_lesson_fee', v_snapshot.lesson_fee, 'lesson_fee', v_instrument.lesson_fee,
      'previous_amount', v_snapshot.amount, 'amount', v_instrument.final_monthly_fee - v_referral));
  return 'updated';
end;
$$;
revoke all on function private.apply_student_fee_to_current_month(uuid, uuid, uuid) from public, anon, authenticated;

-- 원생 수정 저장. 20261030020933의 정의에 레슨비 반영 시점 처리만 더했다.
-- 수강 변경(update)에 fee_applies_from = 'this_month'가 있으면 같은 트랜잭션에서 이번 달 기록을 다시 계산한다.
create or replace function public.update_student_with_contacts(p_academy_id uuid, p_student_id uuid, p_name text, p_basic jsonb, p_instruments jsonb)
returns jsonb language plpgsql security definer set search_path = public, private, pg_temp as $$
declare
  v_result jsonb;
  v_item jsonb;
  v_fee_paid_month_kept boolean := false;
begin
  if (select auth.uid()) is null or not private.has_academy_role(p_academy_id,
    array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '원생 정보를 수정할 권한이 없습니다.';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended(p_academy_id::text, 5320)) then
    raise exception '다른 작업이 진행 중입니다. 잠시 후 다시 시도해 주세요.';
  end if;
  perform set_config('app.discount_snapshot_warning', '', true);
  v_result := private.update_student_with_contacts_without_discount_notice(p_academy_id, p_student_id, p_name, p_basic, p_instruments);

  for v_item in
    select value from jsonb_array_elements(coalesce(p_instruments, '[]'::jsonb))
    where value ->> 'action' = 'update' and value ->> 'fee_applies_from' = 'this_month'
  loop
    if private.apply_student_fee_to_current_month(p_academy_id, p_student_id,
        (v_item ->> 'student_instrument_id')::uuid) = 'paid' then
      v_fee_paid_month_kept := true;
    end if;
  end loop;

  return v_result || jsonb_build_object(
    'discount_snapshot_warning', current_setting('app.discount_snapshot_warning', true) = '1',
    'fee_paid_month_kept', v_fee_paid_month_kept);
end;
$$;
revoke all on function public.update_student_with_contacts(uuid, uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.update_student_with_contacts(uuid, uuid, text, jsonb, jsonb) to authenticated;
notify pgrst, 'reload schema';
