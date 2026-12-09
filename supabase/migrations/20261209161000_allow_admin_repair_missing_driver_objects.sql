drop policy if exists driver_docs_admin_repair_upload on storage.objects;
create policy driver_docs_admin_repair_upload on storage.objects for insert to authenticated
with check (
 bucket_id='driver-private-documents' and coalesce(public.is_admin(),false)
 and exists(
  select 1 from public.driver_applications da
  where da.user_id::text=(storage.foldername(name))[1] and da.status='approved'
   and (
    nullif(pg_catalog.btrim(da.ktp_image_path),'') is null
    or nullif(pg_catalog.btrim(da.face_image_path),'') is null
    or not exists(select 1 from storage.objects old_ktp where old_ktp.bucket_id='driver-private-documents' and old_ktp.name=da.ktp_image_path)
    or not exists(select 1 from storage.objects old_face where old_face.bucket_id='driver-private-documents' and old_face.name=da.face_image_path)
   )
 )
);