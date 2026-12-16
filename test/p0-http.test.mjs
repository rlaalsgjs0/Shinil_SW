import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readBody } from '../server/http.mjs';

test('JSON request body must be an object', async()=>{
  for(const value of ['null','[]','true','42','"text"','{']){
    const req=Readable.from([value]); req.method='POST';
    await assert.rejects(readBody(req), {status:400});
  }
  const req=Readable.from(['{"name":"test"}']); req.method='POST';
  assert.deepEqual(await readBody(req), {name:'test'});
});
