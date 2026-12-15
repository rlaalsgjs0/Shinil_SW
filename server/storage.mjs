import { randomUUID } from 'node:crypto';
import { fail, json } from './http.mjs';

export const id=()=>randomUUID(), now=()=>new Date().toISOString();
export const all=(db,sql,...args)=>db.prepare(sql).all(...args);
export const one=(db,sql,...args)=>db.prepare(sql).get(...args);
export const run=(db,sql,...args)=>db.prepare(sql).run(...args);
export const audit=(db,p,m,e,eid,action,detail='')=>run(db,'INSERT INTO audit VALUES (?,?,?,?,?,?,?,?)',id(),p,m,e,eid,action,detail,now());
export const notify=(db,m,key,body)=>run(db,'INSERT OR IGNORE INTO notifications VALUES (?,?,?,?,?,NULL)',id(),m,key,body,now());
export const tx=(db,fn)=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};

export function mutateOnce(db, res, scope, key, status, mutate) {
  if (key != null && (typeof key !== 'string' || key.length > 128)) {
    fail(400,'요청 ID가 올바르지 않습니다.');
  }
  const result=tx(db,()=>{
    const previous=key&&one(db,'SELECT response,status FROM idempotency WHERE scope=? AND key=?',scope,key);
    if(previous)return {status:previous.status,data:JSON.parse(previous.response)};
    const data=mutate();
    if(key)run(db,'INSERT INTO idempotency VALUES (?,?,?,NULL,?)',scope,key,JSON.stringify(data),status);
    return {status,data};
  });
  return json(res,result.status,result.data);
}
