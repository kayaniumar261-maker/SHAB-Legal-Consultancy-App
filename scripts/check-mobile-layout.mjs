// CSS layout regressions against representative hearing/form DOM, without real accounts or records.
import fs from 'node:fs';import assert from 'node:assert/strict';import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);const {chromium}=require('playwright');
assert.match(fs.readFileSync('src/layouts/AppLayout.tsx','utf8'),/className="app-shell"/);
const sheets=['src/pages/PracticeControls.css','src/index.css','src/styles/ActionControls.css','src/styles/MobileExperience.css','src/styles/MobileFormAccess.css','src/styles/MobileResponsive.css','src/styles/WorkspaceUsability.css','src/styles/CompactWorkspace.css','src/pages/Hearings.css','src/components/clients/ClientFormModal.css','src/components/tasks/TaskFormModal.css','src/components/hearings/HearingFormModal.css','src/pages/PrivateSales.css','src/components/cases/CaseBillingWorkspace.css','src/pages/Payments.css','src/pages/Cases.css','src/pages/CaseDetails.css','src/pages/Tasks.css'];
const styles=sheets.map(file=>'<style>'+fs.readFileSync(file,'utf8')+'</style>').join('');
const button=(text)=>'<button type="button">'+text+'</button>';
const fields=(cls,n=18)=>Array.from({length:n},(_,i)=>'<label class="'+cls+'"><span>Field '+(i+1)+'</span><input aria-label="Field '+i+'" value="Long example value" /></label>').join('');
const card='<article class="hearing-record-card"><div class="hearing-record-date"><span>NOV</span><strong>30</strong><small>01:43 PM</small></div><div class="hearing-record-main"><div class="hearing-record-heading"><div><div class="hearing-record-tags"><span class="hearing-type-tag">FINAL HEARING</span><span class="hearing-status-badge">COMPLETED</span></div><h3>Example Client With A Longer Name</h3><p>Court Hearing</p><p class="hearing-record-reference">Case number: <bdi>12345/2026</bdi></p></div></div><div class="hearing-record-meta"><div><span><small>Court</small><strong>Dubai Court</strong></span></div><div><span><small>Venue</small><strong>Online hearing</strong></span></div></div><div class="hearing-record-outcome"><span>Outcome</span><p>Review the recorded outcome and next action.</p></div></div><div class="hearing-record-actions">'+button('View')+button('Update result')+'<details class="hearing-more-actions"><summary>More actions</summary><div class="hearing-actions-menu">'+button('Edit')+button('Complete')+button('Adjourn')+button('Delete')+'</div></details></div></article>';
const register='<main class="page-content"><div class="hearings-container"><div class="hearings-card-list">'+card.repeat(3)+'</div></div></main><nav class="operations-mobile-nav">'+['Today','Clients','Cases','Tasks','More'].map(x=>'<button class="operations-mobile-link">'+x+'</button>').join('')+'</nav>';
const header=(cls,title)=>'<header class="'+cls+'"><div><h3>'+title+'</h3><p>Complete the form below.</p></div>'+button('Close')+'</header>';
const fixtures={
 agreement:'<div class="fee-modal-overlay"><form class="fee-modal">'+header('','Agreement')+'<div class="fee-form-grid">'+fields('fee-field',30)+'</div><footer>'+button('Cancel')+button('Save')+'</footer></form></div>',
 client:'<div class="client-modal-layer"><section class="client-modal">'+header('client-modal-header','Client')+'<form class="client-form"><fieldset class="client-form-fields"><div class="client-form-grid">'+fields('client-form-field')+'<details class="client-additional client-form-field-wide" open><summary>Additional details</summary><div class="client-form-grid">'+fields('client-form-field',6)+'</div></details></div></fieldset><p class="client-form-draft-note">Draft saved locally</p><footer class="client-form-actions">'+button('Cancel')+button('Save client')+'</footer></form></section></div>',
 task:'<div class="task-modal-layer"><section class="task-modal">'+header('task-modal-header','Task')+'<form class="task-form"><div class="task-modal-body"><div class="task-form-grid">'+fields('task-form-field')+'</div><p class="task-form-draft-note">Draft saved locally</p></div><footer class="task-form-actions">'+button('Cancel')+button('Save task')+'</footer></form></section></div>',
 hearing:'<div class="hearing-modal-overlay"><section class="hearing-modal hearing-form-modal">'+header('hearing-modal-header','Hearing')+'<form class="hearing-form"><div class="hearing-form-content"><section class="hearing-form-section"><div class="hearing-form-grid">'+fields('hearing-form-group')+'</div></section></div><footer class="hearing-form-footer"><div class="hearing-form-footer-actions">'+button('Cancel')+button('Save hearing')+'</div></footer></form></section></div>',
};
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const browser=await chromium.launch({headless:true,executablePath,args:['--no-sandbox']});
try{
 for(const width of [320,375,390,430,440,768,1280])for(const direction of ['ltr','rtl']){
  const page=await browser.newPage({viewport:{width,height:844}});
  const show=async(body)=>{await page.setContent('<!doctype html><html dir="'+direction+'"><meta name="viewport" content="width=device-width, initial-scale=1">'+styles+'<body><div class="app-shell">'+body+'</div></body></html>');};
  await show(register);
  const layout=await page.evaluate(()=>{const rect=q=>{const r=document.querySelector(q).getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};return{badge:rect('.hearing-record-date'),time:rect('.hearing-record-date small'),name:rect('.hearing-record-heading h3'),overflow:document.documentElement.scrollWidth>innerWidth+1,direction:getComputedStyle(document.querySelector('.hearing-record-date')).flexDirection};});
  assert.equal(layout.overflow,false,`register overflow ${width} ${direction}`);
  assert.equal(layout.direction,'column',`vertical date badge ${width} ${direction}`);
  assert.ok(layout.time.x>=layout.badge.x-1&&layout.time.right<=layout.badge.right+1,`time must remain inside badge ${width} ${direction}`);
  assert.ok(layout.time.right<=layout.name.x||layout.time.x>=layout.name.right,`date/name overlap ${width} ${direction}`);
  await page.locator('.hearing-more-actions summary').first().click();
  assert.equal(await page.locator('.hearing-actions-menu button').first().isVisible(),true);
  if(width<=680){for(const item of await page.locator('.hearing-record-actions>button,.hearing-more-actions>summary').all()){assert.ok((await item.boundingBox()).height>=43.99,'44px hearing actions '+width+' '+await item.textContent()+' '+JSON.stringify(await item.boundingBox()));}
   await page.locator('.hearing-record-card').last().scrollIntoViewIfNeeded();await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));const last=await page.locator('.hearing-record-actions').last().boundingBox(),nav=await page.locator('.operations-mobile-nav').boundingBox();assert.ok(last.y+last.height<=nav.y+1,'last card clears bottom navigation');
   for(const height of [844,420])for(const [name,html]of Object.entries(fixtures)){
    await page.setViewportSize({width,height});await show(html);
    const footer=await page.locator(name==='agreement'?'.fee-modal > footer':name==='client'?'.client-form-actions':name==='task'?'.task-form-actions':'.hearing-form-footer').boundingBox();assert.ok(footer.y>=0&&footer.y+footer.height<=height+1,`${name} footer reachable ${width}x${height} ${direction}: ${JSON.stringify(footer)}`);
    const input=page.locator('input').first();assert.ok(Number(await input.evaluate(e=>parseFloat(getComputedStyle(e).fontSize)))>=16,`${name} no focus-zoom font`);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert.equal(overflow,false,`${name} page overflow ${width}`);
    const scroller=page.locator(name==='agreement'?'.fee-form-grid':name==='client'?'.client-form>.client-form-fields':name==='task'?'.task-modal-body':'.hearing-form-content');assert.ok(await scroller.evaluate(e=>e.scrollHeight>e.clientHeight),`${name} content scrolls`);
    await scroller.evaluate(e=>{e.scrollTop=e.scrollHeight;});assert.ok(await scroller.evaluate(e=>e.scrollTop>0),`${name} can reach lower fields`);
   }
  }
  await page.setViewportSize({width,height:844});
  await show('<main class="page-content"><div class="practice-controls"><section><h2>Deadline alerts & acknowledgements</h2><div class="practice-cards"><article class="practice-alert urgent"><h3>'+('Long mixed client name اسم العميل ').repeat(8)+'</h3><div class="practice-actions">'+button('Acknowledge responsibility')+'</div></article></div><form><fieldset><div class="practice-fields"><label>Expiry date<input type="date" value="2027-01-01"></label><label>Client<select><option>'+('Long client name ').repeat(20)+'</option></select></label></div>'+button('Record expiry')+'</fieldset></form></section></div></main>');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`practice controls overflow ${width} ${direction}`);
  for(const el of await page.locator('.practice-controls input,.practice-controls select,.practice-controls button').all()) assert.ok((await el.boundingBox()).height>=44,`practice control touch target ${width}`);
  await show('<main class="page-content"><div class="payments-page"><section class="finance-summary-grid executive">'+Array.from({length:5},()=>'<article class="finance-stat-card"><div class="finance-stat-icon">✓</div><div><span>Total billed</span><strong>AED 125,750.00</strong></div></article>').join('')+'</section></div></main>');
  for(const amount of await page.locator('.finance-stat-card strong').all()) {
   assert.ok(await amount.evaluate(e=>e.scrollWidth<=e.clientWidth+1),`amount text fits ${width}`);
   assert.ok(await amount.evaluate(e=>{const r=e.getBoundingClientRect(),p=e.closest('article').getBoundingClientRect();return r.right<=p.right+1 && r.left>=p.left-1;}),`amount fits its card ${width} ${direction}`);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`finance overflow ${width} ${direction}`);
  if(width<=760){
   await show('<main class="page-content"><div class="payments-page"><nav class="finance-tabs">'+['Invoices','Payments','Vendor Bills','Adjustments'].map(button).join('')+'</nav></div><section class="cases-summary-grid">'+Array.from({length:8},()=>'<article class="cases-summary-card"><div><span>Hearings in 30 Days</span><strong>63</strong><small>Upcoming schedule</small></div></article>').join('')+'</section><section class="private-sales"><fieldset><legend>Download report</legend><div class="private-sales-fields"><label>From month<input type="month" value="2026-09" /></label><label>To month<input type="month" value="2026-12" /></label></div>'+button('Download PDF')+button('Download Excel')+'</fieldset></section></main>');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`report/tabs overflow ${width}`);
   assert.ok((await page.locator('.cases-summary-grid').boundingBox()).height<440,`compact cases summary ${width}`);
   for(const selector of ['.finance-tabs button','.private-sales input'])for(const el of await page.locator(selector).all())assert.ok(await el.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&e.scrollWidth<=e.clientWidth+1;}),`visible control ${selector} ${width}`);
  }
  if(width<=760){
   const longName='CECEP Techand Ecology & Environment co. Ltd. — شركة الاستشارات القانونية';
   await show('<main class="page-content"><div class="case-details-page page-container"><section class="case-details-hero"><div class="case-details-hero-main"><h1>Rental Termination</h1><div class="case-details-subtitle"><a>'+longName+'</a></div></div><div class="case-details-progress-card">Stage: Intake</div></section><section class="case-details-narrative-grid"><article class="case-details-narrative-card"><h3>Facts Summary</h3><p>'+('Long reference '+ 'A'.repeat(180)+' العربية English facts. ').repeat(5)+'</p></article></section></div><table class="tasks-table"><tbody><tr><td class="task-title-cell"><strong>Verify the recalculated execution balance</strong><p class="task-description">'+longName+'</p></td><td class="task-actions"><p class="task-missing-details">No deadline</p>'+Array.from({length:5},()=>'<button class="action-button">✓</button>').join('')+'</td></tr></tbody></table></main>');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`long case/task overflow ${width} ${direction}`);
   for(const selector of ['.case-details-narrative-card p','.case-details-subtitle a','.task-missing-details'])assert.ok(await page.locator(selector).evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;}),`long content within screen ${selector} ${width}`);
   assert.ok((await page.locator('.task-missing-details').boundingBox()).height<65,`notice does not split into letters ${width}`);
   for(const action of await page.locator('.task-actions button').all())assert.ok((await action.boundingBox()).width>=44,`task touch target ${width}`);
  }
  await page.close();
 }
 console.log('Mobile layout including agreement form passed: 320/375/390/430/440/768/1280 widths, LTR/RTL, payment totals, finance tabs, compact case summaries, report month controls, date/name separation, 44px actions, bottom-nav clearance and scrollable client/task/hearing modals at full/short heights.');
}finally{await browser.close();}
