'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHandler} = require('../api/school.js');
const SITE='https://bettersms-ipad-study-8c42.vercel.app';
const TARGET='https://sms.twghlkss.edu.hk/api/v1/';
function req({method='GET',url='/api/school?kind=homework',headers={}}={}) {return {method,url,headers};}
function response() {
 const headers={};return {headers,statusCode:200,setHeader(k,v){headers[k.toLowerCase()]=v;},end(body){this.body=Buffer.from(body||'');}};
}
const fakeToken='FAKE_READ_ONLY_TOKEN_NOT_REAL';
const defaultHeaders={authorization:`Bearer ${fakeToken}`,origin:SITE,'sec-fetch-site':'same-origin'};
async function run(q, fetcher=()=>{throw Error('network must not be reached')}) {const res=response();await createHandler(fetcher)(q,res);return res;}
const jsonBody={fictional:true, homework:[], reminders:[]};
function upstream(status=200,opts={}) {
 const data=opts.data===undefined?JSON.stringify(jsonBody):opts.data;
 const response=new Response(data,{status,headers:opts.headers||{'content-type':'application/json'}});
 if(opts.url)Object.defineProperty(response,'url',{value:opts.url});
 return response;
}
test('only the two fixed school destinations receive the bearer header and no other user headers',async()=>{
 for(const [kind,path] of [['homework','homework.php'],['quiz','quizzes.php']]){
  let called=0;
  const res=await run(req({url:`/api/school?kind=${kind}`,headers:{...defaultHeaders,cookie:'fictional_session=secret','x-attacker':'yes'}}),async(url,opt)=>{
   called++;assert.equal(url,TARGET+path);assert.equal(opt.method,'GET');assert.deepEqual(opt.headers,{Authorization:`Bearer ${fakeToken}`,Accept:'application/json'});
   assert.equal(opt.redirect,'error');assert.equal(opt.cache,'no-store');return upstream();
  });
  assert.equal(called,1);assert.equal(res.statusCode,200);assert.deepEqual(JSON.parse(res.body),jsonBody);
  assert.match(res.headers['cache-control'],/no-store/);assert.equal(res.headers['vercel-cdn-cache-control'],'no-store');
  assert.equal(res.headers['access-control-allow-origin'],undefined);assert.equal(res.headers['set-cookie'],undefined);
  assert.ok(!JSON.stringify(res.headers).includes(fakeToken));
 }
});
test('rejects methods, foreign origins, invalid kinds, extra/duplicate query parameters and invalid auth before network',async()=>{
 const cases=[
  [req({method:'POST',headers:defaultHeaders}),405], [req({method:'OPTIONS',headers:defaultHeaders}),405],
  [req({headers:{...defaultHeaders,origin:'https://attacker.example'}}),403],
  [req({headers:{...defaultHeaders,'sec-fetch-site':'cross-site'}}),403],
  [req({url:'/api/school?kind=https://attacker.example',headers:defaultHeaders}),400],
  [req({url:'/api/school?kind=__proto__',headers:defaultHeaders}),400],
  [req({url:'/api/school?kind=homework&url=https://attacker.example',headers:defaultHeaders}),400],
  [req({url:'/api/school?kind=homework&kind=quiz',headers:defaultHeaders}),400],
  [req({url:'/api/school',headers:defaultHeaders}),400], [req({headers:{origin:SITE}}),401],
  [req({headers:{...defaultHeaders,authorization:'Bearer has space'}}),401],
  [req({headers:{...defaultHeaders,authorization:'Bearer '+ 'x'.repeat(4097)}}),401]
 ];
 for(const [q,status] of cases){const res=await run(q);assert.equal(res.statusCode,status,JSON.stringify(q));assert.ok(!res.body.toString().includes(fakeToken));}
});
test('upstream authentication and rate errors do not disclose bodies or cookies',async()=>{
 for(const status of [401,403,429,500]){
  const res=await run(req({headers:defaultHeaders}),async()=>upstream(status,{data:'SENSITIVE_FICTIONAL_UPSTREAM',headers:{'retry-after':'60','set-cookie':'FictionalCookie=42'}}));
  assert.equal(res.statusCode,status===500?502:status);assert.ok(!res.body.toString().includes('SENSITIVE_FICTIONAL_UPSTREAM'));
  assert.equal(res.headers['set-cookie'],undefined);if(status===429)assert.equal(res.headers['retry-after'],'60');
 }
});
test('does not follow or relay redirects or a different final upstream URL',async()=>{
 const redirect=await run(req({headers:defaultHeaders}),async()=>{throw Error('redirect deliberately refused');});
 assert.equal(redirect.statusCode,502);assert.equal(redirect.headers.location,undefined);
 const mismatched=await run(req({headers:defaultHeaders}),async()=>upstream(200,{url:'https://attacker.example/'}));
 assert.equal(mismatched.statusCode,502);assert.equal(mismatched.headers.location,undefined);
});
test('caps upstream bytes, including when the content length lies',async()=>{
 const tooLarge=await run(req({headers:defaultHeaders}),async()=>upstream(200,{data:'x'.repeat(8_000_001),headers:{'content-length':'1'}}));
 assert.equal(tooLarge.statusCode,502);assert.match(tooLarge.body.toString(),/upstream_too_large/);assert.ok(tooLarge.body.length<100);
 const declared=await run(req({headers:defaultHeaders}),async()=>upstream(200,{data:'small',headers:{'content-length':'8000001'}}));
 assert.equal(declared.statusCode,502);
});
