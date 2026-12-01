begin;
-- Retain historical data and signed contracts; these fields are no longer required
-- to generate the revised client-facing agreement.
do $$ declare definition text; required_fragment text:='nullif(btrim(a.responsible_professional),'''') is null or nullif(btrim(a.complaints_contact),'''') is null or nullif(btrim(a.insurance_details),'''') is null'; begin
 select pg_get_functiondef('public.shab_file_service_agreement(uuid,uuid,timestamptz,integer,text)'::regprocedure) into definition;
 if position(required_fragment in definition)=0 then raise exception 'Unexpected agreement filing validation; migration stopped.';end if;
 definition:=replace(definition,required_fragment,'nullif(btrim(a.responsible_professional),'''') is null');
 definition:=replace(definition,'p_terms_version not in (''SHAB-SA-2026-02'',''SHAB-SA-2026-03'')','p_terms_version not in (''SHAB-SA-2026-02'',''SHAB-SA-2026-03'',''SHAB-SA-2026-04'')');
 execute definition;
end;$$;
commit;
