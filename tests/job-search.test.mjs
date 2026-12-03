import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet} from '../functions/api/job-search.js';

test('job-search merges both feeds and keeps source labels',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async url=>{
  const value=String(url);
  const body=value.includes('himalayas.app')
   ?{jobs:[{guid:'j2',title:'Java Engineering Manager',companyName:'Sample Two',description:'Java microservices',applicationLink:'https://himalayas.app/jobs/java-manager',locationRestrictions:[{name:'India'}]}]}
   :value.includes('remotive.com')?{jobs:[{id:1,title:'Backend Engineering Manager',company_name:'Sample One',description:'Java backend',url:'https://remotive.com/remote-jobs/software-dev/backend-manager',candidate_required_location:'Worldwide'}]}
   :{jobs:[]};
  return {ok:true,text:async()=>JSON.stringify(body)};
 };
 try{
  const res=await onRequestGet({request:new Request('https://example.com/api/job-search?search=Engineering%20Manager')});
  const data=await res.json();
  assert.equal(res.status,200);
  assert.equal(data.jobs.length,2);
  assert.ok(data.sources.includes('Remotive'));
  assert.ok(data.sources.includes('Himalayas'));
  assert.ok(data.sources.includes('Jobicy'));\n  assert.ok(data.sources.includes('Arbeitnow'));\n  assert.ok(data.sources.includes('Remote OK'));
  assert.equal(data.counts.Remotive,1);
  assert.equal(data.jobs[1].source,'Himalayas');
  assert.equal(data.jobs[1].location,'India');
 }finally{globalThis.fetch=original;}
});
test('job-search returns partial results when one source fails',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async url=>{
  if(String(url).includes('himalayas.app'))throw Error('offline');
  const body=String(url).includes('remotive.com')?{jobs:[{id:1,title:'Java Lead',company_name:'Example',url:'https://remotive.com/remote-jobs/java-lead'}]}:{jobs:[]};
  return {ok:true,text:async()=>JSON.stringify(body)};
 };
 try{
  const res=await onRequestGet({request:new Request('https://example.com/api/job-search?search=Java')});
  const data=await res.json();
  assert.equal(res.status,200);
  assert.equal(data.jobs.length,1);
  assert.ok(data.errors.includes('Himalayas unavailable'));
 }finally{globalThis.fetch=original;}
});

test('fetches public Greenhouse, Lever and Ashby job boards',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async url=>{
  const u=String(url);
  let body=u.includes('api.lever.co')?[]:{jobs:[]};
  if(u.includes('boards-api.greenhouse.io'))body={jobs:[{id:12,title:'Engineering Manager',absolute_url:'https://boards.greenhouse.io/demo/jobs/12',content:'Java',location:{name:'Bengaluru'}}]};
  if(u.includes('api.lever.co')&&u.includes('/demo'))body=[{id:'l1',text:'Java Lead',hostedUrl:'https://jobs.lever.co/demo/l1',descriptionPlain:'Java',categories:{location:'India'}}];
  if(u.includes('api.ashbyhq.com')&&u.includes('/demo'))body={jobs:[{id:'a1',title:'Backend Manager',jobUrl:'https://jobs.ashbyhq.com/demo/a1',descriptionPlain:'Microservices',location:'Remote'}]};
  if(u.includes('jobicy.com/api/jobs'))body={jobs:[{id:'j3',jobTitle:'Backend Manager',companyName:'Sample Jobicy',jobGeo:'APAC',url:'https://jobicy.com/jobs/backend-manager'}]};
  return {ok:true,text:async()=>JSON.stringify(body)};
 };
 try{
  const res=await onRequestGet({request:new Request('https://example.com/api/job-search?search=Manager&boards=greenhouse:demo,lever:demo,ashby:demo')});
  const json=await res.json();
  assert.equal(res.status,200);
  assert.equal(json.jobs.length,4);
  assert.equal(json.counts.Jobicy,1);
  assert.ok(json.sources.includes('greenhouse:demo'));
  assert.ok(json.sources.includes('lever:demo'));
  assert.ok(json.sources.includes('ashby:demo'));
 }finally{globalThis.fetch=original;}
});
test('rejects invalid or missing search terms',async()=>{
 const res=await onRequestGet({request:new Request('https://example.com/api/job-search')});
 assert.equal(res.status,400);
});

test('job search filters unrelated job titles before returning results',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async url=>({ok:true,text:async()=>JSON.stringify(String(url).includes('remotive.com')?{jobs:[{id:'civil',title:'Civil Engineer',company_name:'Build Co',url:'https://remotive.com/remote-jobs/civil'},{id:'software',title:'Software Engineer',company_name:'Code Co',url:'https://remotive.com/remote-jobs/software'}]}:{jobs:[]})});
 try{
  const res=await onRequestGet({request:new Request('https://example.com/api/job-search?search=Civil%20Engineer')});
  const data=await res.json();
  assert.deepEqual(data.jobs.map(j=>j.title),['Civil Engineer']);
 }finally{globalThis.fetch=original;}
});

test('server drops Brazil-only jobs before capping results, but preserves India and worldwide roles',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async url=>{
  const link=String(url);
  const body=link.includes('remotive.com')?{jobs:[
   {id:1,title:'Engineering Manager - Remote within Brazil',company_name:'Brazil Co',candidate_required_location:'Brazil',url:'https://remotive.com/remote-jobs/brazil'},
   {id:2,title:'Engineering Manager India',company_name:'India Co',candidate_required_location:'India',url:'https://remotive.com/remote-jobs/india'},
   {id:3,title:'Engineering Manager Global',company_name:'Global Co',candidate_required_location:'Worldwide',url:'https://remotive.com/remote-jobs/worldwide'}
  ]}:{jobs:[]};
  return {ok:true,text:async()=>JSON.stringify(body)};
 };
 try{
  const response=await onRequestGet({request:new Request('https://example.com/api/job-search?search=Engineering%20Manager')});
  const result=await response.json();
  assert.equal(response.status,200);
  assert.equal(result.excludedCount,1);
  assert.deepEqual(result.jobs.map(j=>j.location).sort(),['India','Worldwide']);
  assert.ok(result.jobs.every(j=>j.eligibility.status==='eligible'));
 }finally{globalThis.fetch=original;}
});

test('automatic employer discovery checks verified India boards and filters Himalayas to India',async()=>{
 const original=globalThis.fetch;const seen=[];
 globalThis.fetch=async url=>{
  const u=String(url);seen.push(u);
  const body=u.includes('api.lever.co')?[]:{jobs:[]};
  return {ok:true,text:async()=>JSON.stringify(body)};
 };
 try{
  const res=await onRequestGet({request:new Request('https://example.com/api/job-search?search=Engineering%20Manager')});
  assert.equal(res.status,200);
  assert.ok(seen.some(u=>u.includes('/postings/hevodata?mode=json')));
  assert.ok(seen.some(u=>u.includes('/postings/acceldata?mode=json')));
  assert.ok(seen.some(u=>u.includes('/job-board/surveymonkey')));
  assert.ok(seen.some(u=>u.includes('himalayas.app/jobs/api/search')&&u.includes('country=IN')));
 }finally{globalThis.fetch=original;}
});

test('adds Arbeitnow and Remote OK postings and deduplicates cross-source URLs',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async url=>{
  const u=String(url);
  let body={jobs:[]};
  if(u.includes('arbeitnow.com/api'))body={data:[{slug:'global-manager',title:'Engineering Manager',company_name:'Work Co',location:'Worldwide',remote:true,url:'https://www.arbeitnow.com/jobs/global-manager',description:'Engineering leadership',created_at:'2026-12-02'}]};
  if(u.includes('remoteok.com/api'))body=[{position:'Engineering Manager',company:'Work Co',location:'Worldwide',id:'987',url:'https://remoteok.com/remote-jobs/987',description:'Engineering leadership'}];
  if(u.includes('remotive.com'))body={jobs:[{id:88,title:'Engineering Manager',company_name:'Work Co',candidate_required_location:'Worldwide',url:'https://remotive.com/remote-jobs/software-dev/manager'}]};
  return {ok:true,text:async()=>JSON.stringify(body)};
 };
 try{
  const response=await onRequestGet({request:new Request('https://example.com/api/job-search?search=Engineering%20Manager')});
  const result=await response.json();
  assert.equal(response.status,200);
  assert.equal(result.jobs.length,3);
  assert.ok(result.sources.includes('Arbeitnow'));
  assert.ok(result.sources.includes('Remote OK'));
 }finally{globalThis.fetch=original;}
});
