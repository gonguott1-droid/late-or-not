const fs=require('fs'), vm=require('vm');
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
  {statnNm:'서울역',updnLine:'1',trainSttus:'1',statnTnm:'신창',trainNo:'K9'},{statnNm:'시청',updnLine:'1',trainSttus:'1',statnTnm:'천안',trainNo:'K10',directAt:'1'},{statnNm:'용산',updnLine:'1',trainSttus:'1',statnTnm:'천안',trainNo:'K3',directAt:'1'},
  {statnNm:'노량진',updnLine:'1',trainSttus:'1',statnTnm:'금천구청',trainNo:'K4'}, // 제외
  {statnNm:'병점',updnLine:'0',trainSttus:'1',statnTnm:'청량리',trainNo:'K5'},
  {statnNm:'서동탄',updnLine:'0',trainSttus:'1',statnTnm:'광운대',trainNo:'K6'},
  {statnNm:'수원',updnLine:'0',trainSttus:'2',statnTnm:'광명',trainNo:'K7'}]};   // 제외
const routeList={ '19':[{routeId:1,routeName:'19',regionName:'수원'}],'62-1':[{routeId:2,routeName:'62-1',regionName:'수원'}],
 '7800':[{routeId:3,routeName:'7800',regionName:'수원'}],'8000':[]};
const st=(n,arr)=>arr.map((s,i)=>({stationId:n*100+i,stationSeq:i+1,stationName:s,x:126.9+i*0.001,y:37.28}));
const stations={1:st(1,['기점','화서역','A','B','경기도동물위생시험소','C','D','경기도동물위생시험소','E','화서역','종점']),
 2:{busRouteStationList:st(2,['기점','성균관대역','A','동물위생시험소','B','성균관대역'])},
 3:st(3,['기점','성균관대역','X','Y']),4:st(4,['기점','성균관대역','Q','동물위생시험소','R']),5:st(5,['기점','시청','동물위생시험소'])};
const loc={4:[{vehId:41,stationSeq:1,stateCd:1}],1:[{vehId:11,stationSeq:1,stateCd:1},{vehId:12,stationSeq:6,stateCd:2}],2:[{vehId:21,stationSeq:1,stateCd:2}],1:[{vehId:11,stationSeq:1,stateCd:1},{vehId:12,stationSeq:6,stateCd:2}]};
global.fetchLog=[];const store={};
const ctx={console,Math,JSON,Date,Number,String,Object,Array,isNaN,encodeURIComponent,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v,setProperties:o=>Object.assign(props,o),deleteProperty:k=>{delete props[k]}})},
 CacheService:{getScriptCache:()=>({get:k=>store[k]||null,getAll:ks=>({}),putAll:()=>{},put:(k,v)=>{if(!k.startsWith('u'))store[k]=v}})},
 Utilities:{base64EncodeWebSafe:x=>String(x),computeDigest:(a,u)=>u,DigestAlgorithm:{MD5:1},formatDate:(d,z,f)=>f==='H'?'8':f==='yyyyMMdd'?'20261126':'0'},
 Logger:{log:x=>console.log(x)},
 UrlFetchApp:{fetchAll:(reqs)=>{global.batch=(global.batch||0)+1;global.batchN=reqs.length;return reqs.map(r=>ctx.UrlFetchApp.fetch(r.url,{},true));},fetch:(url,o,fromAll)=>{if(!fromAll)global.single=(global.single||0)+1;fetchLog.push(url);let body;
   const q=new URL(url).searchParams;
   if(url.includes('infuser.odcloud.kr')) body={paths:{'/15098252/v1/uddi:old':{get:{summary:'환승정보_20240101'}},'/15098252/v1/uddi:new':{get:{summary:'환승정보_20260901'}}}};
   else if(url.includes('api.odcloud.kr')) { if(!url.includes('uddi:new')) throw new Error('wrong path'); body={data:[
     {'고유번호':'1','환승시작역':'가산디지털단지','환승시작역 코드':'2746','환승시작 호선':'7호선','하차 열차 방면':'장암','하차위치(호차)':'3','하차위치(문)':'2','환승종료역':'가산디지털단지','환승 열차 방면':'신창','환승 승차위치(호차)':'6','환승 승차위치(문)':'1','소요시간':'4분 30초'},
     {'고유번호':'2','환승시작역':'가산디지털단지','환승시작역 코드':'2746','환승시작 호선':'1호선','하차 열차 방면':'청량리','하차위치(호차)':'8','하차위치(문)':'4','환승종료역':'가산디지털단지','환승 열차 방면':'석남','환승 승차위치(호차)':'5','환승 승차위치(문)':'3','소요시간':'5분'},
     {'고유번호':'3','환승시작역':'대림','환승시작 호선':'2호선','하차 열차 방면':'x','하차위치(호차)':'1','하차위치(문)':'1','환승종료역':'대림','환승 열차 방면':'y','환승 승차위치(호차)':'1','환승 승차위치(문)':'1','소요시간':'3분'}]}; }
   else if(url.includes('realtimePosition')) body={realtimePositionList:pos[decodeURIComponent(url.split('/').pop())]};
   else if(url.includes('getBusStationViaRouteListv2')) { if(global.noStationApi) throw new Error('HTTP 403 not approved'); body={response:{msgBody:{busRouteList:[{routeId:1,routeName:'19'},{routeId:4,routeName:'35',regionName:'수원'},{routeId:5,routeName:'99',regionName:'수원'}]}}}; }
   else if(url.includes('getBusRouteListv2')) body={response:{msgBody:{busRouteList:routeList[q.get('keyword')]}}};
   else if(url.includes('getBusRouteStationListv2')) body={response:{msgBody:stations[q.get('routeId')].busRouteStationList?stations[q.get('routeId')]:{busRouteStationList:stations[q.get('routeId')]}}};
   else if(url.includes('getBusLocationListv2')) body={response:{msgBody:{busLocationList:loc[q.get('routeId')]||[]}}};
   else if(url.includes('getBusArrivalListv2')) body={response:{msgBody:{busArrivalList:q.get('stationId')==='101'?{routeId:1,staOrder:2,predictTimeSec1:200,vehId1:11,crowded1:2,remainSeatCnt1:-1,predictTime2:'',vehId2:''}:[]}}};
   return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(body)};}},
 HtmlService:{}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('/home/claude/commute/Code.gs','utf8'),ctx);

vm.runInContext('CFG.MIN_PER_STOP.L7=5;',ctx);
console.log(vm.runInContext('노선찾기()',ctx)); console.log(vm.runInContext('diagnose("am")',ctx));
const fmt=r=>{console.log('== mode',r.mode,'origin',r.origin.name,'errors',r.errors,'slow',r.slow);
 for(const o of r.options){console.log(o.name,'도착',o.arrive&&o.arrive.toFixed(1),'leaveIn',o.leaveIn&&o.leaveIn.toFixed(1),'run',JSON.stringify(o.run),o.warn.join('|'));
  for(const l of o.legs)console.log('   ',l.title,l.dep.toFixed(1),'→',l.arr.toFixed(1),'slack',l.slack==null?'-':l.slack.toFixed(1),l.trainNo||l.vehId||'',l.tip?'TIP '+JSON.stringify(l.tip):'',l.fast||'',l.alts?'ALTS '+l.alts.length:'')}
 console.log(' whatIf',JSON.stringify(r.whatIf.map(w=>[w.delay,w.arrive&&+w.arrive.toFixed(1)])),'target',JSON.stringify(r.target));
 console.log(' lines',JSON.stringify(Object.fromEntries(Object.entries(r.lines).map(([k,v])=>[k,{st:v.stations.join(','),marks:v.marks,tr:v.trains.map(t=>t.trainNo+'@'+t.pos)}]))));};

console.log(vm.runInContext('노선찾기()',ctx)); console.log(vm.runInContext('diagnose("am")',ctx));
global.single=0;global.batch=0;
const r=vm.runInContext('getPlan({mode:"pm"})',ctx);
for(const o of r.options){console.log(o.name,'도착',o.arrive);for(const l of o.legs) if(l.kind==='bus') console.log('  ',l.title,'alts',JSON.stringify(l.alts.map(a=>a.route+'@'+a.eta.toFixed(1)+'→'+a.arr.toFixed(1))));}
console.log('fetch batch',global.batch,'single',global.single);
global.noStationApi=true; vm.runInContext('for (const k in MEMO) delete MEMO[k]',ctx);
console.log(vm.runInContext('노선찾기()',ctx).split('\n')[0]);
global.noStationApi=false;
try { console.log(JSON.stringify(vm.runInContext("findList_(gg_('busstationservice/v2/getBusStationViaRouteListv2','stationId=104'),'busRouteList')",ctx))); } catch(e){ console.log('ERR',e.message); }
