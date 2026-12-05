const fs=require('fs'), vm=require('vm');
function makeCtx(opt={}){
const props={SEOUL_KEY:'k',GG_KEY:'abc'};
// 가짜 데이터
const pos={ '7호선':[ // 상행(0) 철산으로 오는 열차: 광명사거리 도착, 천왕 출발
  {statnNm:'광명사거리',updnLine:'0',trainSttus:'1',statnTnm:'장암',trainNo:'7001'},
  {statnNm:'온수',updnLine:'0',trainSttus:'2',statnTnm:'도봉산',trainNo:'7002'},
  {statnNm:'대림',updnLine:'1',trainSttus:'1',statnTnm:'석남',trainNo:'7101'},
  {statnNm:'숭실대입구',updnLine:'1',trainSttus:'1',statnTnm:'석남',trainNo:'7105'},{statnNm:'이수',updnLine:'1',trainSttus:'1',statnTnm:'석남',trainNo:'7106'},{statnNm:'신풍',updnLine:'1',trainSttus:'1',statnTnm:'석남',trainNo:'7103'}],
 '1호선':[
  {statnNm:'구로',updnLine:'1',trainSttus:'1',statnTnm:'인천',trainNo:'K1'},     // 제외(인천행)
  {statnNm:'영등포',updnLine:'1',trainSttus:'2',statnTnm:'천안',trainNo:'K2',directAt:'0'},
  {statnNm:'금정',updnLine:'1',trainSttus:'2',statnTnm:'천안',trainNo:'K20'},{statnNm:'금정',updnLine:'0',trainSttus:'1',statnTnm:'청량리',trainNo:'K21'},{statnNm:'서울역',updnLine:'1',trainSttus:'1',statnTnm:'신창',trainNo:'K9'},{statnNm:'시청',updnLine:'1',trainSttus:'1',statnTnm:'천안',trainNo:'K10',directAt:'1'},{statnNm:'용산',updnLine:'1',trainSttus:'1',statnTnm:'천안',trainNo:'K3',directAt:'1'},
  {statnNm:'노량진',updnLine:'1',trainSttus:'1',statnTnm:'금천구청',trainNo:'K4'}, // 제외
  {statnNm:'병점',updnLine:'0',trainSttus:'1',statnTnm:'청량리',trainNo:'K5'},
  {statnNm:'서동탄',updnLine:'0',trainSttus:'1',statnTnm:'광운대',trainNo:'K6'},
  {statnNm:'수원',updnLine:'0',trainSttus:'2',statnTnm:'광명',trainNo:'K7'}]};   // 제외
if(opt.pos7) pos['7호선']=opt.pos7(pos['7호선'].map(t=>Object.assign({},t)));
if(opt.pos1) pos['1호선']=opt.pos1(pos['1호선'].map(t=>Object.assign({},t)));
const routeList={ '19':[{routeId:1,routeName:'19',regionName:'수원'}],'62-1':[{routeId:2,routeName:'62-1',regionName:'수원'}],
 '7800':[{routeId:3,routeName:'7800',regionName:'수원'}],'8000':[]};
const st=(n,arr)=>arr.map((s,i)=>({stationId:n*100+i,stationSeq:i+1,stationName:s,x:126.9+i*0.001,y:37.28,turnYn:(opt.turn&&opt.turn[n]===i+1)?'Y':'N'}));
const stations={1:st(1,['기점','화서역','A','B','경기도동물위생시험소','C','D','경기도동물위생시험소','E','화서역','종점']),
 2:{busRouteStationList:st(2,['기점','성균관대역','A','동물위생시험소','B','성균관대역'])},
 3:st(3,['기점','성균관대역','X','Y']),4:st(4,['기점','성균관대역','Q','동물위생시험소','R']),5:st(5,['기점','시청','동물위생시험소'])};
const loc={4:[{vehId:41,stationSeq:1,stateCd:1}],1:[{vehId:11,stationSeq:1,stateCd:1},{vehId:12,stationSeq:6,stateCd:2}],2:[{vehId:21,stationSeq:1,stateCd:2}],1:[{vehId:11,stationSeq:1,stateCd:1},{vehId:12,stationSeq:6,stateCd:2}]};
const fetchLog=[];const store={};
const ctx={console,Math,JSON,Date,Number,String,Object,Array,isNaN,encodeURIComponent,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v,setProperties:o=>Object.assign(props,o),deleteProperty:k=>{delete props[k]}})},
 CacheService:{getScriptCache:()=>({get:k=>store[k]||null,getAll:ks=>({}),putAll:()=>{},put:(k,v)=>{if(!k.startsWith('u'))store[k]=v}})},
 Utilities:{base64EncodeWebSafe:x=>String(x),computeDigest:(a,u)=>u,DigestAlgorithm:{MD5:1},formatDate:(d,z,f)=>f==='H'?String(opt.hour!=null?opt.hour:8):f==='m'?String(opt.minute||0):f==='HH:mm'?String(opt.hour!=null?opt.hour:8).padStart(2,'0')+':'+String(opt.minute||0).padStart(2,'0'):f==='yyyyMMdd'?'20261126':'0'},
 Logger:{log:x=>console.log(x)},
 UrlFetchApp:{fetchAll:(reqs)=>{return reqs.map(r=>ctx.UrlFetchApp.fetch(r.url,{},true));},fetch:(url,o,fromAll)=>{fetchLog.push(url);let body;
   if(opt.quota && url.includes('apis.data.go.kr')) return {getResponseCode:()=>429,getContentText:()=>'LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR'};
   const q=new URL(url).searchParams;
   if(url.includes('infuser.odcloud.kr')) body={paths:{'/15098252/v1/uddi:old':{get:{summary:'환승정보_20240101'}},'/15098252/v1/uddi:new':{get:{summary:'환승정보_20260901'}}}};
   else if(url.includes('api.odcloud.kr')) { if(!url.includes('uddi:new')) throw new Error('wrong path'); body={data:[
     {'고유번호':'1','환승시작역':'가산디지털단지','환승시작역 코드':'2746','환승시작 호선':'7호선','하차 열차 방면':'장암','하차위치(호차)':'3','하차위치(문)':'2','환승종료역':'가산디지털단지','환승 열차 방면':'신창','환승 승차위치(호차)':'6','환승 승차위치(문)':'1','소요시간':'4분 30초'},
     {'고유번호':'2','환승시작역':'가산디지털단지','환승시작역 코드':'2746','환승시작 호선':'1호선','하차 열차 방면':'청량리','하차위치(호차)':'8','하차위치(문)':'4','환승종료역':'가산디지털단지','환승 열차 방면':'석남','환승 승차위치(호차)':'5','환승 승차위치(문)':'3','소요시간':'5분'},
     {'고유번호':'3','환승시작역':'대림','환승시작 호선':'2호선','하차 열차 방면':'x','하차위치(호차)':'1','하차위치(문)':'1','환승종료역':'대림','환승 열차 방면':'y','환승 승차위치(호차)':'1','환승 승차위치(문)':'1','소요시간':'3분'}]}; }
   else if(url.includes('realtimePosition')) body={realtimePositionList:pos[decodeURIComponent(url.split('/').pop())]};
   else if(url.includes('getBusStationViaRouteListv2')) { if(global.noStationApi) throw new Error('HTTP 403 not approved'); body={response:{msgBody:{busRouteList:[{routeId:1,routeName:'19'},{routeId:4,routeName:'35',regionName:'수원'},{routeId:5,routeName:'99',regionName:'수원'}]}}}; }
   else if(url.includes('getBusStationListv2')) { const kw=q.get('keyword'); const seen={}; const out=[];
     Object.values(stations).forEach(v=>{(v.busRouteStationList||v).forEach(x=>{ if(String(x.stationName).indexOf(kw)>=0 && !seen[x.stationId]){seen[x.stationId]=1; out.push({stationId:x.stationId,stationName:x.stationName,x:x.x,y:x.y});} });});
     body={response:{msgBody:{busStationList:out}}}; }
   else if(url.includes('getBusRouteInfoItemv2')) body={response:{msgBody:{busRouteInfoItem:{routeId:q.get('routeId'),upLastTime:opt.lastTime||'22:30',downLastTime:opt.downTime||'23:00',upFirstTime:'05:30',downFirstTime:'06:00'}}}};
   else if(url.includes('api.open-meteo.com')) body={current:{weather_code:opt.weather==='rain'?63:opt.weather==='snow'?73:0,precipitation:opt.weather?1.2:0,rain:opt.weather==='rain'?1.2:0,snowfall:opt.weather==='snow'?0.8:0}};
   else if(url.includes('getBusRouteListv2')) body={response:{msgBody:{busRouteList:routeList[q.get('keyword')]}}};
   else if(url.includes('getBusRouteStationListv2')) body={response:{msgBody:stations[q.get('routeId')].busRouteStationList?stations[q.get('routeId')]:{busRouteStationList:stations[q.get('routeId')]}}};
   else if(url.includes('getBusLocationListv2')) body={response:{msgBody:{busLocationList:loc[q.get('routeId')]||[]}}};
   else if(url.includes('getBusArrivalListv2')) body={response:{msgBody:{busArrivalList:q.get('stationId')==='101'?{routeId:1,staOrder:2,predictTimeSec1:200,vehId1:11,crowded1:2,remainSeatCnt1:-1,predictTime2:'',vehId2:''}:[]}}};
   return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(body)};}},
 HtmlService:{}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('/home/claude/commute/Code.gs','utf8'),ctx);

vm.runInContext('CFG.MIN_PER_STOP.L7=5;',ctx);
const run=(code)=>vm.runInContext(code,ctx);
return {ctx,props,store,fetchLog,run,plan:q=>JSON.parse(JSON.stringify(run('getPlan('+JSON.stringify(q)+')')))};
}
module.exports={makeCtx};
