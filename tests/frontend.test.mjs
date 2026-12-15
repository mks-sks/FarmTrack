import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {escapeHtml,entryTable,metrics,monthlyChart,breakdown,landProfit} from '../dashboard.js';
import {amountPaise,landInput,positiveId,validDate,csvCell} from '../src/domain.mjs';

test('untrusted field names and descriptions are escaped in chart and table rendering',()=>{
  const payload='<img src=x onerror=alert(1)>';
  assert.equal(escapeHtml(payload),'&lt;img src=x onerror=alert(1)&gt;');
  const entry={id:1,land_name:payload,crop:payload,kind:'income',category:'Crop sale',date:'2026-01-01',amount_paise:125,note:payload};
  const html=entryTable([entry],true);
  assert.doesNotMatch(html,/<img/);assert.match(html,/&lt;img/);assert.match(html,/data-entry-edit="1"/);
  assert.doesNotMatch(landProfit([{name:payload,crop:'Wheat',income:1,expense:0}]),/<img/);
  assert.doesNotMatch(breakdown([{category:payload,amount:100}]),/<img/);
});
test('chart rendering uses actual accounting values and handles empty data',()=>{
  assert.match(metrics({income:120000,expense:30000,net:90000,area:2,land_count:1}),/₹900\.00/);
  assert.match(monthlyChart([{month:'2026-10',income:120000,expense:30000}]),/max="120000" value="30000"/);
  assert.match(monthlyChart([]),/No records/);
  assert.match(breakdown([{category:'Seeds',amount:3000},{category:'Labor',amount:7000}]),/30%/);
});
test('strict field and date validation, decimal precision, formula escaping',()=>{
  assert.equal(amountPaise('99.01'),9901);
  assert.equal(validDate('2024-02-29'),'2024-02-29');
  assert.throws(()=>validDate('2025-02-29'));
  assert.throws(()=>amountPaise('1e2'));
  assert.throws(()=>positiveId([1]));
  assert.throws(()=>landInput({name:'A',area:[2],soil:'B',crop:'C'}));
  assert.equal(csvCell('  =1+1'),'"\'  =1+1"');
});
test('service worker pre-caches explicit public assets only and ignores API, queries and writes',async()=>{
  const events={},cached=[],deleted=[],respond=[];
  const self={registration:{scope:'https://farm.example/'},addEventListener:(name,fn)=>{events[name]=fn;},skipWaiting:async()=>{},clients:{claim:async()=>{}}};
  const caches={open:async()=>({addAll:async urls=>cached.push(...urls)}),keys:async()=>['farmtrack-pwa:https://farm.example/:v9','other-app-cache'],delete:async key=>deleted.push(key),match:async asset=>({asset,offline:true})};
  const sandbox={self,caches,URL,Set,Promise,fetch:async()=>{throw new Error('offline');},Response};
  vm.runInNewContext(readFileSync(new URL('../service-worker.js',import.meta.url),'utf8'),sandbox);
  let task;
  events.install({waitUntil:p=>{task=p;}});await task;
  assert.equal(cached.length,9);assert.ok(cached.every(url=>!url.includes('/api/')));
  events.activate({waitUntil:p=>{task=p;}});await task;
  assert.deepEqual(deleted,['farmtrack-pwa:https://farm.example/:v9']);
  for(const request of [{method:'GET',url:'https://farm.example/api/lands'},{method:'POST',url:'https://farm.example/dashboard.html'},{method:'GET',url:'https://farm.example/dashboard.html?user=1'}])events.fetch({request,respondWith:p=>respond.push(p)});
  assert.equal(respond.length,0);
  events.fetch({request:{method:'GET',url:'https://farm.example/dashboard.html'},respondWith:p=>respond.push(p)});
  assert.equal((await respond[0]).offline,true);
});
