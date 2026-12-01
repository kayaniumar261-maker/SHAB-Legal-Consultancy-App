import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'vite';
import {chromium} from 'playwright';
process.env.VITE_SUPABASE_URL='https://agreement-test.invalid';
process.env.VITE_SUPABASE_ANON_KEY='test-key';
const server=await createServer({server:{host:'127.0.0.1',port:5193,strictPort:true}});
{
 const html=`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {AgreementModal} from '/src/components/cases/CaseBillingWorkspace.tsx';
 createRoot(document.getElementById('root')).render(React.createElement(AgreementModal,{clientId:'11111111-1111-1111-1111-111111111111',caseId:null,vatEnabled:false,defaultVatRate:0,onClose:()=>{},onSaved:async()=>{window.saved=true}}));
 </script></body></html>`;
 fs.writeFileSync('agreement-test.html',html);
}
await server.listen();
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});page.on('pageerror',e=>console.error(e.message));const calls=[];
 await page.route('https://agreement-test.invalid/**',async route=>{calls.push(route.request().postDataJSON());await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({id:'saved'})});});
 await page.goto('http://127.0.0.1:5193/agreement-test.html');
 await page.getByLabel('Scope of services',{exact:true}).fill('Assessment and advice');
 await page.getByLabel('Agreed fee',{exact:true}).fill('1000');
 const rows=page.locator('.agreement-payment-row');assert.equal(await rows.count(),2);
 await rows.nth(0).getByLabel('Amount before VAT').fill('400');await rows.nth(1).getByLabel('Amount before VAT').fill('500');
 await rows.nth(1).getByLabel('Due date').fill('2026-12-20');
 await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByText('Enter an amount and due date for each instalment.',{exact:false}).waitFor();assert.equal(calls.length,0);
 await page.getByRole('button',{name:'Add another instalment'}).click();assert.equal(await rows.count(),3);
 await rows.nth(2).getByLabel('Amount before VAT').fill('100');await rows.nth(2).getByLabel('Due date').fill('2027-01-20');
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.equal(await page.locator('.fee-modal').evaluate(n=>n.scrollWidth>n.clientWidth+1),false);}
 await page.getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>window.saved);
 assert.equal(calls.length,1);assert.deepEqual(calls[0].p_payments.map(p=>p.amount),[400,500,100]);assert.equal(calls[0].p_payments[2].due_date,'2027-01-20');assert.equal(calls[0].p_expected_updated_at,null);
 await rows.nth(2).getByRole('button',{name:'Remove'}).click();assert.equal(await rows.count(),2);
 console.log('PASS: actual agreement form totals validation, add/remove instalments, one atomic save, due dates and 320–1280px layouts.');
} finally {await browser.close();await server.close();fs.rmSync('agreement-test.html',{force:true});}
