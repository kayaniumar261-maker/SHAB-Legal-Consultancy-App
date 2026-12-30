import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const source=ts.transpileModule(fs.readFileSync('src/components/cases/CaseForm.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function setup({draft={},record=null,fail=false,online=true}={}) {
  const states=[];let cursor=0,removed=0;const saved=[];
  const react={useState(initial){const i=cursor++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return[states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useEffect(){},useMemo(fn){return fn();}};
  const jsx=(type,props)=>({type,props:props||{}});
  const mod={exports:{}};
  const deps={'react':react,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({},{get:()=>()=>null}),'../../i18n/locale':{tr:x=>x,useLocale:()=> 'en'},'../../hooks/useAuth':{useAuth:()=>({user:{id:'owner'}})},'../../hooks/useOnlineStatus':{useOnlineStatus:()=>online},'../../utils/draftStorage':{draftKeyForUser:()=> 'draft'},'./CaseForm.css':{},'./ConflictScreen':{ConflictScreen:()=>null}};
  vm.runInNewContext(source,{module:mod,exports:mod.exports,require:name=>{if(name in deps)return deps[name];throw Error(name);},window:{localStorage:{getItem:()=>JSON.stringify(draft),removeItem(){removed++;}}},requestAnimationFrame:fn=>fn(),document:{getElementById:()=>null},Date,console});
  const props={caseRecord:record,clients:[{id:'client',full_name:'Client'}],staff:[{id:'staff',full_name:'Staff'}],loading:false,submitLabel:'Create Case',onSubmit:async value=>{if(fail)throw Error('Save failed');saved.push(value);}};
  function render(){cursor=0;const root=mod.exports.CaseForm(props);function expand(node){if(!node||typeof node!=='object')return node;if(Array.isArray(node))return node.map(expand);if(typeof node.type==='function')return expand(node.type(node.props));return {...node,props:{...node.props,children:expand(node.props.children)}};}return expand(root);}
  return {render,saved,removed:()=>removed};
}
function nodes(root,predicate){const all=[];function visit(n){if(!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(visit);return;}if(predicate(n))all.push(n);visit(n.props?.children);}visit(root);return all;}
const essentials={client_id:'client',case_type:'Civil dispute',assigned_staff_id:'staff',description:'Client needs assistance'};
{
 const h=setup({draft:essentials}),root=h.render();
 assert.equal(nodes(root,n=>n.type==='details').length,2);
 for(const id of ['client_id','case_type','opponent_name','assigned_staff_id','priority','description','limitation_date','next_action_at'])assert.equal(nodes(root,n=>n.props?.id===id).length,1,id);
 for(const id of ['judge_name','department','recovered_amount','ai_summary','is_archived'])assert.equal(nodes(root,n=>n.props?.id===id).length,0,id+' hidden at intake');
 await root.props.onSubmit({preventDefault(){}});assert.equal(h.saved.length,1);assert.equal(h.saved[0].assigned_staff_id,'staff');assert.equal(h.saved[0].status,'open');assert.equal(h.saved[0].currency,'AED');assert.equal(h.removed(),1);
}
{
 const h=setup({draft:essentials,fail:true});await h.render().props.onSubmit({preventDefault(){}});assert.equal(h.removed(),0,'failed save preserves draft');assert.equal(nodes(h.render(),n=>n.props?.role==='alert').length,1);
}
{
 const h=setup({draft:{...essentials,assigned_staff_id:''}});await h.render().props.onSubmit({preventDefault(){}});assert.equal(h.saved.length,0,'responsible staff remains required');
}
{
 const h=setup({draft:{...essentials,claim_amount:'12000',internal_notes:'Existing draft notes'}});let root=h.render();const full=nodes(root,n=>n.type==='button'&&n.props.children==='Full record (optional)')[0];full.props.onClick();root=h.render();assert.ok(nodes(root,n=>n.props?.className==='case-form-navigation').length);await root.props.onSubmit({preventDefault(){}});assert.equal(h.saved[0].claim_amount,12000);assert.equal(h.saved[0].internal_notes,'Existing draft notes');
}
{
 const h=setup({draft:{...essentials,claim_amount:'8500',legal_strategy:'Retain existing strategy'},record:{id:'existing',...essentials}});const root=h.render();assert.equal(nodes(root,n=>n.type==='h3'&&n.props.children==='Case essentials').length,0);await root.props.onSubmit({preventDefault(){}});assert.equal(h.saved[0].claim_amount,8500);assert.equal(h.saved[0].legal_strategy,'Retain existing strategy');
}
{
 const h=setup({draft:essentials,online:false});assert.equal(nodes(h.render(),n=>n.type==='button'&&n.props.type==='submit')[0].props.disabled,true);
}
const page=fs.readFileSync('src/pages/CaseFormPage.tsx','utf8');assert.match(page,/throw submitError;/,'page must propagate save failure to draft owner');
console.log('Case intake passed: essentials, optional deadlines, required staff, payload defaults, failed-save draft retention, advanced draft preservation, edit preservation and offline submission.');
