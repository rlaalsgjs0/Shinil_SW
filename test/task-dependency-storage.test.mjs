import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import migrate from '../db/migrations/007-task-dependencies.mjs';
test('dependency storage rejects self references and cascades deletion',()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tasks(id TEXT PRIMARY KEY); INSERT INTO tasks VALUES ('a'),('b');");
 migrate(db);
 db.exec("INSERT INTO task_dependencies VALUES ('b','a')");
 assert.throws(()=>db.exec("INSERT INTO task_dependencies VALUES ('a','a')"));
 assert.throws(()=>db.exec("INSERT INTO task_dependencies VALUES ('b','missing')"));
 db.exec("DELETE FROM tasks WHERE id='a'");
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM task_dependencies').get().n,0);
 }finally{db.close();}
});
