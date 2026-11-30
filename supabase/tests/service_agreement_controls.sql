-- Rollback-only integration test. Run against an isolated restored project first.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.app_user_access where access_role='administrator' and is_active order by user_id limit 1),true);
set local role authenticated;
do $$
declare a public.fee_agreements%rowtype; c uuid; d uuid; old_doc uuid; signed_doc uuid; stage_id uuid; rejected boolean; v integer;
begin
 select id into c from public.clients order by id limit 1;
 insert into public.fee_agreements(client_id,title,billing_model,agreed_fee,vat_rate,service_category,scope_items,responsible_professional,complaints_contact,insurance_details)
 values(c,'Rollback agreement controls test','fixed',1000,0,'Legal Consultation','["Assessment and advice"]','Test professional','complaints@example.invalid','Test coverage') returning * into a;
 insert into public.documents(client_id,name,storage_path,mime_type,is_confidential) values(c,'rollback.html','test-only/agreement-controls.html','text/html;charset=utf-8',true) returning id into d;
 select * into a from public.shab_file_service_agreement(a.id,d,a.updated_at,0,'SHAB-SA-2026-02');
 old_doc:=d;
 if a.agreement_document_version<>1 or a.document_status<>'generated' then raise exception 'Filing did not update the pointer.'; end if;
 select count(*) into v from public.service_agreement_versions where agreement_id=a.id and snapshot is not null;
 if v<>1 then raise exception 'Missing version snapshot.'; end if;
 rejected:=false;
 begin perform public.shab_file_service_agreement(a.id,d,a.updated_at,0,'SHAB-SA-2026-02'); exception when others then rejected:=true; end;
 if not rejected then raise exception 'Stale version was accepted.'; end if;
 rejected:=false;begin delete from public.documents where id=d;exception when others then rejected:=true;end;
 if not rejected then raise exception 'Filed file could be deleted.';end if;
 rejected:=false;begin update public.documents set storage_path='changed' where id=d;exception when others then rejected:=true;end;
 if not rejected then raise exception 'Filed file could be replaced.';end if;
 rejected:=false;begin delete from public.service_agreement_versions where agreement_id=a.id;exception when others then rejected:=true;end;
 if not rejected then raise exception 'History could be tampered with.';end if;
 update public.fee_agreements set scope_items='["Changed scope"]' where id=a.id returning * into a;
 if a.document_status<>'draft' then raise exception 'Editing did not invalidate the document status.';end if;
 insert into public.documents(client_id,name,storage_path,mime_type,is_confidential) values(c,'rollback-signed.pdf','test-only/agreement-controls-signed.pdf','application/pdf',true) returning id into signed_doc;
 rejected:=false;begin update public.fee_agreements set document_status='signed',signed_document_id=signed_doc where id=a.id;exception when others then rejected:=true;end;
 if not rejected then raise exception 'Stale terms could be marked signed.';end if;
 insert into public.documents(client_id,name,storage_path,mime_type,is_confidential) values(c,'rollback-v2.html','test-only/agreement-controls-v2.html','text/html',true) returning id into d;
 select * into a from public.shab_file_service_agreement(a.id,d,a.updated_at,1,'SHAB-SA-2026-02');
 if not (select is_archived from public.documents where id=old_doc) or (select is_archived from public.documents where id=d) then raise exception 'Normal lists do not contain exactly the current agreement.';end if;
 update public.fee_agreements set document_status='signed',signed_document_id=signed_doc where id=a.id returning * into a;
 if not (select is_archived from public.documents where id=d) or (select is_archived from public.documents where id=signed_doc) then raise exception 'Signed copy did not become the single current document.';end if;
 rejected:=false;begin update public.fee_agreements set agreed_fee=2000 where id=a.id;exception when others then rejected:=true;end;
 if not rejected then raise exception 'Signed fee could be edited.';end if;
 rejected:=false;begin update public.fee_agreements set document_status='draft',signed_document_id=null where id=a.id;exception when others then rejected:=true;end;
 if not rejected then raise exception 'Signed agreement could be unlocked.';end if;
 rejected:=false;begin perform public.shab_file_service_agreement(a.id,d,a.updated_at,2,'SHAB-SA-2026-02');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Signed agreement could be regenerated.';end if;
 rejected:=false;begin insert into public.fee_installments(agreement_id,title,description,planned_subtotal,vat_rate) values(a.id,'Changed fee','Changed scope',1000,0);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Signed schedule could be changed.';end if;
 -- Financial operations remain possible while the archived contract is immutable.
 update public.fee_agreements set status='completed' where id=a.id;
 if not public.shab_is_filed_agreement_object('legal-documents','test-only/agreement-controls-signed.pdf') then raise exception 'Signed storage object was not protected.';end if;
 -- A fee schedule mismatch and missing work description must be rejected by the server.
 insert into public.fee_agreements(client_id,title,billing_model,agreed_fee,vat_rate,service_category,scope_items,responsible_professional,complaints_contact,insurance_details)
 values(c,'Rollback stage controls test','installments',1000,0,'Legal Consultation','["Advice"]','Professional','contact@example.invalid','Coverage') returning * into a;
 insert into public.fee_installments(agreement_id,title,description,planned_subtotal,vat_rate) values(a.id,'Partial stage','Assessment',500,0) returning id into stage_id;
 select * into a from public.fee_agreements where id=a.id;
 insert into public.documents(client_id,name,storage_path,mime_type,is_confidential) values(c,'rollback-stage.html','test-only/agreement-stage.html','text/html',true) returning id into d;
 rejected:=false;begin perform public.shab_file_service_agreement(a.id,d,a.updated_at,0,'SHAB-SA-2026-02');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Incomplete schedule was filed.';end if;
 update public.fee_installments set planned_subtotal=1000 where id=stage_id;
 select * into a from public.fee_agreements where id=a.id;
 select * into a from public.shab_file_service_agreement(a.id,d,a.updated_at,0,'SHAB-SA-2026-02');
 update public.fee_agreements set document_status='signed',signed_document_id=signed_doc where id=a.id;
 rejected:=false;begin update public.fee_installments set milestone='New condition' where id=stage_id;exception when others then rejected:=true;end;
 if not rejected then raise exception 'Signed milestone could be edited.';end if;
 rejected:=false;begin update public.fee_installments set agreement_id=(select id from public.fee_agreements where id<>a.id order by id limit 1) where id=stage_id;exception when others then rejected:=true;end;
 if not rejected then raise exception 'Signed stage could be moved to another agreement.';end if;
 update public.fee_installments set status='ready' where id=stage_id;
end $$;
reset role;
-- Staff sees no confidential version history and cannot invoke the filing endpoint.
select set_config('request.jwt.claim.sub',(select user_id::text from public.app_user_access where access_role<>'administrator' and is_active order by user_id limit 1),true);
set local role authenticated;
do $$ declare n integer;rejected boolean:=false;begin
 select count(*) into n from public.service_agreement_versions;
 if n<>0 then raise exception 'Staff can see confidential history.';end if;
 begin perform public.shab_file_service_agreement(gen_random_uuid(),gen_random_uuid(),now(),0,'SHAB-SA-2026-02');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Staff filing was accepted.';end if;
end $$;
reset role;
rollback;
select 'PASS: version snapshots, stale-write rejection, signed locks, retained files, schedule validation, permitted billing status and staff denial; all test records rolled back' as result;
