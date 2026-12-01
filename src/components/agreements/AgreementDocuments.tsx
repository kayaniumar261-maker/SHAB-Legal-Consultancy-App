import { useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/locale';
import type { FeeAgreementWithInstallments } from '../../types/feeAgreement';
import { generateAndFileServiceAgreement, prepareServiceAgreement, readAgreementFile } from '../../services/serviceAgreementDocumentService';
import { agreementReadiness } from '../../services/agreementTemplate';
import { uploadDocument } from '../../services/documentService';
import { supabase } from '../../lib/supabase';
import './AgreementDocuments.css';
export function AgreementDocuments({agreement:a,caseReference,onChanged}:{agreement:FeeAgreementWithInstallments;caseReference?:string|null;onChanged:()=>Promise<void>}){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[preview,setPreview]=useState<{html?:string;url?:string;title:string;draft?:boolean}|null>(null);
 const frame=useRef<HTMLIFrameElement>(null);const locked=a.document_status==='signed';const editable=['draft','active'].includes(a.status)&&!locked;
 const readiness=agreementReadiness(a);
 useEffect(()=>()=>{if(preview?.url)URL.revokeObjectURL(preview.url);},[preview]);
 async function action(fn:()=>Promise<void>){try{setBusy(true);setError('');await fn();}catch(e){setError(e instanceof Error?e.message:'Unable to complete the action.');}finally{setBusy(false);}}
 async function open(id:string,title:string){const {doc,blob}=await readAgreementFile(id);if(doc.mime_type?.startsWith('text/html'))setPreview({html:await blob.text(),title});else setPreview({url:URL.createObjectURL(blob),title});}
 async function updateStatus(data:Record<string,unknown>){const result=await supabase.from('fee_agreements').update(data).eq('id',a.id).eq('updated_at',a.updated_at).select('id').single();if(result.error)throw Error(result.error.code==='PGRST116'?'The agreement changed. Reload before recording its status.':result.error.message);await onChanged();}
 async function attachSigned(file:File){
  if(file.size>25*1024*1024||!file.name.toLowerCase().endsWith('.pdf')||await file.slice(0,5).text()!=='%PDF-')throw Error('Choose a signed PDF of 25 MB or less.');
  if(!window.confirm(tr(a.auto_invoice_on_sign ? 'Confirm this is the signed current agreement. Its terms will be locked and an unpaid invoice will be created for each payment instalment. No email is sent automatically.' : 'Confirm this PDF is the signed copy of the current agreement. Signing locks the terms and fee stages; amendments require a new agreement.')))return;
  const doc=await uploadDocument({file,name:`${a.agreement_number}-Signed.pdf`,document_type:'Signed Service Agreement',client_id:a.client_id,case_id:a.case_id,is_confidential:true,description:`Signed copy supplied by administrator · ${a.agreement_number}`});
  try{await updateStatus({signed_document_id:doc.id,document_status:'signed',status:'active',signed_at:new Date().toISOString()});}catch(e){throw Error(`${e instanceof Error?e.message:'Status not saved.'} The uploaded PDF remains in Documents for review.`);}
 }
 const printScript=`<script>addEventListener('message',async event=>{if(event.source!==parent||event.data!=='shab-print-agreement')return;await document.fonts.ready;for(let i=0;i<100&&!document.documentElement.dataset.ready;i++)await new Promise(r=>setTimeout(r,30));if(document.documentElement.dataset.error)return;window.print();});</script>`;
 return <section className="agreement-documents" aria-label={tr('Agreement documents')}>
  <div className="agreement-doc-heading"><div><h4>{tr('Documents and signing')}</h4><p>{tr('Signed copies are recorded manually; this is not verified electronic signing.')}</p></div><span className="agreement-document-status">{tr(a.document_status)}</span></div>
  {a.auto_invoice_on_sign && <p>{tr(locked ? 'Instalment invoices have been created in the client account. They remain unpaid until receipts are recorded.' : 'Recording the signed PDF automatically creates the instalment invoices with their agreed due dates.')} {locked && <a href="/payments">{tr('View invoices')}</a>}</p>}
  {error&&<p role="alert" className="fee-message error">{tr(error)}</p>}
  {a.document_status==='draft'&&a.agreement_document_id&&<p>{tr('The agreement details changed. Open the agreement to update its document before signing.')}</p>}
  {locked&&<p className="fee-message">{tr('Signed terms and fee stages are locked. Create a separate amendment agreement for changes.')}</p>}
  {editable&&<details className="agreement-readiness"><summary>{readiness.length?tr('Complete {0} items before filing',[readiness.length]):tr('Ready to file the agreement')}</summary>{readiness.map(e=><p key={e}>{tr(e)}</p>)}<p>{tr('Review the fee stages, exclusions and cancellation terms with the client before signing.')}</p></details>}
  <div className="agreement-doc-actions">
   <button disabled={busy} onClick={()=>void action(async()=>{
    if(a.signed_document_id){await open(a.signed_document_id,a.agreement_number);return;}
    if(editable){
     if(readiness.length){setPreview({html:(await prepareServiceAgreement(a,caseReference)).replace('<h1>Service Agreement</h1>','<h1>Service Agreement - DRAFT</h1>'),title:tr('Draft preview — not filed'),draft:true});return;}
     const doc=await generateAndFileServiceAgreement({agreement:a,caseReference});await onChanged();await open(doc.id,a.agreement_number);return;
    }
    if(a.agreement_document_id)await open(a.agreement_document_id,a.agreement_number);
   })}>{tr('Open agreement PDF')}</button>
   {editable&&a.agreement_document_id&&a.document_status==='generated'&&<button disabled={busy} onClick={()=>void action(async()=>{if(window.confirm(tr('Confirm you have sent the current agreement to the client. This records its status and does not send an email.')))await updateStatus({document_status:'sent',sent_at:new Date().toISOString()});})}>{tr('Record as sent')}</button>}
   {editable&&a.agreement_document_id&&['generated','sent'].includes(a.document_status)&&<label className="agreement-upload">{tr('Upload signed PDF')}<input aria-label={tr('Upload signed PDF')} disabled={busy} type="file" accept="application/pdf,.pdf" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void action(()=>attachSigned(f));}}/></label>}
  </div>
  {preview&&<div className="agreement-preview-overlay" role="dialog" aria-modal="true" aria-label={preview.title}><div className="agreement-preview"><header><strong>{preview.title}</strong><div>{preview.html&&<button onClick={()=>frame.current?.contentWindow?.postMessage('shab-print-agreement','*')}>{tr('Print / Save as PDF')}</button>}<button onClick={()=>setPreview(null)}>{tr('Close')}</button></div></header>{preview.draft&&<p className="agreement-preview-notice">{tr('Draft preview only. Complete the required details and open the agreement again before sending or signing.')}</p>}<iframe ref={frame} title={preview.title} sandbox="allow-scripts allow-modals" srcDoc={preview.html?preview.html.replace('</body>',printScript+'</body>'):undefined} src={preview.url}/></div></div>}
 </section>;
}
