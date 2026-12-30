import {naverHeaders,NaverAdsError,NAVER_CUSTOMER_ID} from './naverAds.mjs';

// Official NAVER target gist (targetTp 2 / REGIONAL_TARGET):
// target = {location:{KR:[region codes],OTHERS:["00"]}}; all codes = everywhere.
import {NAVER_REGIONS} from './naverRegions.mjs';
export {NAVER_REGIONS};
const ALL_CODES=NAVER_REGIONS.map(([code])=>code).sort();
const CODE_SET=new Set(ALL_CODES);

export function parseRegionalTarget(target){
  let value=target;
  if(typeof value==='string'){try{value=JSON.parse(value);}catch{return null;}}
  const kr=value?.location?.KR,others=value?.location?.OTHERS;
  if(!Array.isArray(kr)||!Array.isArray(others))return null;
  const codes=[...new Set(kr.map(String))].filter(code=>CODE_SET.has(code)).sort();
  return {codes,foreign:others.map(String).includes('00'),allRegions:codes.length===ALL_CODES.length};
}

export function validateRegionUpdate(input){
  if(!/^grp-[a-zA-Z0-9-]{1,100}$/.test(input.groupId||''))throw new NaverAdsError('광고그룹을 선택해주세요.',400);
  if(!Array.isArray(input.codes)||!input.codes.length||input.codes.length>ALL_CODES.length)throw new NaverAdsError('노출 지역을 1개 이상 선택해주세요.',400);
  const codes=[...new Set(input.codes.map(String))].sort();
  if(codes.some(code=>!CODE_SET.has(code)))throw new NaverAdsError('지역 선택을 확인해주세요.',400);
  if(typeof input.foreign!=='boolean')throw new NaverAdsError('해외 노출 여부를 확인해주세요.',400);
  if(!Array.isArray(input.expectedCodes)||typeof input.expectedForeign!=='boolean')throw new NaverAdsError('현재 지역 설정을 다시 조회해주세요.',400);
  const expectedCodes=[...new Set(input.expectedCodes.map(String))].sort();
  if(expectedCodes.some(code=>!CODE_SET.has(code)))throw new NaverAdsError('현재 지역 설정을 다시 조회해주세요.',400);
  return {groupId:input.groupId,codes,foreign:input.foreign,expectedCodes,expectedForeign:input.expectedForeign};
}

function requester(credentials,fetcher=fetch){
  const deadline=Date.now()+45000;let calls=0;
  return async(path,query={},method='GET',body)=>{
    if(++calls>20||Date.now()>=deadline)throw new NaverAdsError('지역 설정 조회 시간이 초과됐습니다. 다시 조회해주세요.');
    let response;
    try{response=await fetcher(`https://api.searchad.naver.com${path}?${new URLSearchParams(query)}`,{method,headers:naverHeaders(credentials,path,String(Date.now()),method),...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(10000,deadline-Date.now())))});}
    catch{throw new NaverAdsError(method==='PUT'?'지역 변경 응답을 확인하지 못했습니다. 이미 저장됐을 수 있으니 다시 조회해주세요.':'네이버 API 연결에 실패했습니다.');}
    if(!response.ok)throw new NaverAdsError(method==='PUT'?`지역 변경 결과를 확인하지 못했습니다(HTTP ${response.status}). 다시 저장하지 말고 재조회해주세요.`:`지역 설정을 조회하지 못했습니다(HTTP ${response.status}).`,response.status===429?429:502);
    try{return await response.json();}catch{throw new NaverAdsError('응답을 읽지 못했습니다. 다시 조회해주세요.');}
  };
}

async function loadGroupAndTarget(credentials,groupId,request){
  const group=await request(`/ncc/adgroups/${groupId}`);
  if(String(group.customerId)!==NAVER_CUSTOMER_ID||group.nccAdgroupId!==groupId||group.adgroupType!=='WEB_SITE'||group.status==='DELETED')throw new NaverAdsError('연결 계정의 파워링크 광고그룹만 설정할 수 있습니다.',403);
  const targets=await request('/ncc/targets',{ownerId:groupId,types:'REGIONAL_TARGET'});
  if(!Array.isArray(targets))throw new NaverAdsError('지역 설정 응답 형식을 확인해주세요.');
  const regional=targets.filter(t=>t.targetTp==='REGIONAL_TARGET'&&t.ownerId===groupId);
  if(regional.length>1)throw new NaverAdsError('지역 설정이 여러 개라 안전하게 변경할 수 없습니다. 광고주센터에서 확인해주세요.',409);
  const current=regional[0]?parseRegionalTarget(regional[0].target):{codes:[...ALL_CODES],foreign:true,allRegions:true};
  if(!current)throw new NaverAdsError('현재 지역 설정을 해석하지 못했습니다. 광고주센터에서 확인해주세요.',409);
  return {group,target:regional[0]||null,current};
}

export async function loadNaverRegionalTarget(credentials,groupId,fetcher){
  if(credentials.customerId!==NAVER_CUSTOMER_ID)throw new NaverAdsError('연결 계정을 확인해주세요.',403);
  if(!/^grp-[a-zA-Z0-9-]{1,100}$/.test(groupId||''))throw new NaverAdsError('광고그룹을 선택해주세요.',400);
  const request=requester(credentials,fetcher);
  const {group,current}=await loadGroupAndTarget(credentials,groupId,request);
  return {groupId,groupName:group.name,...current,fetchedAt:new Date().toISOString()};
}

export async function updateNaverRegionalTarget(credentials,input,fetcher){
  if(credentials.customerId!==NAVER_CUSTOMER_ID)throw new NaverAdsError('연결 계정을 확인해주세요.',403);
  const value=validateRegionUpdate(input);
  const request=requester(credentials,fetcher);
  const {group,target,current}=await loadGroupAndTarget(credentials,value.groupId,request);
  if(JSON.stringify(current.codes)!==JSON.stringify(value.expectedCodes)||current.foreign!==value.expectedForeign)throw new NaverAdsError('지역 설정이 변경됐습니다. 다시 조회한 후 수정해주세요.',409);
  if(JSON.stringify(current.codes)===JSON.stringify(value.codes)&&current.foreign===value.foreign)throw new NaverAdsError('변경할 지역을 선택해주세요.',400);
  const targetBody={location:{KR:value.codes,OTHERS:value.foreign?['00']:[]}};
  // Exactly one write, never retried. Existing target: PUT /ncc/targets/{id}.
  // No target yet: adgroup field update targetLocation creates it.
  if(target?.nccTargetId){
    await request(`/ncc/targets/${target.nccTargetId}`,{},'PUT',{nccTargetId:target.nccTargetId,ownerId:value.groupId,targetTp:'REGIONAL_TARGET',target:targetBody});
  }else{
    await request(`/ncc/adgroups/${value.groupId}`,{fields:'targetLocation'},'PUT',{nccAdgroupId:value.groupId,targets:[{ownerId:value.groupId,targetTp:'REGIONAL_TARGET',target:targetBody}]});
  }
  let saved;
  try{saved=await loadGroupAndTarget(credentials,value.groupId,request);}
  catch{throw new NaverAdsError('지역 변경 후 저장값 재확인에 실패했습니다. 이미 저장됐을 수 있으니 다시 조회해주세요.');}
  if(JSON.stringify(saved.current.codes)!==JSON.stringify(value.codes)||saved.current.foreign!==value.foreign)throw new NaverAdsError('지역 변경 후 저장값이 일치하지 않습니다. 다시 저장하지 말고 재조회해주세요.',409);
  return {groupId:value.groupId,groupName:group.name,previousCodes:current.codes,previousForeign:current.foreign,codes:value.codes,foreign:value.foreign,allRegions:value.codes.length===ALL_CODES.length,verified:true,verifiedAt:new Date().toISOString()};
}
