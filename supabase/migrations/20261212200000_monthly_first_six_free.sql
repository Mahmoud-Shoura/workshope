-- ═══════════════════════════════════════════════════════════════════
--  عرض «أول اشتراك شهري = ٦ شهور مجاناً»
--
--  اللي بيعمله الملف ده:
--   1) جدول workshop_offers: بيسجّل كل عرض اتمنح لنشاط، بميعاد بدايته
--      وميعاد نهايته. القيد UNIQUE (workshop_id, offer_code) معناه إن
--      النشاط الواحد مستحيل ياخد نفس العرض مرتين، حتى لو اتنادت
--      الدالة مرتين في نفس اللحظة.
--   2) دالة grant_monthly_first_offer(): بتمنح العرض مرة واحدة بس.
--      مش ممنوح للواجهة تشغّلها (مفيش grant لـ authenticated).
--   3) دالة admin_apply_monthly_offer(): اللي الواجهة بتناديها بعد
--      تأكيد التحويل، وبتشتغل لمالك المنصة بس.
--   4) إعادة تعريف admin_review_payment() بنفس المنطق القديم بالحرف،
--      وزيادة إنه لو التحويل شهري يستدعي منح العرض تلقائياً.
--
--  مفيش أي تغيير على بيانات موجودة:
--   • مفيش أعمدة اتغيرت في جداول موجودة.
--   • مفيش نشاط حالي بياخد العرض تلقائياً؛ العرض بيتاخد أول مرة
--     يتأكد فيها تحويل شهري بعد تشغيل الملف.
--   • الاشتراكات الحالية بتفضل زي ما هي بنفس تواريخها.
--  الملف آمن يتشغل أكتر من مرة (IF NOT EXISTS / OR REPLACE).
-- ═══════════════════════════════════════════════════════════════════

-- 1) جدول العروض الممنوحة
CREATE TABLE IF NOT EXISTS public.workshop_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    offer_code TEXT NOT NULL,
    months INTEGER NOT NULL DEFAULT 6,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    source_payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
    granted_via TEXT,
    CONSTRAINT workshop_offers_once UNIQUE (workshop_id, offer_code)
);

CREATE INDEX IF NOT EXISTS workshop_offers_workshop_idx ON public.workshop_offers (workshop_id);

ALTER TABLE public.workshop_offers ENABLE ROW LEVEL SECURITY;

-- أعضاء النشاط يشوفوا عرض نشاطهم (قراءة بس). مفيش سياسة كتابة:
-- الوحيد اللي بيكتب هو الدالة تحت.
DROP POLICY IF EXISTS "Members can view workshop offers" ON public.workshop_offers;
CREATE POLICY "Members can view workshop offers" ON public.workshop_offers
    FOR SELECT USING (
        workshop_id IN (
            SELECT wm.workshop_id FROM public.workshop_members wm
             WHERE wm.user_id = auth.uid()
        )
    );

-- 2) منح العرض مرة واحدة (داخلية: مفيش grant لـ authenticated)
CREATE OR REPLACE FUNCTION public.grant_monthly_first_offer(
    p_workshop_id UUID,
    p_payment_id UUID DEFAULT NULL,
    p_via TEXT DEFAULT 'admin_review_payment'
) RETURNS JSONB AS $$
DECLARE
    v_existing   public.workshop_offers;
    v_paid_monthly BOOLEAN;
    v_sub        public.subscriptions;
    v_base       TIMESTAMPTZ := now();
    v_ends       TIMESTAMPTZ;
    v_row        public.workshop_offers;
BEGIN
    IF p_workshop_id IS NULL THEN
        RAISE EXCEPTION 'workshop_required';
    END IF;

    -- اتمنح قبل كده؟ خلاص، مفيش تاني
    SELECT * INTO v_existing FROM public.workshop_offers
     WHERE workshop_id = p_workshop_id AND offer_code = 'monthly_first_six_free';
    IF FOUND THEN
        RETURN jsonb_build_object(
            'granted', false, 'reason', 'already_granted',
            'starts_at', v_existing.starts_at, 'ends_at', v_existing.ends_at
        );
    END IF;

    -- دفع شهري مؤكد قبل كده (غير التحويل اللي بنراجعه دلوقتي)؟ يبقى مش أول مرة
    SELECT EXISTS (
        SELECT 1
          FROM public.payments p
          JOIN public.subscriptions s ON s.id = p.subscription_id
         WHERE s.workshop_id = p_workshop_id
           AND p.status = 'confirmed'
           AND p.amount = 1000            -- 1000 = الخطة الشهرية (نفس خريطة الأسعار في الواجهة)
           AND (p_payment_id IS NULL OR p.id <> p_payment_id)
    ) INTO v_paid_monthly;

    IF v_paid_monthly THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'already_paid_monthly');
    END IF;

    -- العرض بيبدأ بعد آخر يوم مدفوع، مش قبله
    SELECT * INTO v_sub FROM public.subscriptions
     WHERE workshop_id = p_workshop_id
     ORDER BY end_date DESC NULLS LAST
     LIMIT 1;
    IF FOUND AND v_sub.end_date IS NOT NULL AND v_sub.end_date > v_base THEN
        v_base := v_sub.end_date;
    END IF;
    v_ends := v_base + INTERVAL '6 months';

    BEGIN
        INSERT INTO public.workshop_offers
            (workshop_id, offer_code, months, starts_at, ends_at, source_payment_id, granted_via)
        VALUES
            (p_workshop_id, 'monthly_first_six_free', 6, v_base, v_ends, p_payment_id, p_via)
        RETURNING * INTO v_row;
    EXCEPTION WHEN unique_violation THEN
        -- اتنادت مرتين في نفس اللحظة: التانية بتلاقي الصف موجود
        SELECT * INTO v_row FROM public.workshop_offers
         WHERE workshop_id = p_workshop_id AND offer_code = 'monthly_first_six_free';
        RETURN jsonb_build_object(
            'granted', false, 'reason', 'already_granted',
            'starts_at', v_row.starts_at, 'ends_at', v_row.ends_at
        );
    END;

    -- مدّد الاشتراك لآخر الست شهور المجانية
    UPDATE public.subscriptions
       SET status   = 'active',
           end_date = v_ends
     WHERE id = v_sub.id;

    RETURN jsonb_build_object(
        'granted', true, 'reason', 'granted',
        'starts_at', v_base, 'ends_at', v_ends
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.grant_monthly_first_offer(UUID, UUID, TEXT) FROM PUBLIC;

-- 3) الواجهة بتنادي دي بعد تأكيد التحويل (مالك المنصة بس)
CREATE OR REPLACE FUNCTION public.admin_apply_monthly_offer(p_payment_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_payment public.payments;
    v_sub     public.subscriptions;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'not_admin';
    END IF;

    SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'payment_not_found';
    END IF;
    IF v_payment.status <> 'confirmed' THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'payment_not_confirmed');
    END IF;

    SELECT * INTO v_sub FROM public.subscriptions WHERE id = v_payment.subscription_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'subscription_not_found';
    END IF;

    -- العرض للخطة الشهرية بس
    IF v_payment.amount <> 1000 THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'not_monthly');
    END IF;

    RETURN public.grant_monthly_first_offer(v_sub.workshop_id, v_payment.id, 'admin_apply_monthly_offer');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.admin_apply_monthly_offer(UUID) TO authenticated;

-- 4) نفس admin_review_payment القديمة + منح العرض للتحويل الشهري
CREATE OR REPLACE FUNCTION public.admin_review_payment(p_payment_id UUID, p_action TEXT)
RETURNS JSONB AS $$
DECLARE
    v_payment payments;
    v_sub     subscriptions;
    v_plan    TEXT;
    v_days    INTEGER;
    v_base    TIMESTAMPTZ;
    v_now     TIMESTAMPTZ := now();
    v_offer   JSONB := NULL;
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

        -- عرض أول اشتراك شهري: ٦ شهور مجاناً بعد الشهر المدفوع (مرة واحدة بس)
        IF v_plan = 'monthly' THEN
            v_offer := public.grant_monthly_first_offer(v_sub.workshop_id, v_payment.id, 'admin_review_payment');
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'action', p_action,
        'payment_id', p_payment_id,
        'offer', v_offer
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.admin_review_payment(UUID, TEXT) TO authenticated;
