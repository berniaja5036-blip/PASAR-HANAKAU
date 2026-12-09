create or replace function public.driver_resubmit_application(
  p_vehicle_type text,
  p_vehicle_plate text,
  p_ktp_image_path text,
  p_face_image_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_status text;
begin
  if v_user_id is null then
    raise exception 'Silakan masuk terlebih dahulu.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.account_status = 'active'
  ) then
    raise exception 'Akun tidak aktif atau tidak ditemukan.';
  end if;

  if nullif(pg_catalog.btrim(p_vehicle_type), '') is null
     or pg_catalog.char_length(pg_catalog.btrim(p_vehicle_type)) > 60
     or nullif(pg_catalog.btrim(p_vehicle_plate), '') is null
     or pg_catalog.char_length(pg_catalog.btrim(p_vehicle_plate)) > 20 then
    raise exception 'Jenis dan nomor kendaraan wajib diisi dengan benar.';
  end if;

  if nullif(pg_catalog.btrim(p_ktp_image_path), '') is null
     or nullif(pg_catalog.btrim(p_face_image_path), '') is null
     or (storage.foldername(p_ktp_image_path))[1] <> v_user_id::text
     or (storage.foldername(p_face_image_path))[1] <> v_user_id::text
     or not exists (
       select 1 from storage.objects so
       where so.bucket_id = 'driver-private-documents'
         and so.name = p_ktp_image_path
         and (storage.foldername(so.name))[1] = v_user_id::text
     )
     or not exists (
       select 1 from storage.objects so
       where so.bucket_id = 'driver-private-documents'
         and so.name = p_face_image_path
         and (storage.foldername(so.name))[1] = v_user_id::text
     ) then
    raise exception 'Foto KTP dan foto wajah harus sudah berhasil diunggah ke penyimpanan privat akun Anda.';
  end if;

  select da.status into v_status
  from public.driver_applications da
  where da.user_id = v_user_id
  for update;

  if not found then
    raise exception 'Pengajuan driver tidak ditemukan. Silakan gunakan formulir pendaftaran awal.';
  end if;

  if v_status = 'approved' then
    raise exception 'Data persyaratan sudah disetujui dan dikunci. Hubungi admin jika perlu perubahan resmi.';
  end if;

  if v_status not in ('pending', 'rejected') then
    raise exception 'Status pengajuan tidak mengizinkan perubahan data.';
  end if;

  update public.driver_applications
  set vehicle_type = pg_catalog.btrim(p_vehicle_type),
      vehicle_plate = pg_catalog.btrim(p_vehicle_plate),
      whatsapp_number = (
        select nullif(pg_catalog.btrim(p.phone), '')
        from public.profiles p where p.id = v_user_id
      ),
      ktp_image_path = p_ktp_image_path,
      face_image_path = p_face_image_path,
      status = 'pending',
      reviewed_by = null,
      reviewed_at = null
  where user_id = v_user_id;
end;
$function$;

revoke all on function public.driver_resubmit_application(text, text, text, text) from public, anon;
grant execute on function public.driver_resubmit_application(text, text, text, text) to authenticated;
