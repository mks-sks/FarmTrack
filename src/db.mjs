import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { HttpError } from './domain.mjs';

export function openStore(filename) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), {recursive:true,mode:0o700});
  const db=new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  if (filename!==':memory:') db.exec('PRAGMA journal_mode=WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS lands (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL COLLATE NOCASE, area REAL NOT NULL CHECK(area>0),
      soil TEXT NOT NULL, crop TEXT NOT NULL, irrigation TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
      UNIQUE(user_id,name), UNIQUE(id,user_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      land_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('activity','income','expense')),
      category TEXT NOT NULL, date TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),
      note TEXT NOT NULL DEFAULT '',
      CHECK((kind='activity' AND amount_paise=0) OR (kind<>'activity' AND amount_paise>0)),
      FOREIGN KEY(land_id,user_id) REFERENCES lands(id,user_id) ON DELETE RESTRICT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_entries_user_date ON entries(user_id,date DESC,id DESC);
    CREATE INDEX IF NOT EXISTS idx_entries_land ON entries(land_id,user_id);
  `);
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  const land=(uid,id)=>one('SELECT id,name,area,soil,crop,irrigation,location,notes FROM lands WHERE user_id=? AND id=?',uid,id);
  const requireLand=(uid,id)=>{ const row=land(uid,id); if(!row) throw new HttpError(404,'Land not found.'); return row; };
  const entry=(uid,id)=>one('SELECT e.id,e.land_id,e.kind,e.category,e.date,e.amount_paise,e.note,l.name AS land_name,l.crop FROM entries e JOIN lands l ON l.id=e.land_id AND l.user_id=e.user_id WHERE e.user_id=? AND e.id=?',uid,id);
  const requireEntry=(uid,id)=>{const row=entry(uid,id);if(!row) throw new HttpError(404,'Entry not found.');return row;};
  function where(uid,f={}) {
    const clauses=['e.user_id=?'],values=[uid];
    for(const [key,clause] of Object.entries({land:'e.land_id=?',from:'e.date>=?',to:'e.date<=?',kind:'e.kind=?'})){
      if(f[key]!==undefined){clauses.push(clause);values.push(f[key]);}
    }
    return {sql:clauses.join(' AND '),values};
  }
  function handleDuplicate(error,message){
    if(String(error.message).includes('UNIQUE constraint failed')) throw new HttpError(409,message);
    throw error;
  }
  function rows(uid,f={},pagination=null) {
    const w=where(uid,f);
    const sql='SELECT e.id,e.land_id,e.kind,e.category,e.date,e.amount_paise,e.note,l.name AS land_name,l.crop FROM entries e JOIN lands l ON l.id=e.land_id AND l.user_id=e.user_id WHERE '+w.sql+' ORDER BY e.date DESC,e.id DESC';
    if(pagination) return all(sql+' LIMIT ? OFFSET ?',...w.values,pagination.limit,pagination.offset);
    return all(sql,...w.values);
  }
  const sums=`COALESCE(SUM(CASE WHEN e.kind='income' THEN e.amount_paise ELSE 0 END),0) AS income,
    COALESCE(SUM(CASE WHEN e.kind='expense' THEN e.amount_paise ELSE 0 END),0) AS expense,
    COALESCE(SUM(CASE WHEN e.kind='activity' THEN 1 ELSE 0 END),0) AS activities`;
  return {
    close:()=>db.close(),
    userByEmail: email=>one('SELECT * FROM users WHERE email=?',email),
    createUser(name,email,hash){
      try{const id=Number(run('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)',name,email,hash).lastInsertRowid);return {id,name,email};}
      catch(e){handleDuplicate(e,'An account with this email already exists.');}
    },
    createSession(uid,hash,expires){
      run('DELETE FROM sessions WHERE expires_at<=?',Date.now());
      run('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',hash,uid,expires);
    },
    session(hash){
      if(!hash)return null;
      return one('SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?',hash,Date.now())??null;
    },
    revoke:hash=>run('DELETE FROM sessions WHERE token_hash=?',hash),
    lands:uid=>all('SELECT id,name,area,soil,crop,irrigation,location,notes FROM lands WHERE user_id=? ORDER BY name',uid),
    land(uid,id){return requireLand(uid,id);},
    createLand(uid,d){
      try{const id=Number(run('INSERT INTO lands(user_id,name,area,soil,crop,irrigation,location,notes) VALUES(?,?,?,?,?,?,?,?)',uid,d.name,d.area,d.soil,d.crop,d.irrigation,d.location,d.notes).lastInsertRowid);return requireLand(uid,id);}
      catch(e){handleDuplicate(e,'A land with this name already exists.');}
    },
    updateLand(uid,id,d){
      requireLand(uid,id);
      try{run('UPDATE lands SET name=?,area=?,soil=?,crop=?,irrigation=?,location=?,notes=? WHERE id=? AND user_id=?',d.name,d.area,d.soil,d.crop,d.irrigation,d.location,d.notes,id,uid);}
      catch(e){handleDuplicate(e,'A land with this name already exists.');}
      return requireLand(uid,id);
    },
    deleteLand(uid,id){
      requireLand(uid,id);
      if(one('SELECT 1 AS found FROM entries WHERE user_id=? AND land_id=? LIMIT 1',uid,id))throw new HttpError(409,'Delete or reassign this land’s entries before deleting the land.');
      run('DELETE FROM lands WHERE user_id=? AND id=?',uid,id);
    },
    entries(uid,f,pagination){
      if(f.land)requireLand(uid,f.land);
      const w=where(uid,f);
      return {items:rows(uid,f,pagination),total:one('SELECT COUNT(*) AS count FROM entries e WHERE '+w.sql,...w.values).count};
    },
    createEntry(uid,d){
      requireLand(uid,d.land_id);
      const id=Number(run('INSERT INTO entries(user_id,land_id,kind,category,date,amount_paise,note) VALUES(?,?,?,?,?,?,?)',uid,d.land_id,d.kind,d.category,d.date,d.amount_paise,d.note).lastInsertRowid);
      return requireEntry(uid,id);
    },
    updateEntry(uid,id,d){
      requireEntry(uid,id);requireLand(uid,d.land_id);
      run('UPDATE entries SET land_id=?,kind=?,category=?,date=?,amount_paise=?,note=? WHERE user_id=? AND id=?',d.land_id,d.kind,d.category,d.date,d.amount_paise,d.note,uid,id);
      return requireEntry(uid,id);
    },
    deleteEntry(uid,id){requireEntry(uid,id);run('DELETE FROM entries WHERE user_id=? AND id=?',uid,id);},
    summary(uid,f){
      if(f.land)requireLand(uid,f.land);
      const w=where(uid,f);
      const totals=one('SELECT '+sums+' FROM entries e WHERE '+w.sql,...w.values);
      const ls=f.land?one('SELECT COUNT(*) AS land_count, COALESCE(SUM(area),0) AS area FROM lands WHERE user_id=? AND id=?',uid,f.land):one('SELECT COUNT(*) AS land_count, COALESCE(SUM(area),0) AS area FROM lands WHERE user_id=?',uid);
      const monthly=all('SELECT substr(e.date,1,7) AS month,'+sums+' FROM entries e WHERE '+w.sql+' GROUP BY month ORDER BY month',...w.values);
      const expenses=all("SELECT e.category, SUM(e.amount_paise) AS amount FROM entries e WHERE "+w.sql+" AND e.kind='expense' GROUP BY e.category ORDER BY amount DESC,e.category",...w.values);
      const byLand=all('SELECT l.id,l.name,l.crop,'+sums+' FROM lands l JOIN entries e ON e.land_id=l.id AND e.user_id=l.user_id WHERE '+w.sql+' GROUP BY l.id ORDER BY l.name',...w.values);
      return {...totals,...ls,net:totals.income-totals.expense,monthly,expenses,by_land:byLand,recent:rows(uid,f,{limit:5,offset:0})};
    },
    exportRows(uid,f){
      if(f.land)requireLand(uid,f.land);
      const w=where(uid,f);
      if(one('SELECT COUNT(*) AS count FROM entries e WHERE '+w.sql,...w.values).count>10000)throw new HttpError(400,'Narrow your filters to export at most 10,000 rows.');
      return rows(uid,f);
    }
  };
}
