-- ═══════════════════════════════════════════════════════════════════
--  مراجعة تحويلات الاشتراك لكل الأنشطة (مالك المنصة بس)
--
--  المشكلة: سياسات payments الحالية بتخلي كل مستخدم يشوف تحويلات
--  نشاطه هو بس، فمالك المنصة مش قادر يشوف تحويل عميل جديد.
--
--  الملف ده بيضيف دالتين بس (مفيش جداول جديدة، ومفيش أي تغيير على
--  بيانات موجودة):
--   1) admin_list_pending_payments() — كل التحويلات المعلقة لكل الأنشطة.
--   2) admin_review_payment(id, action) — تأكيد أو رفض، ولو تأكيد
--      بيمدّد الاشتراك بنفس منطق confirmPayment في الواجهة.
--
--  الاتنين security definer، وبيرفضوا أي حد مش أدمن (not_admin).
--  الواجهة بتشتغل عادي من غير الملف ده (بس مالك المنصة مش هيشوف
--  تحويلات العملاء التانيين، وكان لازم يفتح Supabase بنفسه).
-- ═══════════════════════════════════════════════════════════════════

-- قائمة الأدمن: نفس إيميل المالك الموجود في الكود
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN AS $$
    SELECT COALESCE(
        lower(coalesce(auth.jwt() ->> 'email', '')) = 'mahmoudhameidshoura@gmail.com',
        false
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

-- 1) التحويلات المعلقة لكل الأنشطة
CREATE OR REPLACE FUNCTION public.admin_list_pending_payments()
RETURNS TABLE (
    payment_id      UUID,
    amount          NUMERIC,
    method          TEXT,
    transaction_ref TEXT,
    created_at      TIMESTAMPTZ,
    workshop_id     UUID,
    workshop_name   TEXT,
    subscription_id UUID,
    plan_id         TEXT,
    sub_status      TEXT,
    sub_end_date    TIMESTAMPTZ
) AS $$
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'not_admin';
    END IF;

    RETURN QUERY
    SELECT p.id, p.amount, p.method, p.transaction_ref, p.created_at,
           s.workshop_id, w.name, s.id, s.plan_id, s.status, s.end_date
      FROM payments p
      JOIN subscriptions s ON s.id = p.subscription_id
      LEFT JOIN workshops w ON w.id = s.workshop_id
     WHERE p.status = 'pending_review'
     ORDER BY p.created_at ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.admin_list_pending_payments() TO authenticated;

-- 2) تأكيد/رفض تحويل
CREATE OR REPLACE FUNCTION public.admin_review_payment(p_payment_id UUID, p_action TEXT)
RETURNS JSONB AS $$
DECLARE
    v_payment payments;
    v_sub     subscriptions;
    v_plan    TEXT;
    v_days    INTEGER;
    v_base    TIMESTAMPTZ;
    v_now     TIMESTAMPTZ := now();
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'not_admin';
    END IF;

    IF p_action NOT IN ('confirmed', 'rejected') THEN
        RAISE EXCEPTION 'bad_action';
    END IF;

    SELECT * INTO v_payment FROM payments WHERE id = p_payment_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'payment_not_found';
    END IF;
    IF v_payment.status <> 'pending_review' THEN
        RAISE EXCEPTION 'already_reviewed';
    END IF;

    UPDATE payments SET status = p_action WHERE id = p_payment_id;

    IF p_action = 'confirmed' THEN
        SELECT * INTO v_sub FROM subscriptions WHERE id = v_payment.subscription_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'subscription_not_found';
        END IF;

        -- الخطة من المبلغ المدفوع فعلياً، ولو المبلغ مش مطابق نستخدم خطة الاشتراك الحالية
        v_plan := CASE
            WHEN v_payment.amount = 500  THEN 'weekly'
            WHEN v_payment.amount = 1000 THEN 'monthly'
            WHEN v_payment.amount = 9500 THEN 'yearly'
            ELSE v_sub.plan_id
        END;
        IF v_plan IS NULL THEN
            RAISE EXCEPTION 'plan_required';
        END IF;

        SELECT duration_days INTO v_days FROM subscription_plans WHERE id = v_plan;
        IF v_days IS NULL THEN
            v_days := CASE v_plan
                WHEN 'weekly'  THEN 7
                WHEN 'monthly' THEN 30
                WHEN 'yearly'  THEN 365
                ELSE NULL
            END;
        END IF;
        IF v_days IS NULL THEN
            RAISE EXCEPTION 'plan_required';
        END IF;

        -- لو الاشتراك لسه ساري، بنكمل من تاريخ انتهائه (نفس منطق الواجهة)
        v_base := GREATEST(
            v_now,
            CASE WHEN v_sub.status = 'active' AND v_sub.end_date IS NOT NULL THEN v_sub.end_date ELSE v_now END
        );

        UPDATE subscriptions
           SET status     = 'active',
               plan_id    = v_plan,
               start_date = v_now,
               end_date   = v_base + (v_days || ' days')::interval
         WHERE id = v_sub.id;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'action', p_action,
        'payment_id', p_payment_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.admin_review_payment(UUID, TEXT) TO authenticated;
