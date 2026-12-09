drop policy if exists driver_docs_admin_repair_upload on storage.objects;
create policy driver_docs_admin_repair_upload
on storage.objects for insert to authenticated
with check (
 bucket_id='driver-private-documents'
 and coalesce(public.is_admin(),false)
 and exists (
  select 1 from public.driver_applications da
  where da.user_id::text=(storage.foldername(name))[1]
   and da.status='approved'
   and (nullif(pg_catalog.btrim(da.ktp_image_path),'') is null or nullif(pg_catalog.btrim(da.face_image_path),'') is null)
 )
);
create or replace function public.admin_repair_approved_driver_documents(p_application_id uuid,p_ktp_image_path text default null,p_face_image_path text default null)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_app public.driver_applications%rowtype; v_ktp text; v_face text;
begin
 if not coalesce(public.is_admin(),false) then raise exception 'Hanya admin yang dapat memperbaiki dokumen driver.'; end if;
 select * into v_app from public.driver_applications where id=p_application_id for update;
 if not found then raise exception 'Data pendaftaran driver tidak ditemukan.'; end if;
 if v_app.status<>'approved' then raise exception 'Perbaikan khusus ini hanya berlaku untuk driver yang sudah disetujui.'; end if;
 v_ktp:=coalesce(nullif(pg_catalog.btrim(p_ktp_image_path),''),v_app.ktp_image_path);
 v_face:=coalesce(nullif(pg_catalog.btrim(p_face_image_path),''),v_app.face_image_path);
 if nullif(pg_catalog.btrim(v_ktp),'') is null or nullif(pg_catalog.btrim(v_face),'') is null then raise exception 'Foto KTP dan foto wajah harus lengkap.'; end if;
 if not exists(select 1 from storage.objects so where so.bucket_id='driver-private-documents' and so.name=v_ktp and (storage.foldername(so.name))[1]=v_app.user_id::text) then raise exception 'File foto KTP belum tersimpan pada folder privat driver yang benar.'; end if;
 if not exists(select 1 from storage.objects so where so.bucket_id='driver-private-documents' and so.name=v_face and (storage.foldername(so.name))[1]=v_app.user_id::text) then raise exception 'File foto wajah belum tersimpan pada folder privat driver yang benar.'; end if;
 update public.driver_applications set ktp_image_path=v_ktp,face_image_path=v_face where id=v_app.id;
end;
$function$;
revoke all on function public.admin_repair_approved_driver_documents(uuid,text,text) from public,anon;
grant execute on function public.admin_repair_approved_driver_documents(uuid,text,text) to authenticated;