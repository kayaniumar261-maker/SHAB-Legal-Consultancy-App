import { useState } from 'react';
import { tr } from '../i18n/locale';
type Option={id:string;label:string;client_id?:string|null};
export function SearchableCaseSelect({id,value,options,onChange,disabled=false}:{id:string;value:string;options:Option[];onChange:(id:string)=>void;disabled?:boolean}) {
 const [search,setSearch]=useState('');
 const term=search.trim().toLocaleLowerCase();
 const filtered=options.filter(option=>option.id===value||option.label.toLocaleLowerCase().includes(term));
 return <div><input type="search" aria-label={tr('Search client name or case number')} placeholder={tr('Search client name or case number')} value={search} disabled={disabled} onChange={event=>setSearch(event.target.value)} /><select id={id} aria-label={tr('Case')} value={value} disabled={disabled} onChange={event=>{onChange(event.target.value);setSearch('');}}><option value="">{tr('No linked case')}</option>{filtered.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}</select>{!filtered.length&&<small>{tr('No matching cases')}</small>}</div>;
}
