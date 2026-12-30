import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {loadNaverRegionalTarget,updateNaverRegionalTarget,validateRegionUpdate,parseRegionalTarget} from '../lib/naverRegionalTarget.mjs';
const creds={customerId:'1051808',apiKey:'test-license',secretKey:'test-secret'};
const group={nccAdgroupId:'grp-one',nccCampaignId:'cmp-one',customerId:1051808,adgroupType:'WEB_SITE',name:'필름'};
function mock({target={location:{KR:['11','02','09'],OTHERS:[]}},hasTarget=true,wrong=false}={}){
  const calls=[];let saved=target;
  return {calls,fetcher:async(url,options)=>{
    const u=new URL(url);calls.push({url,options});
    if(u.pathname==='/ncc/adgroups/grp-one'&&options.method==='GET')return Response.json({...group,...(wrong?{customerId:9}:{})});
    if(u.pathname==='/ncc/targets')return Response.json(hasTarget?[{nccTargetId:'tgt-one',ownerId:'grp-one',targetTp:'REGIONAL_TARGET',target:JSON.stringify(saved)}]:[]);
    if(options.method==='PUT'){
      assert.equal(options.headers['X-Signature'],createHmac('sha256',creds.secretKey).update(`${options.headers['X-Timestamp']}.PUT.${u.pathname}`).digest('base64'));
      const body=JSON.parse(options.body);
      saved=body.target||body.targets[0].target;
      return Response.json({ok:true});
    }
    return Response.json({}, {status:404});
  }};
}
test('parse regional target from JSON string and object',()=>{
  assert.deepEqual(parseRegionalTarget('{"location":{"KR":["11","02"],"OTHERS":["00"]}}'),{codes:['02','11'],foreign:true,allRegions:false});
  assert.equal(parseRegionalTarget('bad'),null);
});
test('load returns current regions; missing target means all regions',async()=>{
  const m=mock();const value=await loadNaverRegionalTarget(creds,'grp-one',m.fetcher);
  assert.deepEqual(value.codes,['02','09','11']);assert.equal(value.foreign,false);
  const none=mock({hasTarget:false});const all=await loadNaverRegionalTarget(creds,'grp-one',none.fetcher);
  assert.equal(all.allRegions,true);assert.equal(all.foreign,true);
});
test('update writes once via target PUT and verifies by re-read',async()=>{
  const m=mock();
  const result=await updateNaverRegionalTarget(creds,{groupId:'grp-one',codes:['11','02'],foreign:false,expectedCodes:['02','09','11'],expectedForeign:false},m.fetcher);
  assert.equal(result.verified,true);assert.deepEqual(result.codes,['02','11']);
  const puts=m.calls.filter(c=>c.options.method==='PUT');assert.equal(puts.length,1);
  assert.match(puts[0].url,/\/ncc\/targets\/tgt-one/);
  assert.deepEqual(JSON.parse(puts[0].options.body).target,{location:{KR:['02','11'],OTHERS:[]}});
});
test('update creates target via adgroup targetLocation when none exists',async()=>{
  const m=mock({hasTarget:false});
  const all=['01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16','17'];
  // after PUT the mock still reports no target, so verification must fail safely without retry
  await assert.rejects(()=>updateNaverRegionalTarget(creds,{groupId:'grp-one',codes:['11','02','09'],foreign:false,expectedCodes:all,expectedForeign:true},m.fetcher),/일치하지 않습니다/);
  assert.equal(m.calls.filter(c=>c.options.method==='PUT').length,1);
});
test('stale expected, cross account and invalid input cannot mutate',async()=>{
  const m=mock();
  await assert.rejects(()=>updateNaverRegionalTarget(creds,{groupId:'grp-one',codes:['11'],foreign:false,expectedCodes:['11'],expectedForeign:false},m.fetcher),/변경됐습니다/);
  assert.ok(m.calls.every(c=>c.options.method==='GET'));
  const w=mock({wrong:true});
  await assert.rejects(()=>loadNaverRegionalTarget(creds,'grp-one',w.fetcher),/파워링크 광고그룹만/);
  for(const patch of [{codes:[]},{codes:['99']},{foreign:'yes'},{groupId:'bad'}])assert.throws(()=>validateRegionUpdate({groupId:'grp-one',codes:['11'],foreign:false,expectedCodes:['11'],expectedForeign:false,...patch}));
});
