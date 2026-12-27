-- صور الحساب القديم: صورة صفحة الدفتر القديم تتعلق بالحساب الافتتاحي للعميل.
-- الملف ده اختياري: من غيره الموقع شغال عادي، والحساب القديم بيتسجل من غير صورة.
-- مفيش أي جدول جديد ومفيش أي بيانات موجودة بتتغير — بس باكت تخزين وصلاحياته.

-- 1) باكت خاص (مش عام): الصور فيها أرقام عملاء، فمحدش يشوفها غير أعضاء النشاط
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('opening-photos', 'opening-photos', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- 2) الصلاحيات: المسار دايمًا <workshop_id>/<opening_id>.jpg
--    يعني أول مجلد في المسار هو النشاط، والعضو لازم يكون في النشاط ده.

DROP POLICY IF EXISTS "opening photos read" ON storage.objects;
CREATE POLICY "opening photos read" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'opening-photos'
        AND EXISTS (
            SELECT 1 FROM public.workshop_members m
            WHERE m.user_id = auth.uid()
              AND m.workshop_id::text = (storage.foldername(name))[1]
        )
    );

DROP POLICY IF EXISTS "opening photos insert" ON storage.objects;
CREATE POLICY "opening photos insert" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'opening-photos'
        AND EXISTS (
            SELECT 1 FROM public.workshop_members m
            WHERE m.user_id = auth.uid()
              AND m.workshop_id::text = (storage.foldername(name))[1]
        )
    );

DROP POLICY IF EXISTS "opening photos update" ON storage.objects;
CREATE POLICY "opening photos update" ON storage.objects
    FOR UPDATE TO authenticated
    USING (
        bucket_id = 'opening-photos'
        AND EXISTS (
            SELECT 1 FROM public.workshop_members m
            WHERE m.user_id = auth.uid()
              AND m.workshop_id::text = (storage.foldername(name))[1]
        )
    )
    WITH CHECK (
        bucket_id = 'opening-photos'
        AND EXISTS (
            SELECT 1 FROM public.workshop_members m
            WHERE m.user_id = auth.uid()
              AND m.workshop_id::text = (storage.foldername(name))[1]
        )
    );

DROP POLICY IF EXISTS "opening photos delete" ON storage.objects;
CREATE POLICY "opening photos delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'opening-photos'
        AND EXISTS (
            SELECT 1 FROM public.workshop_members m
            WHERE m.user_id = auth.uid()
              AND m.workshop_id::text = (storage.foldername(name))[1]
        )
    );
