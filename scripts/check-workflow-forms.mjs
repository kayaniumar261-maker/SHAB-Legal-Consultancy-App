import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const compile=file=>ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const util={exports:{}};vm.runInNewContext(compile('src/utils/workflowEntry.ts'),{module:util,exports:util.exports,Date});
function harness(file,name,props,deps={},draft={}) {
 let cursor=0;const states=[],effects=[],prior=[];let removed=0;
 const react={useState(initial){const i=cursor++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return[states[i],value=>states[i]=typeof value==='function'?value(states[i]):value];},useMemo:fn=>fn(),useEffect(fn,values){const i=cursor++;if(!prior[i]||values.some((v,j)=>v!==prior[i][j])){prior[i]=values;effects.push(fn);}}};
 const jsx=(type,props)=>({type,props:props||{}});const m={exports:{}};
 const dependencies={'react':react,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({},{get:()=>()=>null}),'../../i18n/locale':{tr:(x)=>x,useLocale:()=> 'en'},'../../hooks/useOnlineStatus':{useOnlineStatus:()=>true},'../../hooks/useAuth':{useAuth:()=>({user:{id:'user'}})},'../../utils/draftStorage':{draftKeyForUser:()=> 'draft'},'../../utils/workflowEntry':util.exports,'../SearchableCaseSelect':{SearchableCaseSelect:props=>jsx('case-picker',props)},...deps};
 vm.runInNewContext(compile(file),{module:m,exports:m.exports,require:key=>key.endsWith('.css')?{}:key in dependencies?dependencies[key]:(()=>{throw Error(key)})(),window:{addEventListener(){},removeEventListener(){},localStorage:{getItem:()=>Object.keys(draft).length?JSON.stringify(draft):null,setItem(){},removeItem(){removed++;}}},document:{body:{style:{overflow:''}}},Date,console});
 const expand=n=>{if(!n||typeof n!=='object')return n;if(Array.isArray(n))return n.map(expand);if(typeof n.type==='function')return expand(n.type(n.props));return {...n,props:{...n.props,children:expand(n.props.children)}};};
 return{render(){cursor=0;return expand(m.exports[name](props));},async effects(){while(effects.length)effects.shift()();for(let i=0;i<12;i++)await Promise.resolve();},removed:()=>removed};
}
function find(root,predicate){const result=[];function visit(n){if(!n||typeof n!=='object')return;if(Array.isArray(n))return n.forEach(visit);if(predicate(n))result.push(n);visit(n.props?.children);}visit(root);return result;}
const form=root=>find(root,n=>n.type==='form')[0];
{
 let saved=0;const h=harness('src/components/clients/ClientFormModal.tsx','ClientFormModal',{open:true,loading:false,onClose(){},onSave:async()=>{saved++;}},{'../../services/clientService':{findClientContactMatches:async()=>[{id:'existing',full_name:'Existing client',company_name:null}]}},{full_name:'Client',email:'a@example.invalid',phone:''});
 let root=h.render();assert.equal(find(root,n=>n.type==='details').length,1);await form(root).props.onSubmit({preventDefault(){}});assert.equal(saved,0,'duplicate must be reviewed');root=h.render();const acknowledgement=find(root,n=>n.type==='input'&&n.props.type==='checkbox')[0];acknowledgement.props.onChange({target:{checked:true}});await form(h.render()).props.onSubmit({preventDefault(){}});assert.equal(saved,1);assert.equal(h.removed(),1);
}
{
 let result;const h=harness('src/components/tasks/TaskFormModal.tsx','TaskFormModal',{open:true,clients:[{id:'client',full_name:'Client'}],cases:[{id:'case',client_id:'client',case_number:'C1',case_type:'Civil'}],staff:[],onClose(){},loading:false,onSave:async(_id,payload)=>result=payload},{},{title:'Task',due_at:'2026-12-01',due_time:'09:30'});
 let root=h.render();find(root,n=>n.type==='case-picker')[0].props.onChange('case');root=h.render();await form(root).props.onSubmit({preventDefault(){}});assert.equal(result.case_id,'case');assert.equal(result.client_id,'client');assert.equal(result.due_at,'2026-12-01T05:30:00.000Z');assert.equal(result.created_by,'user');
}
{
 const options=[{id:'case',case_number:'C1',client_name:'Client',client_id:'client',court:'Dubai Court',responsible_lawyer_id:'lawyer',assigned_staff_id:'staff'}];
 const deps={'../../services/hearingService':{getCaseOptions:async()=>options,getStaffOptions:async()=>[{id:'lawyer',full_name:'Lawyer'}]}};
 const h=harness('src/components/hearings/HearingFormModal.tsx','HearingFormModal',{preselectedCaseId:'case',onClose(){},onSave:async()=>{}},deps);
 h.render();await h.effects();h.render();await h.effects();let root=h.render();assert.equal(find(root,n=>n.props?.id==='court')[0].props.value,'Dubai Court');assert.equal(find(root,n=>n.props?.id==='assigned_staff_id')[0].props.value,'lawyer');assert.equal(find(root,n=>n.props?.id==='outcome').length,0,'new scheduling hides result');
 let edited; const edit=harness('src/components/hearings/HearingFormModal.tsx','HearingFormModal',{hearing:{id:'hearing',case_id:'case',assigned_staff_id:'staff',title:'Hearing',court:'Existing Court',hearing_at:'2026-11-30T08:00:00Z',status:'Scheduled'},recordResult:true,onClose(){},onSave:async value=>{edited=value;}},deps);edit.render();await edit.effects();root=edit.render();assert.equal(find(root,n=>n.props?.id==='court')[0].props.value,'Existing Court','existing court preserved');assert.equal(find(root,n=>n.type==='details')[0].props.open,true,'result opens explicitly');assert.equal(find(root,n=>n.props?.id==='hearing_at')[0].props.value,'2026-11-30T12:00','edit renders UAE time');await form(root).props.onSubmit({preventDefault(){}});assert.equal(edited.hearing_at,'2026-11-30T08:00:00.000Z','saving retains the same instant');
}
console.log('Workflow forms passed: duplicate review/override, draft clearing only after save, searchable case linkage, exact UAE deadlines, hearing case defaults, existing court preservation and separate result entry.');
