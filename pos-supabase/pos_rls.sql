-- ============================================================================
--  POS ↔ Waiting app (SANA) — تقوية RLS لجدول external_orders
--  ملف مستقل: _("لا تطبّقه على مشروع الانتظار إلا بعد مراجعة سياساته الحالية_.
--  الهدف: الموظف (staff) فقط يقرأ/ينشئ/يعدّل، العميل يقرأ حالة طلبه فقط عبر
--  دالة get_external_order (SECURITY DEFINER)، ولا حذف من العميل.
--  idempotent: آمن للتكرار.
-- ============================================================================

alter table public.external_orders enable row level security;

-- قراءة الموظفين فقط (بدل القراءة العامة true)
drop policy if exists ext_customer_read on public.external_orders;
drop policy if exists ext_staff_read on public.external_orders;
create policy ext_staff_read on public.external_orders
  for select to authenticated using ((select private.is_staff()));

-- إنشاء/تعديل للموظف فقط
drop policy if exists ext_staff_insert on public.external_orders;
create policy ext_staff_insert on public.external_orders
  for insert to authenticated with check ((select private.is_staff()));

drop policy if exists ext_staff_update on public.external_orders;
create policy ext_staff_update on public.external_orders
  for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

-- لا سياسة delete للعميل إطلاقاً؛ الحذف (إن لزم) عبر RPC للموظف فقط.

-- ملاحظة: عميلك الفضولي يبقى يقرأ حالة طلبه عبر get_external_order(number, phone)
-- (SECURITY DEFINER) فيعمل بعد هذا التشديد دون كشف الجدول كاملاً.