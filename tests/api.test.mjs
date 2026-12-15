import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createFarmServer} from '../server.mjs';

async function fixture(t,options={}){
  const server=createFarmServer({dbPath:':memory:',...options});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  function client(){
    let cookie='';
    return {
      get cookie(){return cookie;},
      async request(path,method='GET',body,extra={}){
        const h={...extra};if(cookie)h.cookie=cookie;if(body!==undefined)h['content-type']='application/json';
        const res=await fetch(base+path,{method,body:body===undefined?undefined:JSON.stringify(body),headers:h});
        const raw=res.headers.get('set-cookie');if(raw)cookie=raw.split(';')[0];
        const content=res.headers.get('content-type')??'';
        const data=content.includes('application/json')?await res.json():await res.text();
        return {status:res.status,data,headers:res.headers};
      }
    };
  }
  return {base,client,server};
}
const account=(name,email)=>({name,email,password:'testPassword!123'});
const field=(name='North Field')=>({name,area:'2.50',soil:'Loam',crop:'Wheat',irrigation:'Drip',location:'Village',notes:'Seasonal field'});
const rec=(id,kind='expense',amount='100.25',date='2026-10-01',note='Note')=>({land_id:id,kind,amount,date,note,category:kind==='expense'?'Seeds':kind==='income'?'Crop sale':'Sowing'});
async function register(c,name='Demo',email='demo@example.com'){
  const r=await c.request('/api/auth/register','POST',account(name,email));assert.equal(r.status,201);return r;
}
async function land(c,name){const r=await c.request('/api/lands','POST',field(name));assert.equal(r.status,201);return r.data.land;}
test('auth: authorization, registration, password validation, cookies and logout',async t=>{
  const {client}=await fixture(t),c=client();
  assert.equal((await c.request('/api/lands')).status,401);
  assert.equal((await c.request('/api/auth/me')).data.user,null);
  assert.equal((await c.request('/api/auth/register','POST',{name:'Test',email:'not-email',password:'short'})).status,400);
  const r=await register(c);assert.match(r.headers.get('set-cookie'),/HttpOnly/);assert.match(r.headers.get('set-cookie'),/SameSite=Strict/);
  assert.equal(r.data.user.email,'demo@example.com');assert.equal(r.data.user.password_hash,undefined);
  assert.equal((await c.request('/api/auth/me')).data.user.name,'Demo');
  assert.equal((await client().request('/api/auth/login','POST',{email:'demo@example.com',password:'incorrect456'})).status,401);
  assert.equal((await client().request('/api/auth/register','POST',account('Duplicate','DEMO@example.com'))).status,409);
  const old=c.cookie;assert.equal((await c.request('/api/auth/logout','POST',{})).status,200);
  assert.equal((await c.request('/api/auth/me')).data.user,null);
  assert.equal((await c.request('/api/auth/login','POST',{email:'DEMO@example.com',password:'testPassword!123'})).status,200);
  assert.notEqual(c.cookie,old);
});
test('land CRUD, duplicate and invalid inputs, entry association protects deletion',async t=>{
  const {client}=await fixture(t),c=client();await register(c);
  const l=await land(c);assert.equal(l.area,2.5);
  assert.equal((await c.request('/api/lands','POST',field('north field'))).status,409);
  assert.equal((await c.request('/api/lands','POST',{...field('Bad'),area:'-1'})).status,400);
  assert.equal((await c.request('/api/lands/'+l.id,'PUT',{...field('South Field'),crop:'Rice'})).data.land.crop,'Rice');
  const entry=await c.request('/api/entries','POST',rec(l.id));assert.equal(entry.status,201);
  assert.equal((await c.request('/api/lands/'+l.id,'DELETE')).status,409);
  assert.equal((await c.request('/api/entries/'+entry.data.entry.id,'DELETE')).status,200);
  assert.equal((await c.request('/api/lands/'+l.id,'DELETE')).status,200);
  assert.equal((await c.request('/api/lands/'+l.id)).status,404);
});
test('account isolation: list, get, modify, delete, reports and foreign land association',async t=>{
  const {client}=await fixture(t),a=client(),b=client();await register(a,'A','a@example.com');await register(b,'B','b@example.com');
  const l=await land(a),r=(await a.request('/api/entries','POST',rec(l.id))).data.entry;
  assert.deepEqual((await b.request('/api/lands')).data.lands,[]);
  assert.equal((await b.request('/api/lands/'+l.id)).status,404);
  assert.equal((await b.request('/api/lands/'+l.id,'PUT',field('Stolen'))).status,404);
  assert.equal((await b.request('/api/lands/'+l.id,'DELETE')).status,404);
  assert.equal((await b.request('/api/entries','POST',rec(l.id))).status,404);
  assert.equal((await b.request('/api/entries/'+r.id,'PUT',rec(l.id))).status,404);
  assert.equal((await b.request('/api/entries/'+r.id,'DELETE')).status,404);
  assert.equal((await b.request('/api/summary?land='+l.id)).status,404);
  assert.equal((await b.request('/api/reports.csv?land='+l.id)).status,404);
  assert.equal((await b.request('/api/summary')).data.summary.expense,0);
  assert.equal((await b.request('/api/entries')).data.total,0);
  assert.equal((await a.request('/api/entries')).data.total,1);
});
test('ledger calculations: decimal precision, edits, date/type/land filters and pagination',async t=>{
  const {client}=await fixture(t),c=client();await register(c);const l=await land(c),m=await land(c,'Other Field');
  for(const d of [rec(l.id,'income','200.10','2026-10-01'),rec(l.id,'expense','100.05','2026-10-02'),rec(l.id,'activity','900','2026-10-03'),rec(m.id,'expense','50.15','2026-11-01')])assert.equal((await c.request('/api/entries','POST',d)).status,201);
  let s=(await c.request('/api/summary')).data.summary;
  assert.equal(s.income,20010);assert.equal(s.expense,15020);assert.equal(s.net,4990);assert.equal(s.activities,1);assert.equal(s.land_count,2);assert.equal(s.area,5);
  assert.equal(s.monthly.length,2);assert.equal(s.expenses[0].amount,15020);
  s=(await c.request('/api/summary?land='+l.id+'&from=2026-10-01&to=2026-10-31')).data.summary;
  assert.equal(s.net,10005);assert.equal(s.land_count,1);assert.equal(s.activities,1);
  const first=await c.request('/api/entries?kind=expense&limit=1&page=1'),second=await c.request('/api/entries?kind=expense&limit=1&page=2');
  assert.equal(first.data.total,2);assert.notEqual(first.data.items[0].id,second.data.items[0].id);
  const id=second.data.items[0].id;assert.equal((await c.request('/api/entries/'+id,'PUT',rec(l.id,'expense','10.05','2026-10-02'))).status,200);
  assert.equal((await c.request('/api/summary')).data.summary.expense,6020); // 50.15 + 10.05 = 60.20
  assert.equal((await c.request('/api/entries','POST',rec(l.id,'expense','0.001'))).status,400);
  assert.equal((await c.request('/api/entries','POST',rec(l.id,'expense','-2'))).status,400);
  assert.equal((await c.request('/api/entries','POST',rec(l.id,'expense','20','2026-02-30'))).status,400);
  assert.equal((await c.request('/api/entries?from=2026-11-01&to=2026-10-01')).status,400);
  assert.equal((await c.request('/api/entries','POST',{...rec(l.id),category:'Invalid'})).status,400);
  assert.equal((await c.request('/api/entries?limit=101')).status,400);
});
test('CSV export: proper quotation, no formula injection, correct filtering and content type',async t=>{
  const {client}=await fixture(t),c=client();await register(c);const l=await land(c,'Field, "A"');
  await c.request('/api/entries','POST',rec(l.id,'expense','12.34','2026-10-01','=SUM(1,2)'));
  await c.request('/api/entries','POST',rec(l.id,'income','1000','2026-10-02','Sale'));
  const r=await c.request('/api/reports.csv?kind=expense');
  assert.equal(r.status,200);assert.match(r.headers.get('content-disposition'),/farmtrack-report.csv/);
  assert.match(r.data,/"Field, ""A"""/);assert.match(r.data,/"'=SUM\(1,2\)"/);assert.match(r.data,/"12.34"/);assert.doesNotMatch(r.data,/Crop sale/);
});
test('CSRF, body validation, private files and no-store headers',async t=>{
  const {client,base}=await fixture(t),c=client();
  assert.equal((await c.request('/api/auth/register','POST',account('A','a@example.com'),{origin:'https://other.example'})).status,403);
  await register(c);
  assert.equal((await c.request('/api/lands','POST',field(),{'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await c.request('/api/lands','POST',field(),{origin:base})).status,201);
  assert.equal((await c.request('/api/lands','POST',[])).status,400);
  assert.equal((await c.request('/api/lands','POST',{...field(),notes:'a'.repeat(33000)})).status,413);
  assert.equal((await c.request('/api/lands')).headers.get('cache-control'),'no-store');
  assert.equal((await fetch(base+'/package.json')).status,404);
  assert.equal((await fetch(base+'/data/farmtrack.sqlite')).status,404);
  assert.equal((await fetch(base+'/server.mjs')).status,404);
  const page=await fetch(base+'/dashboard.html');assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/script-src 'self'/);
});
test('SQLite records and sessions survive a server restart',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'farmtrack-test-'));t.after(()=>rm(folder,{recursive:true,force:true}));
  const dbPath=join(folder,'farm.sqlite');
  const start=async()=>{const s=createFarmServer({dbPath});s.listen(0,'127.0.0.1');await once(s,'listening');return [s,'http://127.0.0.1:'+s.address().port];};
  let [s,base]=await start();
  let cookie;
  try{
    const registration=await fetch(base+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(account('Persist','p@example.com'))});
    cookie=registration.headers.get('set-cookie').split(';')[0];
    const added=await fetch(base+'/api/lands',{method:'POST',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify(field())});assert.equal(added.status,201);
  }finally{await new Promise(r=>s.close(r));}
  [s,base]=await start();
  try{const response=await fetch(base+'/api/lands',{headers:{cookie}});assert.equal(response.status,200);assert.equal((await response.json()).lands[0].name,'North Field');}
  finally{await new Promise(r=>s.close(r));}
});
test('secure deployment cookie, session revocation and auth rate limiting',async t=>{
  const {client,base}=await fixture(t,{secureCookie:true}),c=client();
  const registered=await register(c);assert.match(registered.headers.get('set-cookie'),/; Secure/);
  const old=c.cookie;
  await c.request('/api/auth/logout','POST',{});
  const replay=await fetch(base+'/api/auth/me',{headers:{cookie:old}});
  assert.equal((await replay.json()).user,null);
  const bad=client();
  for(let i=0;i<10;i++)assert.equal((await bad.request('/api/auth/login','POST',{email:'nobody@example.com',password:'badpassword123'})).status,401);
  assert.equal((await bad.request('/api/auth/login','POST',{email:'nobody@example.com',password:'badpassword123'})).status,429);
});
