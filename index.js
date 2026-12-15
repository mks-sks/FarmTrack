import {money,number,escapeHtml as e,metrics,monthlyChart,breakdown,landProfit,entryTable,titleCase} from './dashboard.js';
const app=document.querySelector('#app');
const page=document.body.dataset.page;
const pages=[['dashboard','Overview'],['lands','My lands'],['tracker','Activity tracker'],['profit','Profit & loss'],['reports','Reports']];
const cats={activity:['Sowing','Irrigation','Fertilizing','Harvesting','Inspection','Other'],expense:['Seeds','Fertilizer','Labor','Irrigation','Equipment','Transport','Other'],income:['Crop sale','Livestock sale','Subsidy','Other']};
let user=null;
let lands=[];
let filter={};
let currentPage=1;
let records=[];
const $=id=>document.getElementById(id);
const formValues=form=>Object.fromEntries(new FormData(form));
const today=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);};
function notice(text='',type='success'){
  const n=$('notice');if(!n)return;
  n.hidden=!text;n.className='notice '+type;n.textContent=text;
}
function fail(error){notice(error.message||'An unexpected error occurred.','error');}
async function api(path,{method='GET',data}={}){
  let res;
  try{res=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(15000)});}
  catch{throw new Error('Cannot reach FarmTrack. Check your connection and try again.');}
  const result=await res.json().catch(()=>({error:'Invalid server response.'}));
  if(!res.ok){if(res.status===401&&page!=='index'){location.replace('/index.html');}throw new Error(result.error||'Request failed.');}
  return result;
}
function submit(form,fn){
  form.addEventListener('submit',async(ev)=>{
    ev.preventDefault();notice();
    if(form.dataset.busy==='true')return;
    const button=form.querySelector('[type=submit]');form.dataset.busy='true';if(button)button.disabled=true;
    try{await fn(formValues(form),form);}catch(error){fail(error);}
    finally{form.dataset.busy='false';if(button)button.disabled=false;}
  });
}
function brand(){return '<a class="brand" href="/dashboard.html"><span class="brand-mark" aria-hidden="true">F</span><span>Farm<span>Track</span></span></a>';}
function panel(title,body,extra=''){return '<section class="panel"><div class="panel-head"><h2>'+title+'</h2>'+extra+'</div>'+body+'</section>';}
function heading(title,desc,action=''){return '<header class="page-head"><div><h1>'+title+'</h1><p>'+desc+'</p></div>'+action+'</header>';}
function btnLink(label,url,cls='button primary'){return '<a class="'+cls+'" href="'+url+'">'+label+'</a>';}
function connection(){
  const el=$('connection');
  if(el){el.textContent=navigator.onLine?'':'Offline · reconnect to save or load records';el.hidden=navigator.onLine;}
}
function renderShell(){
  app.innerHTML='<div class="workspace"><aside class="sidebar">'+brand()+'<nav aria-label="Main navigation">'+pages.map(([key,label])=>'<a href="/'+key+'.html"'+(page===key?' aria-current="page" class="active"':'')+'><span class="nav-dot" aria-hidden="true"></span>'+label+'</a>').join('')+'</nav><div class="sidebar-foot">Farm management<br><span>Land · crops · finance</span></div></aside><div class="workspace-main"><header class="topbar"><span class="top-label">Farm workspace</span><div class="account"><span class="avatar" aria-hidden="true">'+e(user.name.slice(0,1).toUpperCase())+'</span><div><strong>'+e(user.name)+'</strong><small>'+e(user.email)+'</small></div><button id="logout" class="button quiet" type="button">Sign out</button></div></header><main id="main" tabindex="-1"><div id="connection" class="notice error" hidden></div><div id="notice" role="status" aria-live="polite" class="notice" hidden></div><div id="content"></div></main></div></div>';
  $('logout').addEventListener('click',async()=>{try{await api('/api/auth/logout',{method:'POST',data:{}});location.replace('/index.html');}catch(error){fail(error);}});
  connection();
}
function authLanding(register=false){
  app.innerHTML='<main class="auth-layout" id="main"><section class="auth-story"><div>'+brand()+'<p class="eyebrow">Farm management workspace</p><h1>Manage your farm.<br>Understand your finances.</h1><p class="story-copy">Keep land records, field activities, earnings and expenses together in one private account.</p><div class="story-tiles"><div><b>Land records</b><span>Organize fields, crops and area.</span></div><div><b>Activity log</b><span>Track the work that happens each day.</span></div><div><b>Profit & reports</b><span>See what you earned and spent.</span></div></div></div><p class="story-footer">FarmTrack • designed for small-scale farm operations</p></section><section class="auth-side"><div class="auth-card"><h2>'+(register?'Create your account':'Welcome back')+'</h2><p>'+(register?'Start recording your farm operations.':'Sign in to access your farm workspace.')+'</p><div id="connection" class="notice error" hidden></div><div id="notice" role="status" aria-live="polite" class="notice" hidden></div><form id="auth-form" class="form-stack">'+(register?'<label>Full name<input name="name" maxlength="80" autocomplete="name" required placeholder="Your name"></label>':'')+'<label>Email address<input name="email" type="email" maxlength="254" autocomplete="email" required placeholder="you@example.com"></label><label>Password<input name="password" type="password" minlength="10" maxlength="128" autocomplete="'+(register?'new-password':'current-password')+'" required placeholder="'+(register?'At least 10 characters':'Your password')+'"></label><button class="button primary wide" type="submit">'+(register?'Create account':'Sign in')+'</button></form><p class="auth-switch">'+(register?'Already registered?':'New to FarmTrack?')+' <button id="switch-auth" class="text-button" type="button">'+(register?'Sign in':'Create an account')+'</button></p></div></section></main>';
  $('switch-auth').addEventListener('click',()=>authLanding(!register));
  submit($('auth-form'),async data=>{await api('/api/auth/'+(register?'register':'login'),{method:'POST',data});location.replace('/dashboard.html');});
  connection();
}
function landOptions(selected='',all=false){
  return (all?'<option value="">All lands</option>':'<option value="">Select a land</option>')+lands.map(l=>'<option value="'+l.id+'"'+(String(l.id)===String(selected)?' selected':'')+'>'+e(l.name)+' · '+e(l.crop)+'</option>').join('');
}
function typeOptions(selected='',all=true){return (all?'<option value="">All types</option>':'')+['activity','income','expense'].map(k=>'<option value="'+k+'"'+(k===selected?' selected':'')+'>'+titleCase(k)+'</option>').join('');}
function filtersForm(withKind=false){
  return '<form id="filters" class="filters"><label>Land<select name="land">'+landOptions(filter.land,true)+'</select></label>'+(withKind?'<label>Type<select name="kind">'+typeOptions(filter.kind,true)+'</select></label>':'')+'<label>From<input name="from" type="date" value="'+e(filter.from||'')+'"></label><label>To<input name="to" type="date" value="'+e(filter.to||'')+'"></label><button class="button secondary" type="submit">Apply filters</button><button id="reset-filters" type="button" class="text-button">Reset</button></form>';
}
function params(extra={}){
  const p=new URLSearchParams();
  for(const [key,val] of Object.entries({...filter,...extra}))if(val!==''&&val!==undefined&&val!==null)p.set(key,String(val));
  return p.toString();
}
function bindFilters(load){
  const form=$('filters');submit(form,async data=>{filter=data;currentPage=1;await load();});
  $('reset-filters').addEventListener('click',async()=>{form.reset();for(const el of form.elements)if(el.name)el.value='';filter={};currentPage=1;notice();try{await load();}catch(error){fail(error);}});
}
function paging(container,total,limit,load){
  const count=Math.max(1,Math.ceil(total/limit));
  container.innerHTML='<div class="pagination"><span>'+number(total)+' '+(total===1?'record':'records')+' · Page '+currentPage+' of '+count+'</span><div><button class="button quiet" id="prev-page"'+(currentPage<=1?' disabled':'')+'>Previous</button><button class="button quiet" id="next-page"'+(currentPage>=count?' disabled':'')+'>Next</button></div></div>';
  $('prev-page').addEventListener('click',()=>move(-1));$('next-page').addEventListener('click',()=>move(1));
  async function move(n){currentPage+=n;try{await load();}catch(error){currentPage-=n;fail(error);}}
}
async function dashboard(){
  const {summary:s}=await api('/api/summary');
  $('content').innerHTML=heading('Farm overview','A snapshot of all recorded operations and finances.',btnLink('+ Add land','/lands.html#land-form'))+metrics(s)+
    '<div class="dashboard-grid">'+panel('Monthly cash flow',monthlyChart(s.monthly),'<span class="muted">Latest 12 recorded months</span>')+
    panel('Expense breakdown',breakdown(s.expenses))+'</div>'+
    '<div class="quick-actions"><div><strong>'+number(s.activities)+' activities recorded</strong><span>Keep field operations and farm expenses up to date.</span></div>'+btnLink('+ Log activity','/tracker.html?new=activity','button secondary')+btnLink('+ Add expense','/tracker.html?new=expense','button secondary')+btnLink('+ Add income','/tracker.html?new=income','button primary')+'</div>'+
    panel('Recent records',entryTable(s.recent),btnLink('View tracker','/tracker.html','button quiet'));
}
async function landPage(){
  $('content').innerHTML=heading('My lands','Manage your fields and crop details.')+
    '<div class="management-grid">'+panel('Land details','<form id="land-form" class="form-stack"><h3 id="land-form-title">Add a new land</h3><label>Land name<input name="name" maxlength="80" placeholder="North Field" required></label><div class="two-col"><label>Area (hectares)<input name="area" type="number" min=".01" max="100000" step=".01" placeholder="2.5" required></label><label>Soil type<input name="soil" maxlength="60" placeholder="Loam" required></label></div><label>Crop<input name="crop" maxlength="80" placeholder="Wheat" required></label><label>Irrigation<input name="irrigation" maxlength="60" placeholder="Drip, canal, rain-fed…"></label><label>Location<input name="location" maxlength="100" placeholder="Village or field location"></label><label>Notes<textarea name="notes" maxlength="500" rows="3" placeholder="Optional"></textarea></label><div class="form-actions"><button class="button primary" type="submit">Save land</button><button class="button quiet" id="cancel-land" type="button" hidden>Cancel edit</button></div></form>')+
    panel('Registered lands','<label class="search-label">Search lands<input id="land-search" type="search" placeholder="Search land, crop or soil"></label><div id="import-legacy"></div><div id="land-list"></div>')+'</div>';
  let editing=null;const form=$('land-form');
  function reset(){editing=null;form.reset();$('land-form-title').textContent='Add a new land';$('cancel-land').hidden=true;}
  $('cancel-land').addEventListener('click',reset);
  function render(){
    const q=$('land-search').value.trim().toLowerCase();
    const list=lands.filter(l=>[l.name,l.crop,l.soil,l.location].join(' ').toLowerCase().includes(q));
    $('land-list').innerHTML=list.length?'<div class="land-cards">'+list.map(l=>'<article class="land-card"><div class="land-card-head"><div><h3>'+e(l.name)+'</h3><span class="muted">'+e(l.location||'Location not set')+'</span></div><span class="area">'+number(l.area)+' ha</span></div><dl><div><dt>Crop</dt><dd>'+e(l.crop)+'</dd></div><div><dt>Soil</dt><dd>'+e(l.soil)+'</dd></div><div><dt>Irrigation</dt><dd>'+e(l.irrigation||'—')+'</dd></div></dl>'+(l.notes?'<p class="note">'+e(l.notes)+'</p>':'')+'<div class="row-actions"><button class="text-button" data-land-edit="'+l.id+'" type="button" aria-label="Edit '+e(l.name)+'">Edit</button><button class="text-button danger" data-land-delete="'+l.id+'" type="button" aria-label="Delete '+e(l.name)+'">Delete</button><a class="text-button" href="/tracker.html?land='+l.id+'">View activity</a></div></article>').join('')+'</div>':'<div class="empty">'+(q?'No lands match your search.':'No lands yet. Use the form to register your first field.')+'</div>';
  }
  $('land-search').addEventListener('input',render);
  async function refresh(){lands=(await api('/api/lands')).lands;render();}
  $('land-list').addEventListener('click',async ev=>{
    const edit=ev.target.closest('[data-land-edit]'),del=ev.target.closest('[data-land-delete]');
    if(edit){
      const l=lands.find(x=>x.id===Number(edit.dataset.landEdit));if(!l)return;
      editing=l.id;for(const key of ['name','area','soil','crop','irrigation','location','notes'])form.elements[key].value=l[key]??'';
      $('land-form-title').textContent='Edit '+l.name;$('cancel-land').hidden=false;form.elements.name.focus();form.scrollIntoView({block:'nearest'});
    }
    if(del){const l=lands.find(x=>x.id===Number(del.dataset.landDelete));if(!l||!confirm('Delete '+l.name+'?'))return;try{await api('/api/lands/'+l.id,{method:'DELETE'});if(editing===l.id)reset();await refresh();notice('Land deleted.');}catch(error){fail(error);}}
  });
  submit(form,async data=>{const wasEditing=editing;await api('/api/lands'+(editing?'/'+editing:''),{method:editing?'PUT':'POST',data});reset();await refresh();notice(wasEditing?'Land updated.':'Land added.');});
  await refresh();
  let old=[];
  try{const stored=JSON.parse(localStorage.getItem('lands')||'[]');if(Array.isArray(stored))old=stored.filter(x=>x&&typeof x==='object'&&typeof x.landName==='string');}catch{}
  if(old.length){
    $('import-legacy').innerHTML='<div class="migration"><p>Found '+old.length+' legacy land record(s) in this browser. Import them into your account only if they belong to you.</p><button id="import-btn" class="button secondary" type="button">Import previous lands</button></div>';
    $('import-btn').addEventListener('click',async()=>{
      if(!confirm('Import this browser’s previous land records into '+user.email+'? Existing browser records will not be removed.'))return;
      const btn=$('import-btn');btn.disabled=true;let added=0,skipped=0;
      for(const l of old){try{await api('/api/lands',{method:'POST',data:{name:l.landName,area:l.area,soil:l.soilType||'Unknown',crop:l.crop||'Unknown'}});added++;}catch{skipped++;}}
      try{await refresh();notice('Imported '+added+' record(s); '+skipped+' skipped (duplicate or invalid). Original browser records retained.');}catch(error){fail(error);}finally{btn.disabled=false;}
    });
  }
}
async function tracker(){
  const query=new URLSearchParams(location.search),preset=Object.hasOwn(cats,query.get('new'))?query.get('new'):'activity';
  if(query.get('land')&&lands.some(l=>String(l.id)===query.get('land')))filter.land=query.get('land');
  $('content').innerHTML=heading('Activity tracker','Log field work, expenses and income in one ledger.',btnLink('+ Add land','/lands.html','button secondary'))+
    panel('New record',lands.length?'<form id="entry-form" class="entry-form"><label>Land<select name="land_id" required>'+landOptions(filter.land)+'</select></label><label>Type<select name="kind">'+typeOptions(preset,false)+'</select></label><label>Category<select name="category" required></select></label><label>Date<input name="date" type="date" value="'+today()+'" required></label><label id="amount-label">Amount (₹)<input name="amount" type="number" min=".01" max="999999999.99" step=".01" placeholder="0.00"></label><label class="entry-note">Description<textarea name="note" maxlength="500" rows="2" placeholder="Optional notes"></textarea></label><div class="form-actions"><button class="button primary" type="submit" id="entry-submit">Save record</button><button class="button quiet" type="button" id="cancel-entry" hidden>Cancel edit</button></div></form>':'<div class="empty">Register a land before logging an activity or transaction. '+btnLink('Add your first land','/lands.html','button primary')+'</div>')+
    panel('Recorded activity',filtersForm(true)+'<div id="entry-table"></div><div id="paging"></div>');
  let editing=null,form=$('entry-form');
  function setKind(selected=''){
    if(!form)return;const kind=form.elements.kind.value;
    form.elements.category.innerHTML=cats[kind].map(c=>'<option'+(selected===c?' selected':'')+'>'+e(c)+'</option>').join('');
    $('amount-label').hidden=kind==='activity';form.elements.amount.required=kind!=='activity';form.elements.amount.disabled=kind==='activity';
  }
  function reset(){if(!form)return;editing=null;form.reset();form.elements.kind.value=preset;form.elements.date.value=today();setKind();$('entry-submit').textContent='Save record';$('cancel-entry').hidden=true;}
  if(form){
    form.elements.kind.addEventListener('change',()=>setKind());setKind();$('cancel-entry').addEventListener('click',reset);
    submit(form,async data=>{const wasEditing=editing;await api('/api/entries'+(editing?'/'+editing:''),{method:editing?'PUT':'POST',data});reset();currentPage=1;await load();notice(wasEditing?'Record updated.':'Record saved.');});
  }
  async function load(){
    const r=await api('/api/entries?'+params({page:currentPage,limit:25}));if(!r.items.length&&currentPage>1){currentPage--;return load();}
    records=r.items;$('entry-table').innerHTML=entryTable(records,true);paging($('paging'),r.total,r.limit,load);
  }
  $('entry-table').addEventListener('click',async ev=>{
    const edit=ev.target.closest('[data-entry-edit]'),del=ev.target.closest('[data-entry-delete]');
    if(edit&&form){
      const r=records.find(x=>x.id===Number(edit.dataset.entryEdit));if(!r)return;
      editing=r.id;form.elements.land_id.value=r.land_id;form.elements.kind.value=r.kind;setKind(r.category);form.elements.date.value=r.date;form.elements.amount.value=r.kind==='activity'?'':(r.amount_paise/100).toFixed(2);form.elements.note.value=r.note;$('entry-submit').textContent='Update record';$('cancel-entry').hidden=false;form.elements.land_id.focus();form.scrollIntoView({block:'nearest'});
    }
    if(del&&confirm('Delete this record?')){
      try{const id=Number(del.dataset.entryDelete);await api('/api/entries/'+id,{method:'DELETE'});if(editing===id)reset();await load();notice('Record deleted.');}catch(error){fail(error);}
    }
  });
  bindFilters(load);await load();
}
async function profit(){
  $('content').innerHTML=heading('Profit & loss','Compare recorded income and expenses by land and date.',btnLink('+ Record transaction','/tracker.html?new=income'))+panel('Financial filters',filtersForm())+'<div id="financial-results"></div>';
  async function load(){
    const {summary:s}=await api('/api/summary?'+params());
    $('financial-results').innerHTML=metrics(s,{includeLands:false})+'<div class="dashboard-grid">'+panel('Monthly cash flow',monthlyChart(s.monthly),'<span class="muted">Latest 12 recorded months</span>')+panel('Expense categories',breakdown(s.expenses))+'</div>'+panel('Land profitability',landProfit(s.by_land));
  }
  bindFilters(load);await load();
}
async function reports(){
  $('content').innerHTML=heading('Reports','Filter your ledger and export the complete matching records as CSV.')+
    panel('Report filters',filtersForm(true))+'<div id="report-metrics"></div>'+panel('Report results','<div id="entry-table"></div><div id="paging"></div>','<a id="export" class="button primary" href="/api/reports.csv" download>Export CSV</a>');
  async function load(){
    const [a,r]=await Promise.all([api('/api/summary?'+params()),api('/api/entries?'+params({page:currentPage,limit:25}))]);
    $('report-metrics').innerHTML=metrics(a.summary,{includeLands:false});
    $('entry-table').innerHTML=entryTable(r.items);paging($('paging'),r.total,r.limit,load);
    $('export').href='/api/reports.csv?'+params();
  }
  bindFilters(load);await load();
}
async function init(){
  try{
    const me=await api('/api/auth/me');user=me.user;
    if(page==='index'){if(user)location.replace('/dashboard.html');else authLanding(false);return;}
    if(!user){location.replace('/index.html');return;}
    renderShell();lands=(await api('/api/lands')).lands;
    await ({dashboard,lands:landPage,tracker,profit,reports}[page]||dashboard)();
  }catch(error){
    if(page==='index'){authLanding(false);fail(error);}
    else if($('notice'))fail(error);
    else app.innerHTML='<main id="main" class="offline"><h1>FarmTrack is unavailable</h1><p>'+e(error.message)+'</p><a class="button primary" href="'+location.pathname+'">Try again</a><a class="button quiet" href="/index.html">Sign in</a><p>Private records are not cached for offline access.</p></main>';
  }
}
addEventListener('online',connection);addEventListener('offline',connection);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/service-worker.js').catch(()=>{});
init();
