import { FinancialHistory } from '../components/FinancialHistory';
import { cents, monthIndex, commission, reconcile, paymentStatus, type SalesPayment } from '../lib/salesAccounting';
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { privateSalesOwner } from '../lib/privateSales';
import { supabase } from '../lib/supabase';
import './PrivateSales.css';
import { downloadSalesPdf, type SalesPdfMonth } from '../lib/salesReportPdf';

const kinds = { closing: 'Closing', sourcing: 'Sourcing', agreement: 'Agreement prepared', advance: 'Advance received' };
type Kind = keyof typeof kinds;
type Entry = { id: string; earned_on: string; reference: string; kind: Kind; basis: number; paid: boolean };
type Rates = { monthly_salary: number; closing_rate: number; sourcing_rate: number; agreement_fee: number; opening_month: string | null; opening_balance: number };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const money = new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED' });

export function PrivateSales() {
  const { user, loading } = useAuth();
  if (loading) return <p role="status">Opening your private ledger…</p>;
  return user?.id === privateSalesOwner ? <SalesLedger key={user.id} /> : <Navigate to="/" replace />;
}

function SalesLedger() {
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [rates, setRates] = useState<Rates | null>(null);
  const [loaded, setLoaded] = useState('');
  const [rows, setRows] = useState<Entry[]>([]);
  const [payments, setPayments] = useState<SalesPayment[]>([]);
  const [paymentEntry, setPaymentEntry] = useState('');
  const [paymentDate, setPaymentDate] = useState(today);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [kind, setKind] = useState<Kind>('closing');
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState('');
  const [basis, setBasis] = useState('');
  const [paid, setPaid] = useState(false);
  const [openForm, setOpenForm] = useState<'entry' | 'advance' | 'payment' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [advanceDate, setAdvanceDate] = useState(today);
  const [advanceReference, setAdvanceReference] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const read = async () => {
      const settings = await supabase.from('private_sales_settings').select('monthly_salary,closing_rate,sourcing_rate,agreement_fee,opening_month,opening_balance').single();
      if (!active) return;
      if (settings.error) { setError('Could not load your private sales settings.'); return; }
      setRates(settings.data);
      const next = new Date(month + '-01T00:00:00Z');
      next.setUTCMonth(next.getUTCMonth() + 1);
      const entries: Entry[] = [];
      const firstSalary = settings.data.opening_month ? new Date(settings.data.opening_month + 'T00:00:00Z') : null;
      firstSalary?.setUTCMonth(firstSalary.getUTCMonth() + 1);
      const firstEntry = settings.data.opening_month ?? month + '-01';
      for (let offset = 0; ; offset += 250) {
        const result = await supabase.from('private_sales_entries').select('id,earned_on,reference,kind,basis,paid')
          .gte('earned_on', firstEntry).lt('earned_on', next.toISOString().slice(0, 10))
          .order('earned_on', { ascending: false }).order('id').range(offset, offset + 249);
        if (!active) return;
        if (result.error) { setError('Could not load this month’s entries.'); return; }
        entries.push(...result.data);
        if (result.data.length < 250) break;
      }
      const settlements: SalesPayment[] = [];
      for(let offset=0;;offset+=250) {
        const result=await supabase.from('private_sales_payments').select('id,entry_id,paid_on,amount,reference').order('paid_on').order('id').range(offset,offset+249);
        if(!active)return;
        if(result.error){setError('Could not load commission payments.');return;}
        settlements.push(...result.data);if(result.data.length<250)break;
      }
      setPayments(settlements);
      setRows(entries);
      setLoaded(month);
    };
    void read();
    return () => { active = false; };
  }, [month, refresh]);

  const deleteEntry = async (row: Entry) => {
    if (busy || !window.confirm('Delete ' + row.reference + ' dated ' + row.earned_on + ' (' + money.format(row.kind === 'advance' ? row.basis : rates ? commission(row, rates) / 100 : 0) + ')? This will recalculate this month and later carry-forwards.')) return;
    setBusy(true); setError('');
    try {
      const result = await supabase.from('private_sales_entries').delete().eq('id', row.id).select('id').single();
      if (result.error) throw result.error;
      if (editing === row.id) { setEditing(null); setOpenForm(null); }
      setLoaded(''); setRefresh(n => n + 1);
    } catch { setError('Could not delete the entry. Please try again.'); }
    finally { setBusy(false); }
  };
  const reset = () => { setEditing(null); setReference(''); setBasis(''); setPaid(false); };
  const startEntry = (type: Kind) => {
    reset();
    setOpenForm('entry');
    setKind(type);
    setDate(today().startsWith(month + '-') ? today() : month + '-01');
    setError('');
    requestAnimationFrame(() => document.getElementById('sales-entry-reference')?.focus());
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !reference.trim() || !date.startsWith(month + '-')) return;
    setBusy(true); setError('');
    try {
      const values = { earned_on: date, reference: reference.trim(), kind, basis: kind === 'agreement' ? 1 : Number(basis), paid: kind === 'advance' ? false : paid };
      const table = supabase.from('private_sales_entries');
      const result = await (editing ? table.update(values).eq('id', editing) : table.insert(values)).select('id').single();
      if (result.error) throw result.error;
      reset(); setOpenForm(null); setLoaded(''); setRefresh(n => n + 1);
    } catch { setError('Could not save the entry. Please try again.'); }
    finally { setBusy(false); }
  };

  const receivedFor = (id:string) => payments.filter(p=>p.entry_id===id).reduce((sum,p)=>sum+cents(p.amount),0);
  const remainingFor = (entry:Entry) => rates ? Math.max(0,commission(entry,rates)-(entry.paid ? commission(entry,rates) : receivedFor(entry.id))) : 0;
  const savePayment = async (event:FormEvent) => {
    event.preventDefault();if(busy)return;
    if(!paymentDate.startsWith(month+'-')){setError('Select a payment date in the reporting month.');return;}
    setBusy(true);setError('');
    try{const result=await supabase.from('private_sales_payments').insert({entry_id:paymentEntry,paid_on:paymentDate,amount:Number(paymentAmount),reference:paymentReference.trim()}).select('id').single();if(result.error)throw result.error;setOpenForm(null);setPaymentAmount('');setPaymentReference('');setLoaded('');setRefresh(n=>n+1);}
    catch(failure){setError(failure instanceof Error ? failure.message : 'Could not save payment. Check remaining commission and avoid duplicates.');}
    finally{setBusy(false);}
  };
  const deletePayment = async (payment:SalesPayment) => {
    if(busy || !window.confirm('Remove payment '+payment.reference+' on '+payment.paid_on+' ('+money.format(payment.amount)+')? Later carry-forwards will recalculate.'))return;
    setBusy(true);setError('');try{const result=await supabase.from('private_sales_payments').delete().eq('id',payment.id).select('id').single();if(result.error)throw result.error;setLoaded('');setRefresh(n=>n+1);}catch{setError('Could not remove payment.');}finally{setBusy(false);}
  };

  const startMonth = rates?.opening_month?.slice(0, 7);
  const openingOnly = Boolean(startMonth && month <= startMonth);
  const monthRows = rows.filter(row => row.earned_on.startsWith(month + '-'));
  const account = rates ? reconcile(month, rows, rates, payments) : null;
  const salary = account?.salary ?? 0;
  const opening = account?.opening ?? 0;
  const total = account?.earned ?? 0;
  const advances = account?.advances ?? 0;
  const paidCommission = account?.paid ?? 0;
  const gross = salary + total;
  const balance = account?.closing ?? 0;
  const possibleDuplicates = monthRows.filter((row, i) => monthRows.findIndex(other => other.earned_on === row.earned_on && other.kind === row.kind && Number(other.basis) === Number(row.basis)) !== i);
  const reconciliation = rates ? [
    [month === startMonth ? 'Opening balance' : 'Balance brought forward', Math.max(0, opening)],
    ['Base salary', salary],
    ['Commission earned', total],
    ['Total available', Math.max(0, opening) + gross],
    ['Less: excess deductions brought forward', Math.max(0, -opening)],
    ['Less: advances received', advances],
    ['Less: commission already paid', paidCommission],
    ['Month-end amount payable', Math.max(0, balance)],
    ['Excess deductions carried to next month', Math.max(0, -balance)],
  ] as const : [];
  const advancePreview = balance - cents(Number(advanceAmount) || 0);
  const commissionPreview = rates ? commission({ id: '', earned_on: date, reference, kind, basis: Number(basis) || 0, paid }, rates) : 0;
  const saveNewAdvance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const received = String(fields.get('received') ?? '');
    const paymentReference = String(fields.get('reference') ?? '').trim();
    if (!received.startsWith(month + '-') || !paymentReference) {
      setError('Enter a payment reference and a received date in the reporting month.');
      return;
    }
    setBusy(true); setError('');
    try {
      const result = await supabase.from('private_sales_entries').insert({
        earned_on: received, reference: paymentReference, kind: 'advance', basis: Number(advanceAmount), paid: false,
      }).select('id').single();
      if (result.error) throw result.error;
      setAdvanceReference(''); setAdvanceAmount(''); setOpenForm(null); setLoaded(''); setRefresh(n => n + 1);
    } catch { setError('Could not save the advance. Please try again.'); }
    finally { setBusy(false); }
  };
  const exportReport = async (format: 'pdf' | 'xlsx') => {
    if (!rates || reportBusy) return;
    const from = reportFrom || startMonth || month;
    const to = reportTo || month;
    if (from > to || (startMonth && from < startMonth) || monthIndex(to) - monthIndex(from) > 119) {
      setError('Choose a valid range from the opening month onward, up to 120 months.'); return;
    }
    setReportBusy(true); setError('');
    try {
      const next = new Date(to + '-01T00:00:00Z'); next.setUTCMonth(next.getUTCMonth() + 1);
      const all: Entry[] = [];
      for (let offset = 0; ; offset += 250) {
        const result = await supabase.from('private_sales_entries').select('id,earned_on,reference,kind,basis,paid')
          .gte('earned_on', rates.opening_month ?? from + '-01').lt('earned_on', next.toISOString().slice(0, 10))
          .order('earned_on').order('id').range(offset, offset + 249);
        if (result.error) throw result.error;
        all.push(...result.data); if (result.data.length < 250) break;
      }
      const allPayments: SalesPayment[] = [];
      for(let offset=0;;offset+=250){const result=await supabase.from('private_sales_payments').select('id,entry_id,paid_on,amount,reference').gte('paid_on',rates.opening_month ?? from+'-01').lt('paid_on',next.toISOString().slice(0,10)).order('paid_on').order('id').range(offset,offset+249);if(result.error)throw result.error;allPayments.push(...result.data);if(result.data.length<250)break;}
      const summary: (string | number)[][] = [['Month', 'Opening payable', 'Excess brought forward', 'Salary', 'Commission earned', 'Advances received', 'Commission paid', 'Closing payable', 'Excess carried forward']];
      const pdfMonths: SalesPdfMonth[] = [];
      const statement: (string | number | null)[][] = [['Date','Reference','Activity','Credit (AED)','Debit (AED)','Payable (AED)','Excess deduction (AED)']];
      let running = reconcile(from, all, rates, allPayments).opening;
      statement.push([from+'-01','Brought forward','Opening',Math.max(0,running)/100,Math.max(0,-running)/100,Math.max(0,running)/100,Math.max(0,-running)/100]);
      const current = new Date(from + '-01T00:00:00Z');
      while (current.toISOString().slice(0, 7) <= to) {
        const m = current.toISOString().slice(0, 7);
        const entries = all.filter(row => row.earned_on.startsWith(m + '-'));
        const calculated = reconcile(m, all, rates, allPayments);
        const {salary, earned, advances, paid, closing, amounts} = calculated;
        if (salary) { running += salary; statement.push([m+'-01','Full monthly salary','Salary',salary/100,0,Math.max(0,running)/100,Math.max(0,-running)/100]); }
        const events = [
          ...entries.map(row=>({date:row.earned_on,id:row.id,reference:row.reference,type:kinds[row.kind],credit:row.kind==='advance'?0:commission(row,rates),debit:row.kind==='advance'?cents(row.basis):row.paid?commission(row,rates):0})),
          ...allPayments.filter(p=>p.paid_on.startsWith(m+'-')).map(p=>({date:p.paid_on,id:p.id,reference:p.reference+' / '+(all.find(e=>e.id===p.entry_id)?.reference || p.entry_id),type:'Commission payment received',credit:0,debit:cents(p.amount)})),
        ].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
        for(const event of events){running+=event.credit-event.debit;statement.push([event.date,event.reference,event.type,event.credit/100,event.debit/100,Math.max(0,running)/100,Math.max(0,-running)/100]);}
        summary.push([m, ...amounts.map(n => n / 100)]);
        pdfMonths.push({ month: m, amounts: amounts.map(n => n / 100), transactions: entries.map(row => ({
          date: row.earned_on, reference: row.reference, type: kinds[row.kind],
          eligible: row.kind === 'advance' || row.kind === 'agreement' ? null : row.basis,
          commission: row.kind === 'advance' ? 0 : commission(row, rates) / 100,
          advance: row.kind === 'advance' ? row.basis : 0,
          status: paymentStatus(row,rates,allPayments,m+'-31'),
        })).concat(allPayments.filter(p=>p.paid_on.startsWith(m+'-')).map(p=>({date:p.paid_on,reference:p.reference+' / '+(all.find(e=>e.id===p.entry_id)?.reference || p.entry_id),type:'Commission payment received',eligible:null,commission:0,advance:0,payment:Number(p.amount),status:'Received'}))) });
        current.setUTCMonth(current.getUTCMonth() + 1);
      }
      const filename = 'Private-sales-' + from + '-to-' + to;
      if (format === 'pdf') downloadSalesPdf({ from, to, generated: today(), months: pdfMonths }, filename + '.pdf');
      else {
        const xlsx = await import('xlsx'); const book = xlsx.utils.book_new();
        const first = pdfMonths[0].amounts, last = pdfMonths[pdfMonths.length-1].amounts;
        const sum = (i:number) => pdfMonths.reduce((n,m)=>n+cents(m.amounts[i]),0)/100;
        xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([
          ['PRIVATE ACCOUNT RECONCILIATION','AED'],['Period',from+' to '+to],
          ['Opening payable',first[0]],['Opening excess deduction',first[1]],
          ['Salary earned',sum(2)],['Commission earned',sum(3)],['Advances / payments received',sum(4)],
          ['Commission payments / legacy settlements',sum(5)],['Closing payable',last[6]],['Excess to next month',last[7]],
          ['Check: opening + salary + commission - payments - closing',Math.round((first[0]-first[1]+sum(2)+sum(3)-sum(4)-sum(5)-last[6]+last[7])*100)/100],
          ['Closing commission',all.filter(e=>e.earned_on>=from+'-01'&&e.kind==='closing').reduce((n,e)=>n+commission(e,rates),0)/100],
          ['Sourcing commission',all.filter(e=>e.earned_on>=from+'-01'&&e.kind==='sourcing').reduce((n,e)=>n+commission(e,rates),0)/100],
          ['Agreement fees',all.filter(e=>e.earned_on>=from+'-01'&&e.kind==='agreement').reduce((n,e)=>n+commission(e,rates),0)/100],
        ]),'Period overview');
        xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet(summary), 'Monthly summary');
        xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet(statement), 'Running statement');
        xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([
          ['Accounting basis','Explanation'],
          ['Opening',String(rates.opening_balance)+' at '+rates.opening_month+'; no salary for that month.'],
          ['Salary','Full monthly entitlement, not prorated or bank-confirmed. Future months are projections.'],
          ['Commission basis','Manually entered eligible amount; not automatically reconciled to client collections.'],
          ['Payment recording','Enter each receipt once: as an advance OR as a dated commission payment. Do not enter the same money in both places.'],
          ['Commission payments','Dated partial/full commission payments reduce the balance in their received month. Existing legacy paid entries remain fully settled in the earned month.'],
          ['Historical reports','Recalculated from current entries and rates; not locked signed-off accounts.'],
          ['Outstanding balance','Includes all unpaid prior balances. Closing balances must not be added together.'],
        ]),'Read me');
        xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
          ['Date', 'Reference', 'Type', 'Eligible amount (AED)', 'Commission (AED)', 'Advance (AED)', 'Status'],
          ...all.filter(row => row.earned_on >= from + '-01').map(row => [row.earned_on, row.reference, kinds[row.kind],
            row.kind === 'advance' || row.kind === 'agreement' ? null : row.basis,
            row.kind === 'advance' ? null : commission(row, rates) / 100,
            row.kind === 'advance' ? row.basis : null, paymentStatus(row,rates,allPayments,to+'-31')]),
        ]), 'Transactions');
        xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([['Date received','Commission reference','Payment reference','Amount received (AED)'],...allPayments.filter(p=>p.paid_on>=from+'-01').map(p=>[p.paid_on,all.find(e=>e.id===p.entry_id)?.reference || p.entry_id,p.reference,Number(p.amount)])]),'Commission payments');
        for (const name of book.SheetNames) {
          const sheet = book.Sheets[name];
          const range = xlsx.utils.decode_range(sheet['!ref'] || 'A1');
          sheet['!cols'] = Array.from({length: range.e.c + 1}, (_,i) => ({wch: name === 'Read me' ? (i === 0 ? 24 : 115) : name === 'Period overview' ? (i === 0 ? 66 : 24) : i === 1 ? 42 : 23}));
          if (name !== 'Period overview' && name !== 'Read me') sheet['!autofilter'] = {ref: sheet['!ref'] || 'A1'};
          for (const key of Object.keys(sheet)) if (!key.startsWith('!') && sheet[key]?.t === 'n') sheet[key].z = '#,##0.00';
        }
        xlsx.writeFile(book, filename + '.xlsx');
      }
    } catch { setError('Could not generate the report. Please try again.'); }
    finally { setReportBusy(false); }
  };

  return <section className="private-sales">
    <h1>My Sales &amp; Commission</h1>
    <FinancialHistory privateLedger revision={refresh} />
    <p>Private to your app account. Figures are in AED.</p>
    <details><summary>How this account is calculated</summary>
      <p>Opening balance + full monthly salary + earned commission − money received − commission marked paid = closing balance. A positive balance is payable to you; an excess deduction carries separately.</p>
      <p>Salary is a full-month entitlement, not daily accrual. Future months are projections. Commissions use the eligible amount entered manually. Record each payment once: as an advance OR as a dated commission payment.</p>
      <p>Record partial or full commission receipts with their actual date and reference. Existing legacy paid entries remain settled in the earned month. Payments are not automatically bank-reconciled. Reports recalculate from current entries and rates.</p>
    </details>
    {possibleDuplicates.length > 0 && <p role="status">Review {possibleDuplicates.length} possible duplicate entries with the same date, type and amount. They have not been removed.</p>}
    <label>Reporting month <input type="month" value={month} min={startMonth} disabled={busy} onChange={e => {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value) || (startMonth && e.target.value < startMonth)) return;
      setAdvanceAmount(''); setAdvanceReference(''); setAdvanceDate(e.target.value + '-01'); setOpenForm(null); setMonth(e.target.value); setDate(e.target.value + '-01'); setError(''); setLoaded(''); reset();
    }} /></label>
    {error && <p role="alert">{error}</p>}
    {(!rates || loaded !== month) ? (!error && <p role="status">Loading your ledger…</p>) : <>
      <fieldset disabled={reportBusy || busy}>
        <legend>Download report</legend>
        <div className="private-sales-fields">
          <label>From month<input type="month" min={startMonth} value={reportFrom || startMonth || month} onChange={e => setReportFrom(e.target.value)} /></label>
          <label>To month<input type="month" min={reportFrom || startMonth} value={reportTo || month} onChange={e => setReportTo(e.target.value)} /></label>
        </div>
        <button type="button" onClick={() => void exportReport('pdf')}>{reportBusy ? 'Preparing report…' : 'Download PDF'}</button>
        <button type="button" onClick={() => void exportReport('xlsx')}>Download Excel</button>
      </fieldset>
      <div className="private-sales-actions">
        <button type="button" disabled={busy || !rows.some(row=>row.kind!=='advance' && remainingFor(row)>0)} onClick={()=>{setOpenForm('payment');setPaymentEntry(rows.find(row=>row.kind!=='advance' && remainingFor(row)>0)?.id || '');setPaymentDate(today().startsWith(month+'-')?today():month+'-01');}}>+ Record commission payment</button>
        <button type="button" disabled={busy || openingOnly} aria-expanded={openForm === 'entry' && kind !== 'advance'} onClick={() => { if (openForm === 'entry' && kind !== 'advance' && !editing) setOpenForm(null); else startEntry('closing'); }}>+ Record commission</button>
        <button type="button" disabled={busy || openingOnly} aria-expanded={openForm === 'advance'} onClick={() => { if (openForm === 'advance') { setOpenForm(null); return; } setOpenForm('advance'); requestAnimationFrame(() => document.getElementById('sales-advance-amount')?.focus()); }}>+ Record advance</button>

      </div>
      <div className="private-sales-totals">
        <div>Opening balance<strong>{money.format(Math.max(0, opening) / 100)}</strong></div>
        <div>Gross earnings<strong>{money.format(gross / 100)}</strong></div>
        <div>Advances received<strong>{money.format(advances / 100)}</strong></div>
        <div>Remaining payable<strong>{money.format(Math.max(0, balance) / 100)}</strong></div>
        <div>Excess deductions carried forward<strong>{money.format(Math.max(0, -balance) / 100)}</strong></div>
      </div>
      <div className="private-sales-table">
        <h2>Month-end reconciliation</h2>
        <p>{openingOnly ? 'Opening balance less payments received. No salary is added for this month. Any excess deductions carry into the next month.' : 'Previous balance plus salary and earned commission, less advances and commissions already paid. The closing balance carries into the next month.'}</p>
        <table><tbody>{reconciliation.map(([label, amount]) =>
          <tr key={label}><th scope="row">{label}</th><td>{money.format(amount / 100)}</td></tr>
        )}</tbody></table>
      </div>
      <div className="private-sales-forms">
      {openForm==='payment' && <form onSubmit={savePayment}><h2>Record commission payment</h2><p>Use money actually received. Do not also record this receipt as an advance.</p><label>Commission<select required value={paymentEntry} onChange={event=>setPaymentEntry(event.target.value)}>{rows.filter(row=>row.kind!=='advance' && !row.paid && remainingFor(row)>0).map(row=><option key={row.id} value={row.id}>{row.reference} · {row.earned_on} · Remaining {money.format(remainingFor(row)/100)}</option>)}</select></label><label>Date received<input required type="date" value={paymentDate} onChange={event=>setPaymentDate(event.target.value)} /></label><label>Amount received (AED)<input required type="number" min="0.01" max={(remainingFor(rows.find(row=>row.id===paymentEntry) || {id:'',earned_on:'',reference:'',kind:'advance',basis:0,paid:false})/100).toFixed(2)} step="0.01" value={paymentAmount} onChange={event=>setPaymentAmount(event.target.value)} /></label><label>Bank / payment reference<input required maxLength={200} value={paymentReference} onChange={event=>setPaymentReference(event.target.value)} /></label><button disabled={busy}>Save payment</button><button type="button" disabled={busy} onClick={()=>setOpenForm(null)}>Cancel</button></form>}

      {openForm === 'entry' && <form onSubmit={save}>
        <h2>{kind === 'advance' ? (editing ? 'Edit advance' : 'Record advance') : (editing ? 'Edit commission' : 'Record commission')}</h2>
        <p>{kind === 'advance' ? 'Use the date you received the money. The advance reduces this month’s balance. Use a bank transfer reference or a short note such as “November salary advance”.' : 'Enter the eligible amount for closing or sourcing. For agreements, record one entry per agreement.'} Record each payment once.</p>
        <div className="private-sales-fields">
          <label>{kind === 'advance' ? 'Date received' : 'Earned date'}<input required type="date" value={date} min={month + '-01'} onChange={e => setDate(e.target.value)} /></label>
          <label>{kind === 'advance' ? 'Payment reference' : 'Client or agreement reference'}<input id="sales-entry-reference" required maxLength={200} value={reference} onChange={e => setReference(e.target.value)} /></label>
          {kind !== 'advance' && <label>Commission type<select value={kind} onChange={e => setKind(e.target.value as Kind)}>
            <option value="closing">Closing ({rates.closing_rate * 100}%)</option>
            <option value="sourcing">Sourcing ({rates.sourcing_rate * 100}%)</option>
            <option value="agreement">Agreement prepared ({money.format(rates.agreement_fee)})</option>
          </select></label>}
          {kind !== 'agreement' && <label>{kind === 'advance' ? 'Advance received (AED)' : 'Eligible amount (AED)'}<input required type="number" min="0.01" max="9999999999.99" step="0.01" value={basis} onChange={e => setBasis(e.target.value)} /></label>}
          {kind !== 'advance' && editing && rows.find(row=>row.id===editing)?.paid && <label><input type="checkbox" checked={paid} onChange={e => setPaid(e.target.checked)} /> Legacy settlement in earned month</label>}
        </div>
        {date && !date.startsWith(month + '-') && <p>Select a date in the reporting month.</p>}
        {kind !== 'advance' && <p aria-live="polite"><strong>Calculated commission: {money.format(commissionPreview / 100)}</strong></p>}
        <button disabled={busy || !date.startsWith(month + '-')}>{busy ? 'Saving…' : kind === 'advance' ? 'Save advance' : 'Save commission'}</button>
        <button type="button" disabled={busy} onClick={() => setOpenForm(null)}>Cancel</button>
      </form>}
      {openForm === 'advance' && <form key={month} onSubmit={saveNewAdvance}>
        <h2>Record advance</h2>
        <p>Record money already received. Each advance reduces the balance for its received month.</p>
        <label>Date received<input required name="received" type="date" min={month + '-01'} value={advanceDate} onChange={e => setAdvanceDate(e.target.value)} /></label>
        <label>Payment reference<input required name="reference" value={advanceReference} onChange={e => setAdvanceReference(e.target.value)} maxLength={200} placeholder="Bank transfer reference or short note" /></label>
        <label>Amount received (AED)<input required id="sales-advance-amount" type="number" min="0.01" max="9999999999.99" step="0.01" value={advanceAmount} onChange={e => setAdvanceAmount(e.target.value)} /></label>
        <p aria-live="polite"><strong>{advancePreview < 0 ? 'Projected overpayment' : 'Remaining payable after this advance'}: {money.format(Math.abs(advancePreview) / 100)}</strong></p>
        <button disabled={busy}>{busy ? 'Saving…' : 'Save advance'}</button>
        <button type="button" disabled={busy} onClick={() => setOpenForm(null)}>Cancel</button>
      </form>}
      </div>
      {monthRows.length === 0 ? <p>No commission or advance entries this month.</p> : <div className="private-sales-table"><table>
        <thead><tr><th>Date</th><th>Reference</th><th>Type</th><th>Eligible amount</th><th>Commission earned</th><th>Advance received</th><th>Commission received to month-end</th><th>Commission remaining</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{monthRows.map(row => <tr key={row.id}><td data-label="Date">{row.earned_on}</td><td data-label="Reference">{row.reference}</td><td data-label="Type">{kinds[row.kind]}</td>
          <td data-label="Eligible amount">{row.kind === 'agreement' || row.kind === 'advance' ? '—' : money.format(row.basis)}</td><td data-label="Commission earned">{row.kind === 'advance' ? '—' : money.format(commission(row, rates) / 100)}</td><td data-label="Advance received">{row.kind === 'advance' ? money.format(row.basis) : '—'}</td>
          <td data-label="Commission received to month-end">{row.kind==='advance' ? '—' : money.format((row.paid ? commission(row,rates) : payments.filter(p=>p.entry_id===row.id && p.paid_on<=month+'-31').reduce((sum,p)=>sum+cents(p.amount),0))/100)}</td><td data-label="Commission remaining">{row.kind==='advance' ? '—' : money.format(Math.max(0,commission(row,rates)-(row.paid ? commission(row,rates) : payments.filter(p=>p.entry_id===row.id && p.paid_on<=month+'-31').reduce((sum,p)=>sum+cents(p.amount),0)))/100)}</td><td data-label="Status">{paymentStatus(row,rates,payments,month+'-31')}</td><td data-label="Action"><button type="button" disabled={busy} onClick={() => {
            setOpenForm('entry'); setEditing(row.id); setDate(row.earned_on); setReference(row.reference); setKind(row.kind);
            setBasis(String(row.basis)); setPaid(row.paid);
            requestAnimationFrame(() => document.getElementById('sales-entry-reference')?.focus());
          }}>Edit</button> <button type="button" disabled={busy || receivedFor(row.id)>0} title={receivedFor(row.id)>0 ? "Remove linked payments before deleting this commission." : undefined} onClick={() => void deleteEntry(row)}>Delete</button></td></tr>)}</tbody>
      </table></div>}
      <div className="private-sales-table"><h2>Commission payments received this month</h2><p>Each payment reduces the balance in its received month. Corrections remain in Change history.</p>{payments.filter(p=>p.paid_on.startsWith(month+'-')).length===0 ? <p>No dated commission payments this month.</p> : <table><thead><tr><th>Date</th><th>Commission</th><th>Payment reference</th><th>Received (AED)</th><th>Action</th></tr></thead><tbody>{payments.filter(p=>p.paid_on.startsWith(month+'-')).map(p=><tr key={p.id}><td>{p.paid_on}</td><td>{rows.find(row=>row.id===p.entry_id)?.reference || p.entry_id}</td><td>{p.reference}</td><td>{money.format(p.amount)}</td><td><button type="button" disabled={busy} onClick={()=>void deletePayment(p)}>Remove payment</button></td></tr>)}</tbody></table>}</div>
    </>}
  </section>;
}
