import {marketingAdmin,marketingJson,marketingError,connectionRow,publicConnection,withMarketingLock} from '../../../../../lib/onlineSalesServer';
import {naverCredentials} from '../../../../../lib/naverAds.mjs';
import {syncNaver,naverKeywords,naverExpand,naverResearch,naverUpdateBid,naverTopKeywords,naverRankDetails,naverRegionTarget,naverUpdateRegionTarget} from '../../../../../lib/naverSalesServer';
import {MARKETING_COMPANY_ID} from '../../../../../lib/onlineSales.mjs';
export const runtime='nodejs';
export const maxDuration=120;
export async function GET(request){
  try{const {db}=await marketingAdmin(request);return marketingJson(publicConnection(await connectionRow(db,'naver')));}
  catch(e){return marketingError(e);}
}
export async function POST(request){
  try{
    const {db,userId}=await marketingAdmin(request);
    if(Number(request.headers.get('content-length'))>16000)return marketingJson({error:'요청이 너무 큽니다.'},413);
    const body=await request.json();
    if(body.action==='topKeywords')return marketingJson(await naverTopKeywords(db));
    if(body.action==='rankDetails')return marketingJson(await naverRankDetails(db,body));
    if(body.action==='updateBid')return marketingJson(await naverUpdateBid(db,body,userId));
    if(body.action==='connect')return marketingJson(await syncNaver(db,naverCredentials(body)));
    if(body.action==='relatedKeywords')return marketingJson(await naverResearch(db,body));
    if(body.action==='previewExpansion')return marketingJson(await naverExpand(db,body));
    if(body.action==='addKeywords')return marketingJson(await naverExpand(db,body,true));
    if(body.action==='regionTarget')return marketingJson(await naverRegionTarget(db,body));
    if(body.action==='updateRegionTarget')return marketingJson(await naverUpdateRegionTarget(db,body,userId));
    if(body.action==='sync')return marketingJson(await syncNaver(db));
    if(body.action==='keywords')return marketingJson(await naverKeywords(db,String(body.groupId||'')));
    if(body.action==='disconnect'){
      await withMarketingLock(db,async token=>{
        const {error}=await db.from('online_sales_connections').update({advertiser_id:null,api_key_ciphertext:null,snapshot:null,last_synced_at:null,last_error:null}).eq('company_id',MARKETING_COMPANY_ID).eq('platform','naver').eq('lock_token',token);if(error)throw error;
      },'naver');
      return marketingJson(publicConnection(await connectionRow(db,'naver')));
    }
    return marketingJson({error:'지원하지 않는 작업입니다.'},400);
  }catch(e){return marketingError(e);}
}
