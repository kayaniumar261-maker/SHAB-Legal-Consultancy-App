begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.app_user_access where access_role='administrator' and is_active order by user_id limit 1),true);
set local role authenticated;
do $$
declare a public.fee_agreements%rowtype; c uuid; d uuid; signed_doc uuid; payload jsonb; payments jsonb; key_id uuid:=gen_random_uuid(); rejected boolean; first_id uuid; n integer;
begin
 select id into c from public.clients order by id limit 1;
 payload:=jsonb_build_object('client_id',c,'case_id',null,'title','Rollback payment schedule test','billing_model','installments','currency','AED','agreed_fee',1000,'vat_rate',0,'service_category','Legal Consultation','scope_items','["Advice"]'::jsonb,'responsible_professional','Test professional','complaints_contact','contact@example.invalid','insurance_details','Test coverage');
 payments:=jsonb_build_array(jsonb_build_object('amount',400,'due_date',current_date),jsonb_build_object('amount',600,'due_date',current_date+30));
 select * into a from public.shab_save_agreement_payments(key_id,payload,payments,null);
 if not a.auto_invoice_on_sign or a.document_status<>'draft' then raise exception 'New schedule not opted in.';end if;
 if (select count(*) from public.fee_installments where agreement_id=a.id)<>2 then raise exception 'Schedule not saved.';end if;
 rejected:=false;begin perform public.shab_save_agreement_payments(key_id,payload,payments,null);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Duplicate creation accepted.';end if;
 rejected:=false;begin perform public.shab_save_agreement_payments(gen_random_uuid(),payload,payments-1,null);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Mismatched total accepted.';end if;
 -- Edit all payments in the same form, preserving the parent agreement.
 payments:=jsonb_build_array(jsonb_build_object('amount',250,'due_date',current_date),jsonb_build_object('amount',250,'due_date',current_date+15),jsonb_build_object('amount',500,'due_date',current_date+30));
 select * into a from public.shab_save_agreement_payments(a.id,payload,payments,a.updated_at);
 if (select count(*) from public.fee_installments where agreement_id=a.id)<>3 then raise exception 'Three-payment edit failed.';end if;
 rejected:=false;begin perform public.shab_save_agreement_payments(a.id,payload,payments,now()-interval '1 day');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Stale save accepted.';end if;
 insert into public.documents(client_id,name,storage_path,mime_type,is_confidential) values(c,'rollback-payment.html','test-only/payment.html','text/html',true) returning id into d;
 select * into a from public.shab_file_service_agreement(a.id,d,a.updated_at,0,'SHAB-SA-2026-02');
 insert into public.documents(client_id,name,storage_path,mime_type,is_confidential) values(c,'rollback-payment-signed.pdf','test-only/payment-signed.pdf','application/pdf',true) returning id into signed_doc;
 update public.fee_agreements set document_status='signed',status='active',signed_document_id=signed_doc,signed_at=now() where id=a.id;
 if (select count(*) from public.fee_installments where agreement_id=a.id and invoice_id is not null and status='invoiced')<>3 then raise exception 'Signing did not generate all invoices.';end if;
 if exists(select 1 from public.fee_installments f join public.invoices i on i.id=f.invoice_id where f.agreement_id=a.id and (i.client_id<>c or i.due_date<>f.due_date or i.subtotal<>f.planned_subtotal or i.paid_amount<>0 or i.balance_amount<>i.total_amount)) then raise exception 'Invoice dates, amounts or client incorrect.';end if;
 -- Repeating the same signing status cannot produce duplicate invoices.
 select invoice_id into first_id from public.fee_installments where agreement_id=a.id order by sequence_number limit 1;
 update public.fee_agreements set document_status='signed' where id=a.id;
 if (select count(*) from public.invoices i join public.fee_installments f on f.invoice_id=i.id where f.agreement_id=a.id)<>3 then raise exception 'Repeat signing duplicated invoices.';end if;
 rejected:=false;begin perform public.shab_save_agreement_payments(a.id,payload,payments,(select updated_at from public.fee_agreements where id=a.id));exception when others then rejected:=true;end;
 if not rejected then raise exception 'Signed schedule edited.';end if;
 -- VAT-enabled signing uses the valid exclusive treatment and exact totals.
 update public.company_settings set vat_registered=true,tax_registration_number='100000000000001',vat_effective_date=current_date-1 where id='primary';
 key_id:=gen_random_uuid();payload:=jsonb_set(payload,'{vat_rate}','5');
 select * into a from public.shab_save_agreement_payments(key_id,payload,payments,null);
 insert into public.documents(client_id,name,storage_path,mime_type,is_confidential) values(c,'rollback-vat.html','test-only/payment-vat.html','text/html',true) returning id into d;
 select * into a from public.shab_file_service_agreement(a.id,d,a.updated_at,0,'SHAB-SA-2026-03');
 update public.fee_agreements set document_status='signed',status='active',signed_document_id=signed_doc where id=a.id;
 if (select sum(i.total_amount) from public.fee_installments f join public.invoices i on i.id=f.invoice_id where f.agreement_id=a.id)<>1050 or exists(select 1 from public.fee_installments f join public.invoices i on i.id=f.invoice_id where f.agreement_id=a.id and i.vat_treatment<>'exclusive') then raise exception 'VAT invoice totals or treatment wrong.';end if;
 payload:=jsonb_set(payload,'{vat_rate}','0');
 -- An invalid due date on the LAST payment must roll back earlier invoices too.
 key_id:=gen_random_uuid();select * into a from public.shab_save_agreement_payments(key_id,payload,payments,null);
 update public.fee_installments set due_date=null where agreement_id=a.id and sequence_number=3;
 select * into a from public.fee_agreements where id=a.id;
 insert into public.documents(client_id,name,storage_path,mime_type,is_confidential) values(c,'rollback-failure.html','test-only/payment-failure.html','text/html',true) returning id into d;
 select * into a from public.shab_file_service_agreement(a.id,d,a.updated_at,0,'SHAB-SA-2026-02');
 rejected:=false;begin update public.fee_agreements set document_status='signed',status='active',signed_document_id=signed_doc where id=a.id;exception when others then rejected:=true;end;
 if not rejected then raise exception 'Invalid schedule signed.';end if;
 if exists(select 1 from public.fee_installments where agreement_id=a.id and invoice_id is not null) or (select document_status from public.fee_agreements where id=a.id)<>'generated' then raise exception 'Failed signing left partial changes.';end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select user_id::text from public.app_user_access where access_role<>'administrator' and is_active order by user_id limit 1),true);
set local role authenticated;
do $$declare rejected boolean:=false;begin
 begin perform public.shab_save_agreement_payments(gen_random_uuid(),'{}','[]',null);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Staff saved financial agreement.';end if;
 rejected:=false;begin perform public.shab_invoice_fee_installment(gen_random_uuid(),current_date);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Staff invoiced.';end if;
end $$;
reset role;
rollback;
select 'PASS: atomic creation and edit, totals, stale/duplicate save, three invoices on signing, preserved due dates and unpaid balances, retry deduplication, signed locks, full rollback and staff denial' as result;
