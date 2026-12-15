import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { openStore } from './src/db.mjs';
import { HttpError, str, emailAddress, passwordValue, landInput, entryInput, positiveId, filters, recordsCSV } from './src/domain.mjs';

const root=dirname(fileURLToPath(import.meta.url));
const derive=promisify(scrypt);
const sha=value=>createHash('sha256').update(value).digest('hex');
const cookieName='farmtrack_session';
const lifetime=7*24*60*60*1000;
const routes=new Map([
  ['/','index.html'], ['/index.html','index.html'], ['/dashboard.html','dashboard.html'],
  ['/lands.html','lands.html'], ['/tracker.html','tracker.html'], ['/profit.html','profit.html'],
  ['/reports.html','reports.html'], ['/style.css','style.css'], ['/index.js','index.js'],
  ['/dashboard.js','dashboard.js'], ['/service-worker.js','service-worker.js']
]);
const mime={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8'};
function token(req){
  const cookie=(req.headers.cookie??'').split(';').map(s=>s.trim()).find(x=>x.startsWith(cookieName+'='));
  const value=cookie?.slice(cookieName.length+1)??'';
  return /^[a-f0-9]{64}$/.test(value)?value:null;
}
function headers(res){
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
}
function json(res,status,value){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
function cookieHeader(raw,secure,maxAge){
  return cookieName+'='+raw+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(secure?'; Secure':'');
}
async function body(req){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))throw new HttpError(415,'Send application/json.');
  if(Number(req.headers['content-length'])>32768) throw new HttpError(413,'Request is too large.');
  const chunks=[];let size=0;
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;if(size>32768)throw new HttpError(413,'Request is too large.');chunks.push(chunk);
  }
  let value;
  try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new HttpError(400,'Invalid JSON.');}
  if(!value||typeof value!=='object'||Array.isArray(value))throw new HttpError(400,'Send a JSON object.');
  return value;
}
async function passwordHash(password){
  const salt=randomBytes(16).toString('hex');
  return salt+':'+(await derive(password,salt,64)).toString('hex');
}
async function checkPassword(password,stored){
  const [salt,hash]=stored.split(':');
  const expected=Buffer.from(hash,'hex');
  const actual=await derive(password,salt,64);
  return expected.length===actual.length&&timingSafeEqual(expected,actual);
}
function publicUser(user){return {id:user.id,name:user.name,email:user.email};}
function createRateLimiter(){
  const counters=new Map(),period=15*60*1000;
  return (ip,email)=>{
    const now=Date.now();
    for(const [key,record] of counters)if(record.until<=now)counters.delete(key);
    if(counters.size>10000)throw new HttpError(429,'Too many attempts. Try again later.');
    for(const [key,max] of [['ip:'+ip,60],['pair:'+ip+':'+email,10]]){
      const old=counters.get(key)??{count:0,until:now+period};
      if(old.count>=max)throw new HttpError(429,'Too many attempts. Try again in 15 minutes.');
      counters.set(key,{...old,count:old.count+1});
    }
  };
}
export function createFarmServer({dbPath=process.env.DATABASE_PATH||resolve(root,'data/farmtrack.sqlite'), secureCookie=process.env.COOKIE_SECURE==='1', appOrigin=process.env.APP_ORIGIN}={}){
  if(appOrigin){const u=new URL(appOrigin);if(u.origin!==appOrigin)throw new Error('APP_ORIGIN must be an exact origin without a trailing slash.');}
  const store=openStore(dbPath);
  const limitAuth=createRateLimiter();
  const dummy=randomBytes(16).toString('hex')+':'+randomBytes(64).toString('hex');
  function session(req){const t=token(req);return t?store.session(sha(t)):null;}
  function startSession(req,res,user){
    const old=token(req);if(old)store.revoke(sha(old));
    const raw=randomBytes(32).toString('hex');
    store.createSession(user.id,sha(raw),Date.now()+lifetime);
    res.setHeader('Set-Cookie',cookieHeader(raw,secureCookie,lifetime/1000));
  }
  function checkOrigin(req){
    const expected=appOrigin??((secureCookie?'https':'http')+'://'+req.headers.host);
    if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==expected))throw new HttpError(403,'Cross-site request blocked.');
  }
  const server=createServer(async(req,res)=>{
    headers(res);
    try{
      const url=new URL(req.url,'http://local.invalid'),path=url.pathname,method=req.method;
      if(path.startsWith('/api/')){
        res.setHeader('Cache-Control','no-store');
        if(!['GET','HEAD'].includes(method))checkOrigin(req);
        if(path==='/api/health'&&method==='GET')return json(res,200,{ok:true,service:'farmtrack'});
        if(path==='/api/auth/register'&&method==='POST'){
          const d=await body(req),email=emailAddress(d.email),name=str(d.name,'Name',80),password=passwordValue(d.password);
          limitAuth(req.socket.remoteAddress??'',email);
          const hash=await passwordHash(password);
          const user=store.createUser(name,email,hash);startSession(req,res,user);
          return json(res,201,{user});
        }
        if(path==='/api/auth/login'&&method==='POST'){
          const d=await body(req),email=emailAddress(d.email),password=passwordValue(d.password);
          limitAuth(req.socket.remoteAddress??'',email);
          const user=store.userByEmail(email);
          if(!(await checkPassword(password,user?.password_hash??dummy))||!user)throw new HttpError(401,'Email or password is incorrect.');
          startSession(req,res,user);return json(res,200,{user:publicUser(user)});
        }
        if(path==='/api/auth/logout'&&method==='POST'){
          await body(req);
          const t=token(req);if(t)store.revoke(sha(t));
          res.setHeader('Set-Cookie',cookieHeader('',secureCookie,0));return json(res,200,{ok:true});
        }
        if(path==='/api/auth/me'&&method==='GET')return json(res,200,{user:session(req)});
        const user=session(req);
        if(!user)throw new HttpError(401,'Sign in to continue.');
        const uid=user.id;
        if(path==='/api/lands'){
          if(method==='GET')return json(res,200,{lands:store.lands(uid)});
          if(method==='POST')return json(res,201,{land:store.createLand(uid,landInput(await body(req)))});
        }
        const landMatch=path.match(/^\/api\/lands\/(\d+)$/);
        if(landMatch){
          const id=positiveId(landMatch[1]);
          if(method==='GET')return json(res,200,{land:store.land(uid,id)});
          if(method==='PUT')return json(res,200,{land:store.updateLand(uid,id,landInput(await body(req)))});
          if(method==='DELETE'){store.deleteLand(uid,id);return json(res,200,{ok:true});}
        }
        if(path==='/api/entries'){
          if(method==='POST')return json(res,201,{entry:store.createEntry(uid,entryInput(await body(req)))});
          if(method==='GET'){
            const page=positiveId(url.searchParams.get('page')??'1','page'),limit=positiveId(url.searchParams.get('limit')??'25','limit');
            if(limit>100||page>100000)throw new HttpError(400,'Invalid pagination.');
            return json(res,200,{...store.entries(uid,filters(url.searchParams),{limit,offset:(page-1)*limit}),page,limit});
          }
        }
        const entryMatch=path.match(/^\/api\/entries\/(\d+)$/);
        if(entryMatch){
          const id=positiveId(entryMatch[1]);
          if(method==='PUT')return json(res,200,{entry:store.updateEntry(uid,id,entryInput(await body(req)))});
          if(method==='DELETE'){store.deleteEntry(uid,id);return json(res,200,{ok:true});}
        }
        if(path==='/api/summary'&&method==='GET')return json(res,200,{summary:store.summary(uid,filters(url.searchParams))});
        if(path==='/api/reports.csv'&&method==='GET'){
          const rows=store.exportRows(uid,filters(url.searchParams));
          res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="farmtrack-report.csv"','Cache-Control':'no-store'});
          return res.end('\uFEFF'+recordsCSV(rows));
        }
        throw new HttpError(404,'API route not found.');
      }
      if(!['GET','HEAD'].includes(method))throw new HttpError(405,'Method not allowed.');
      const file=routes.get(path);
      if(!file){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Page not found.');}
      const content=await readFile(resolve(root,file));
      res.writeHead(200,{'Content-Type':mime[file.split('.').pop()], 'Cache-Control':'no-cache'});
      return res.end(method==='HEAD'?undefined:content);
    }catch(error){
      if(res.headersSent){res.end();return;}
      const status=error instanceof HttpError?error.status:500;
      if(status===500)console.error('FarmTrack request failed:',error.message);
      json(res,status,{error:status===500?'An unexpected server error occurred.':error.message});
    }
  });
  server.requestTimeout=20000;server.headersTimeout=10000;
  server.on('close',()=>store.close());
  return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT??3000),host=process.env.HOST||'127.0.0.1';
  const server=createFarmServer();
  server.listen(port,host,()=>console.log('FarmTrack listening on http://'+host+':'+server.address().port));
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
}
