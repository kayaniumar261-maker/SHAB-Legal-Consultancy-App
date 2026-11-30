import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import './FinancialHistory.css';

type Event = { id: number; recorded_at: string; table_name: string; record_id: string; action: string; actor_email: string | null; old_values: Record<string, unknown> | null; new_values: Record<string, unknown> | null; changed_columns: string[] };
const pageSize = 25;
const label = (value: string) => value.replace(/^private_sales_/, '').replace(/_/g, ' ');
const value = (data: unknown) => data === null || data === undefined ? '—' : typeof data === 'object' ? JSON.stringify(data) : String(data);
const timestamp = (date: string) => new Intl.DateTimeFormat('en-AE', { timeZone: 'Asia/Dubai', dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(date));

export function FinancialHistory({ privateLedger = false, revision = 0 }: { privateLedger?: boolean; revision?: number }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [events, setEvents] = useState<Event[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setPending(true); setError(''); setEvents([]);
    void (async () => {
      try {
        let query = supabase.from('financial_change_history').select('id,recorded_at,table_name,record_id,action,actor_email,old_values,new_values,changed_columns');
        query = privateLedger ? query.not('owner_id', 'is', null) : query.is('owner_id', null);
        const result = await query.order('recorded_at', { ascending: false }).order('id', { ascending: false }).range(page * pageSize, (page + 1) * pageSize);
        if (!active) return;
        if (result.error) throw result.error;
        setMore(result.data.length > pageSize); setEvents(result.data.slice(0, pageSize));
      } catch { if (active) setError('Could not load the change history. Please retry.'); }
      finally { if (active) setPending(false); }
    })();
    return () => { active = false; };
  }, [open, page, privateLedger, revision, reload]);
  return <details className="financial-history" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Change history</summary>
    <p>Before-and-after records of changes, retained when an entry is deleted. Times are UAE time. The initial snapshot marks when tracking began; earlier edits cannot be reconstructed. History covers all months.</p>
    <button type="button" disabled={pending} onClick={() => { setPage(0); setReload(n => n + 1); }}>Refresh history</button>
    {pending ? <p role="status">Loading history…</p> : error ? <p role="alert">{error}</p> : <>
      {!events.length && <p>No history available.</p>}
      <ol>{events.map(event => <li key={event.id}>
        <div><strong>{event.action === 'BASELINE' ? 'Initial snapshot' : event.action === 'INSERT' ? 'Created' : event.action === 'DELETE' ? 'Deleted' : 'Updated'} · {label(event.table_name)}</strong><time dateTime={event.recorded_at}>{timestamp(event.recorded_at)}</time></div>
        <p>{event.action === 'BASELINE' ? 'Tracking started' : event.actor_email || 'System / database operation'} · Reference: {value((event.new_values || event.old_values)?.reference || (event.new_values || event.old_values)?.invoice_number || event.record_id)}</p>
        <details><summary>View recorded values</summary><div className="financial-history-scroll"><table><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead><tbody>{(event.action === 'UPDATE' ? event.changed_columns : Object.keys(event.new_values || event.old_values || {})).filter(key => !['id','owner_id','updated_at'].includes(key)).map(key => <tr key={key}><th scope="row">{label(key)}</th><td>{value(event.old_values?.[key])}</td><td>{value(event.new_values?.[key])}</td></tr>)}</tbody></table></div></details>
      </li>)}</ol>
      <nav aria-label="History pages"><button type="button" disabled={page === 0} onClick={() => setPage(n => n - 1)}>Newer</button><span>Page {page + 1}</span><button type="button" disabled={!more} onClick={() => setPage(n => n + 1)}>Older</button></nav>
    </>}
  </details>;
}
