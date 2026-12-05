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
 3:st(3,['기점','성균관대역','X','Y'])};
const loc={1:[{vehId:11,stationSeq:1,stateCd:1},{vehId:12,stationSeq:6,stateCd:2}],2:[{vehId:21,stationSeq:1,stateCd:2}],1:[{vehId:11,stationSeq:1,stateCd:1},{vehId:12,stationSeq:6,stateCd:2}]};
global.fetchLog=[];
const ctx={console,Math,JSON,Date,Number,String,Object,Array,isNaN,encodeURIComponent,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v,setProperties:o=>Object.assign(props,o)})},
 CacheService:{getScriptCache:()=>({get:()=>null,put:()=>{}})},
 Utilities:{base64EncodeWebSafe:x=>String(x),computeDigest:(a,u)=>u,DigestAlgorithm:{MD5:1},formatDate:()=>'8'},
 Logger:{log:x=>console.log(x)},
 UrlFetchApp:{fetch:(url)=>{fetchLog.push(url);let body;
   const q=new URL(url).searchParams;
   if(url.includes('realtimePosition')) body={realtimePositionList:pos[decodeURIComponent(url.split('/').pop())]};
   else if(url.includes('getBusRouteListv2')) body={response:{msgBody:{busRouteList:routeList[q.get('keyword')]}}};
   else if(url.includes('getBusRouteStationListv2')) body={response:{msgBody:stations[q.get('routeId')].busRouteStationList?stations[q.get('routeId')]:{busRouteStationList:stations[q.get('routeId')]}}};
   else if(url.includes('getBusLocationListv2')) body={response:{msgBody:{busLocationList:loc[q.get('routeId')]||[]}}};
   else if(url.includes('getBusArrivalListv2')) body={response:{msgBody:{busArrivalList:q.get('stationId')==='101'?{routeId:1,staOrder:2,predictTimeSec1:200,vehId1:11,predictTime2:'',vehId2:''}:[]}}};
   return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(body)};}},
 HtmlService:{}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('/home/claude/commute/Code.gs','utf8'),ctx);
console.log(vm.runInContext('노선찾기()',ctx));
const am=vm.runInContext('getPlan({mode:"am",lat:37.4770,lng:126.8690})',ctx);
console.log(JSON.stringify(am,(k,v)=>typeof v==='number'?Math.round(v*10)/10:v,1));
const pm=vm.runInContext('getPlan({mode:"pm"})',ctx);
console.log(JSON.stringify(pm,(k,v)=>typeof v==='number'?Math.round(v*10)/10:v,1));
console.log("DBG",vm.runInContext(`JSON.stringify(trainsTo_('1호선', L1, L1_ALIAS, L1.indexOf('가산디지털단지'), 'down', {perStop:2.4,noExpress:true,terminalOk:terminalOk_(L1,L1_ALIAS,L1.indexOf('화서'),true,false,['광명'])}))`,ctx));
