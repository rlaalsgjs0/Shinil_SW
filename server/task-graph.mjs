/* Adapted from graphlib v2.1.8 topsort.js (6cd8a5d17728ae03b544ef9410e1d6f4b71bad17)
Copyright (c) 2012-2014 Chris Pettitt

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

*/
export class CycleException extends Error {}
export function topsort(g){
 const visited=new Set(),stack=new Set(),results=[];
 function visit(node){
  if(stack.has(node))throw new CycleException('Circular dependency');
  if(!visited.has(node)){
   stack.add(node);visited.add(node);
   for(const predecessor of g.predecessors(node))visit(predecessor);
   stack.delete(node);results.push(node);
  }
 }
 for(const node of g.sinks())visit(node);
 if(visited.size!==g.nodeCount())throw new CycleException('Circular dependency');
 return results;
}
export function taskOrder(tasks,dependencies=[]){
 const nodes=new Map(tasks.map(t=>[t.id,[]])),outgoing=new Set();
 if(nodes.size!==tasks.length)throw new Error('Duplicate task');
 for(const {task_id,predecessor_id} of dependencies){
  if(!nodes.has(task_id)||!nodes.has(predecessor_id))throw new Error('Unknown task');
  nodes.get(task_id).push(predecessor_id);outgoing.add(predecessor_id);
 }
 return topsort({predecessors:id=>nodes.get(id),sinks:()=>[...nodes.keys()].filter(id=>!outgoing.has(id)),nodeCount:()=>nodes.size});
}
