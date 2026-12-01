import { getClientById } from './clientService';
import { uploadDocument, deleteDocument, getDocumentById } from './documentService';
import { getFeeAgreements } from './feeAgreementService';
import { supabase } from '../lib/supabase';
import type { FeeAgreementWithInstallments } from '../types/feeAgreement';
import { AGREEMENT_TERMS_VERSION, agreementReadiness, buildServiceAgreementHtml } from './agreementTemplate';
export { buildServiceAgreementHtml } from './agreementTemplate';
export async function prepareServiceAgreement(agreement:FeeAgreementWithInstallments,caseReference?:string|null){
 const client=await getClientById(agreement.client_id);
 if(!client)throw Error('The agreement client could not be found.');
 return buildServiceAgreementHtml({agreement,caseReference,client:{name:client.company_name||client.full_name,contactName:client.company_name?client.full_name:null,email:client.email,phone:client.phone}});
}
export async function generateAndFileServiceAgreement({agreement,caseReference}:{agreement:FeeAgreementWithInstallments;caseReference?:string|null}){
 // Reload to prevent printing a stale UI form as the new authoritative version.
 const fresh=(await getFeeAgreements({clientId:agreement.client_id})).find(a=>a.id===agreement.id);
 if(!fresh)throw Error('Agreement no longer exists.');
 if(fresh.document_status==='signed'||!['draft','active'].includes(fresh.status))throw Error('This agreement is locked. Create an amendment.');
 if(fresh.agreement_document_id && ['generated','sent'].includes(fresh.document_status)){
  const existing=await readAgreementFile(fresh.agreement_document_id);
  if((await existing.blob.text()).includes('name="shab-layout" content="client-acknowledgement-2026"'))return existing.doc;
 }
 const errors=agreementReadiness(fresh);if(errors.length)throw Error(errors.join(' '));
 const html=await prepareServiceAgreement(fresh,caseReference);
 const filename=`${fresh.agreement_number}-Service-Agreement.html`;
 const document=await uploadDocument({file:new File([html],filename,{type:'text/html;charset=utf-8'}),name:filename,document_type:'Service Agreement',case_id:fresh.case_id,client_id:fresh.client_id,is_confidential:true,description:`${fresh.agreement_number}`});
 const result=await supabase.rpc('shab_file_service_agreement',{p_agreement_id:fresh.id,p_document_id:document.id,p_expected_updated_at:fresh.updated_at,p_expected_version:fresh.agreement_document_version||0,p_terms_version:AGREEMENT_TERMS_VERSION});
 if(result.error){
  // The database did not accept this version. Keep already filed historical files untouched.
  try{await deleteDocument(document);}catch{/* An unfiled confidential file may require administrator cleanup. */}
  throw Error(result.error.message);
 }
 return document;
}
export async function readAgreementFile(documentId:string){
 const doc=await getDocumentById(documentId);if(!doc)throw Error('Agreement document is unavailable.');
 const result=await supabase.storage.from(doc.storage_bucket).download(doc.storage_path);
 if(result.error)throw Error(result.error.message);
 return {doc,blob:result.data};
}
export type AgreementVersion={id:string;version:number;document_id:string;terms_version:string;created_at:string;snapshot:unknown|null};
export async function getAgreementVersions(id:string):Promise<AgreementVersion[]>{
 const result=await supabase.from('service_agreement_versions').select('*').eq('agreement_id',id).order('version',{ascending:false});
 if(result.error)throw Error(result.error.message);return result.data as AgreementVersion[];
}
