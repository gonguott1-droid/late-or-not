/**
 * 출퇴근 실시간 — 철산역 ↔ 경기도동물위생시험소
 * 경로: 철산(7호선) ⇄ 가산디지털단지 ⇄ 1호선 ⇄ 성균관대·화서 ⇄ 버스 ⇄ 시험소
 *
 * 처음 한 번만:
 *  1) 아래 키저장() 함수 안에 키 두 개를 붙여넣고 ▶실행
 *  2) 노선찾기() ▶실행 → 실행 로그에서 정류장이 제대로 잡혔는지 확인
 *  3) 배포 → 새 배포 → 웹 앱 → 나온 주소를 휴대폰 홈 화면에 추가
 */

// ───────────── 1. 키 넣는 곳 ─────────────
function 키저장() {
  PropertiesService.getScriptProperties().setProperties({
    SEOUL_KEY: '여기에_서울열린데이터광장_실시간지하철_인증키',
    GG_KEY: '여기에_공공데이터포털_일반인증키(Decoding)'
  });
  Logger.log('저장 완료. 이제 노선찾기()를 실행하세요.');
}

// ───────────── 2. 설정값 (필요하면 숫자만 고치세요) ─────────────
const CFG = {
  ORIGIN: { name: '철산', line: '7', lat: 37.4760, lng: 126.8679 },  // 기본 출발역 (주소에 ?from=역이름 으로 바꿀 수 있음)
  WALK_M_PER_MIN: 70,        // 걷는 속도 (m/분) — 페이지가 내 걸음을 학습하면 그 값을 대신 씀
  RUN_FACTOR: 1.8,           // 뛰면 걷기보다 몇 배 빠른지
  DETOUR: 1.3,               // 직선거리 → 실제 걷는 거리 보정
  GATE_MIN: 2,               // 출발역 입구 → 승강장
  GASAN_TRANSFER_MIN: 6,     // 가산디지털단지 7호선 ⇄ 1호선 환승 (걸어서)
  GASAN_TRANSFER_RUN: 4,     // 같은 환승을 서두르면
  STATION_EXIT_MIN: { '성균관대': 4, '화서': 3 },  // 1호선 승강장 ⇄ 버스정류장
  LAB_WALK_MIN: 3,           // 시험소 정류장 ⇄ 시험소
  MIN_PER_STOP: { L7: 2.0, L1: 2.4, L1_EXP: 1.8, BUS: 1.6 },
  MAX_STOPS_AHEAD: 18,       // 이보다 먼 열차는 무시
  SWEEP_MAX_MIN: 20,         // "늦게 나가면?" 계산 범위(분)
  CACHE_SEC: 20,
  LOC_ROUTES_PER_GROUP: 3,   // 역 그룹마다 위치를 계속 추적할 노선 수 (나머지는 도착정보로 비교 — API 하루 한도 아끼기)
  LOC_CACHE_SEC: 40,
  BUS_FAR_MIN: 20,           // 버스 탈 때까지 이보다 많이 남으면 버스 정보는 천천히 받기
  BUS_FAR_CACHE_SEC: 150,    //   그때 재사용하는 시간(초)
  DAILY_LIMIT: 1000,         // API 하루 한도(개발계정). 운영계정이면 늘려 주세요
  THRIFT_AT: 0.8,
  STALL_MIN: 5,              // 열차가 이 분 넘게 같은 자리면 '멈춤'
  STALL_TRAINS: 3,           //   내 구간에서 이만큼 멈춰 있으면 운행 이상 의심            // 한도의 이 비율을 넘으면 아끼기 모드(재사용 시간 3배)         // 버스 위치(멀리 있는 버스용)는 조금 덜 자주 받기
  MORNING_UNTIL_HOUR: 12     // 자동 모드: 12시 전이면 출근
};
// 1호선 급행 정차역 (가정 — 실제와 다르면 고쳐 주세요. 둘 다 이 목록에 있어야 급행을 태워요)
const L1_EXPRESS = ['서울역','용산','노량진','영등포','신도림','구로','가산디지털단지','금천구청','안양','금정','군포',
  '의왕','성균관대','수원','병점','오산','서정리','평택','성환','천안'];

// 버스: 역 쪽 정류장 이름, 시험소 쪽 정류장 이름 (부분 일치)
const GROUPS = {
  '성균관대': { routes: ['62-1', '7800', '8000'], stationKw: ['성균관대역'], stationKwFallback: ['성균관대'] },
  '화서':     { routes: ['19'],                  stationKw: ['화서역'],     stationKwFallback: ['화서'] }
};
const LAB_KW = ['동물위생시험소', '위생시험소'];
/* 경로 설정: 평소(위 GROUPS·LAB_KW)와, 설정에서 만든 "내 경로"(1호선 내릴 역들 + 최종 정류장) */
/** @typedef {{ key: string, groups: Object<string, any>, labKw: string[], dest: string, destWalk: number, seeds: boolean }} RouteCfg */
/** @type {RouteCfg} */
const DEFAULT_RC = { key: '', groups: GROUPS, labKw: LAB_KW, dest: '시험소', destWalk: CFG.LAB_WALK_MIN, seeds: true };
function hash_(t) { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0; return h.toString(36); }
/** route: { alights: ['화서', ...], dest: '정류장 이름' } → 계산용 설정. 없으면 평소 경로 */
function rcOf_(route) {
  if (!route || !route.alights || !route.dest) return DEFAULT_RC;
  const dest = String(route.dest).trim();
  if (dest.length < 2) throw new Error('최종 정류장 이름을 두 글자 이상 넣어 주세요.');
  const groups = {};
  route.alights.slice(0, 3).forEach(a => {
    const i = idxOf_(L1, String(a).trim(), L1_ALIAS);
    if (i < 0) throw new Error("내릴 역 '" + a + "'은 1호선에서 찾지 못했어요.");
    const nm = L1[i];
    groups[nm] = { routes: [], stationKw: [nm + '역'], stationKwFallback: [nm], exit: CFG.STATION_EXIT_MIN[nm] || 3 };
  });
  if (!Object.keys(groups).length) throw new Error('1호선 내릴 역을 하나 이상 골라 주세요.');
  const key = hash_(Object.keys(groups).join(',') + '>' + dest);
  return { key: key, groups: groups, labKw: [dest], dest: dest, destWalk: 2, seeds: false };
}
function exitMin_(rc, g) { return (rc.groups[g] && rc.groups[g].exit) || CFG.STATION_EXIT_MIN[g] || 3; }

// 역 순서 (위치 → 도착 예상 계산용)
const L1 = ['청량리','제기동','신설동','동묘앞','동대문','종로5가','종로3가','종각','시청','서울역','남영','용산',
  '노량진','대방','신길','영등포','신도림','구로','가산디지털단지','독산','금천구청','석수','관악','안양','명학',
  '금정','군포','당정','의왕','성균관대','화서','수원','세류','병점','세마','오산대','오산','진위','송탄','서정리',
  '평택지제','평택','성환','직산','두정','천안','봉명','쌍용','아산','탕정','배방','온양온천','신창'];
const L1_ALIAS = { '서동탄': '세마' };
const L7 = ['장암','도봉산','수락산','마들','노원','중계','하계','공릉','태릉입구','먹골','중화','상봉','면목','사가정',
  '용마산','중곡','군자','어린이대공원','건대입구','뚝섬유원지','청담','강남구청','학동','논현','반포','고속터미널',
  '내방','이수','남성','숭실대입구','상도','장승배기','신대방삼거리','보라매','신풍','대림','남구로','가산디지털단지',
  '철산','광명사거리','천왕','온수','까치울','부천종합운동장','춘의','신중동','부천시청','상동','삼산체육관','굴포천',
  '부평구청','산곡','석남'];

// ───────────── 3. 웹 페이지 ─────────────
function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('놓치면 지각')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')   // 손가락으로 확대 허용
    // GitHub Pages 같은 다른 페이지 안(iframe)에 넣어 열 수 있게. 그러면 위쪽 'Apps Script 사용자가 만들었습니다' 줄이 숨겨짐
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ───────────── 4. 공통 도구 ─────────────
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }

const MEMO = {};
/* 오늘 부른 횟수(서비스별). 한 번 계산이 끝날 때 한꺼번에 저장 */
const USE = {};
function countUse_(url) { const s = svcOf_(url) || 'other'; USE[s] = (USE[s] || 0) + 1; }
function usage_(flush) {
  let u = null;
  try { u = JSON.parse(prop_('USAGE') || 'null'); } catch (e) {}
  if (!u || u.d !== todayKey_()) u = { d: todayKey_(), c: {} };
  if (flush && Object.keys(USE).length) {
    Object.keys(USE).forEach(k => { u.c[k] = (u.c[k] || 0) + USE[k]; delete USE[k]; });
    try { PropertiesService.getScriptProperties().setProperty('USAGE', JSON.stringify(u)); } catch (e) {}
  }
  return u.c;
}
function thrift_(c) { return Object.keys(c).some(k => k !== 'other' && c[k] >= CFG.DAILY_LIMIT * CFG.THRIFT_AT); }   // 한 번 계산하는 동안 같은 주소는 한 번만 부름 (API 하루 한도 아끼기)
// 하루 한도 초과(HTTP 429)를 기억해 두고, 그날은 그 API를 다시 부르지 않음 (자정에 초기화)
function svcOf_(url) { const m = String(url).match(/6410000\/([a-z]+)/); return m ? m[1] : String(url).indexOf('swopenapi') >= 0 ? 'subway' : String(url).indexOf('open-meteo') >= 0 ? 'weather' : ''; }
function todayKey_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd'); }
function quotaOut_(url) { const svc = svcOf_(url); return svc && prop_('QUOTA_' + svc) === todayKey_(); }
function noteQuota_(url, code, text) {
  if (code === 429 || String(text).indexOf('LIMITED_NUMBER_OF_SERVICE_REQUESTS') >= 0) {
    const svc = svcOf_(url);
    if (svc) PropertiesService.getScriptProperties().setProperty('QUOTA_' + svc, todayKey_());
    return true;
  }
  return false;
}
const QUOTA_NAMES = { weather: '날씨', busarrivalservice: '버스 도착정보', buslocationservice: '버스 위치정보', busrouteservice: '버스 노선', busstationservice: '정류소', subway: '지하철 실시간' };
function quotaList_() { return Object.keys(QUOTA_NAMES).filter(k => prop_('QUOTA_' + k) === todayKey_()).map(k => QUOTA_NAMES[k]); }
function cacheKey_(url) { return 'u' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, url)); }
/** 여러 주소를 동시에 받아 둠 (하나씩 차례로 부르는 것보다 훨씬 빠름) */
function prefetch_(urls, cacheSec) {
  urls = urls.filter((u, i) => u && urls.indexOf(u) === i && !MEMO[u] && !quotaOut_(u));
  if (!urls.length) return;
  const cache = CacheService.getScriptCache();
  const keys = urls.map(cacheKey_);
  let hits = {};
  try { hits = cache.getAll(keys) || {}; } catch (e) {}
  const need = [];
  urls.forEach((u, i) => {
    const h = hits[keys[i]];
    if (h) { try { MEMO[u] = JSON.parse(h); return; } catch (e) {} }
    need.push(u);
  });
  if (!need.length) return;
  let res = [];
  need.forEach(countUse_);
  try { res = UrlFetchApp.fetchAll(need.map(u => ({ url: u, muteHttpExceptions: true }))); } catch (e) { return; }
  const put = {};
  res.forEach((r, i) => {
    if (r.getResponseCode() !== 200) { noteQuota_(need[i], r.getResponseCode(), r.getContentText()); return; }   // 실패한 건 나중에 fetchJson_이 다시 부르며 오류를 알려 줌
    const text = r.getContentText('UTF-8');
    try { MEMO[need[i]] = JSON.parse(text); if (text.length < 90000) put[cacheKey_(need[i])] = text; } catch (e) {}
  });
  try { if (Object.keys(put).length) cache.putAll(put, cacheSec); } catch (e) {}
}
function fetchJson_(url, cacheSec) {
  if (MEMO[url]) return MEMO[url];
  const cache = CacheService.getScriptCache();
  const ck = cacheKey_(url);
  const hit = cacheSec ? cache.get(ck) : null;
  if (hit) return (MEMO[url] = JSON.parse(hit));
  if (quotaOut_(url)) throw new Error('오늘 ' + (QUOTA_NAMES[svcOf_(url)] || 'API') + ' 사용 한도를 다 썼어요 (자정에 초기화)');
  countUse_(url);
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  const text = res.getContentText('UTF-8');
  if (noteQuota_(url, res.getResponseCode(), text)) throw new Error('오늘 ' + (QUOTA_NAMES[svcOf_(url)] || 'API') + ' 사용 한도를 다 썼어요 (자정에 초기화)');
  if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode() + ' ' + text.slice(0, 150));
  let json;
  try { json = JSON.parse(text); }
  catch (e) { throw new Error('응답이 JSON이 아님(키 확인): ' + text.slice(0, 150)); }
  if (cacheSec) { try { cache.put(ck, text, cacheSec); } catch (e) { /* 100KB 초과 시 캐시 생략 */ } }
  return (MEMO[url] = json);
}

// 응답 어디에 있든 key 이름의 목록을 찾아 배열로 돌려줌 (항목 1개면 객체로 오는 경우 대비)
function findList_(obj, key) {
  if (!obj || typeof obj !== 'object') return [];
  if (key in obj) { const v = obj[key]; return v == null ? [] : (Array.isArray(v) ? v : [v]); }
  for (const k in obj) { const r = findList_(obj[k], key); if (r.length) return r; }
  return [];
}

function ggKey_() {
  const k = prop_('GG_KEY');
  if (!k || k.indexOf('여기에') === 0) throw new Error('공공데이터포털 키(GG_KEY)가 없어요');
  return k.indexOf('%') >= 0 ? k : encodeURIComponent(k);
}
function ggUrl_(path, query) {
  return 'https://apis.data.go.kr/6410000/' + path + '?serviceKey=' + ggKey_() + '&format=json&' + query;
}
function gg_(path, query, cacheSec) { return fetchJson_(ggUrl_(path, query), cacheSec); }
function seoulPosUrl_(line) {
  const k = prop_('SEOUL_KEY');
  if (!k || k.indexOf('여기에') === 0) throw new Error('서울 지하철 키(SEOUL_KEY)가 없어요');
  return 'http://swopenapi.seoul.go.kr/api/subway/' + encodeURIComponent(k) + '/json/realtimePosition/0/200/' + encodeURIComponent(line);
}
const POS_MEMO = {};
function seoulPos_(line) {
  if (!POS_MEMO[line]) POS_MEMO[line] = findList_(fetchJson_(seoulPosUrl_(line), SEC.subway), 'realtimePositionList');
  return POS_MEMO[line];
}
/** 이번 계산에서 쓸 재사용 시간(초). getPlan이 상황에 맞게 바꿈 */
const SEC = { subway: CFG.CACHE_SEC, bus: CFG.CACHE_SEC, loc: CFG.LOC_CACHE_SEC };
const LIST_MEMO = {};
function ggList_(path, query, key) {
  const k = path + '?' + query;
  const sec = path.indexOf('location') >= 0 ? SEC.loc : path.indexOf('arrival') >= 0 ? SEC.bus : CFG.CACHE_SEC;
  if (!LIST_MEMO[k]) LIST_MEMO[k] = findList_(gg_(path, query, sec), key);
  return LIST_MEMO[k];
}

function distM_(a, b) {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
function walkMin_(from, to, speed) {
  if (!from || !to || !to.lat) return 0;
  return distM_(from, to) * CFG.DETOUR / (speed || CFG.WALK_M_PER_MIN);
}

// ───────────── 5. 버스 노선·정류장 자동 찾기 ─────────────
function 노선찾기(rc) {
  if (!rc || !rc.groups) rc = DEFAULT_RC;   // 편집기에서 그냥 실행하면 평소 경로
  const GROUPS = rc.groups, LAB_KW = rc.labKw;
  const report = [];
  const stCache = {};
  const stationsOf = routeId => stCache[routeId] || (stCache[routeId] =
    findList_(gg_('busrouteservice/v2/getBusRouteStationListv2', 'routeId=' + routeId), 'busRouteStationList')
      .map(s => ({ id: String(s.stationId), seq: Number(s.stationSeq), name: String(s.stationName), lat: Number(s.y), lng: Number(s.x) })));
  const isLab = s => LAB_KW.some(k => s.name.indexOf(k) >= 0);

  // 1) 출발점: 알고 있는 노선(GROUPS)으로 시험소 정류장을 찾음
  const cands = {};   // routeId → {name, region}
  const labStops = {};
  if (!rc.seeds) {   // 내 경로: 최종 정류장 이름으로 정류장 검색
    try {
      findList_(gg_('busstationservice/v2/getBusStationListv2', 'keyword=' + encodeURIComponent(rc.dest)), 'busStationList')
        .filter(s => isLab({ name: String(s.stationName) })).slice(0, 8).forEach(s => { labStops[String(s.stationId)] = String(s.stationName); });
    } catch (e) { report.push('✗ 정류장 검색 실패: ' + String(e.message).slice(0, 80)); }
    if (!Object.keys(labStops).length) report.push("✗ '" + rc.dest + "' 이름의 정류장을 찾지 못했어요");
  }
  for (const g in GROUPS) for (const name of GROUPS[g].routes) {
    let list = [];
    try { list = findList_(gg_('busrouteservice/v2/getBusRouteListv2', 'keyword=' + encodeURIComponent(name)), 'busRouteList').filter(r => String(r.routeName) === name); } catch (e) {}
    list.forEach(r => {
      cands[String(r.routeId)] = { name: name, region: r.regionName };
      try { stationsOf(String(r.routeId)).filter(isLab).forEach(s => { labStops[s.id] = s.name; }); } catch (e) {}
    });
  }
  // 2) 시험소 정류장을 지나는 버스를 전부 찾음
  //    정류소 경유노선 API(경기도_정류소 조회)가 있으면 그걸 쓰고, 없으면 지금 오는 버스 목록으로 대신 찾음
  let how = '정류소 경유노선 목록';
  Object.keys(labStops).forEach(id => {
    let rows = [];
    try { rows = findList_(gg_('busstationservice/v2/getBusStationViaRouteListv2', 'stationId=' + id), 'busRouteList'); }
    catch (e) { how = '알고 있는 노선만 (정류소 조회 API가 아직 안 됨: ' + String(e.message).slice(0, 60) + ')'; }
    rows.forEach(r => { if (r.routeId) cands[String(r.routeId)] = cands[String(r.routeId)] || { name: String(r.routeName), region: r.regionName || '' }; });
  });
  report.push(rc.dest + ' 정류장 ' + Object.keys(labStops).length + '곳 · 찾은 방법: ' + how + ' · 후보 노선 ' + Object.keys(cands).length + '개');

  // 3) 후보마다 "역 정류장 ↔ 시험소 정류장"을 둘 다 지나는지 확인
  const saved = [];
  Object.keys(cands).slice(0, 30).forEach(routeId => {
    const c = cands[routeId];
    let st = [];
    try { st = stationsOf(routeId); } catch (e) { report.push('✗ ' + c.name + '번: 정류장 목록 조회 실패'); return; }
    const lab = st.filter(isLab);
    for (const g in GROUPS) {
      const grp = GROUPS[g];
      let stn = st.filter(s => grp.stationKw.some(k => s.name.indexOf(k) >= 0));
      if (!stn.length) stn = st.filter(s => grp.stationKwFallback.some(k => s.name.indexOf(k) >= 0));
      const am = bestPair_(stn, lab), pm = bestPair_(lab, stn);
      if (!am && !pm) continue;
      saved.push({ group: g, routeName: c.name, routeId: routeId, region: c.region, am: am, pm: pm });
      report.push('✓ [' + g + '] ' + c.name + '번' +
        '  출근 ' + (am ? am.board.name + '→' + am.alight.name + '(' + (am.alight.seq - am.board.seq) + '정거장)' : '없음') +
        '  퇴근 ' + (pm ? pm.board.name + '→' + pm.alight.name + '(' + (pm.alight.seq - pm.board.seq) + '정거장)' : '없음'));
    }
  });
  if (!saved.length) report.push('✗ 역과 ' + rc.dest + '을(를) 둘 다 지나는 버스를 찾지 못했어요');
  else saveRoutes_(saved, rc);
  PropertiesService.getScriptProperties().setProperty(rkey_(rc, 'AT'), String(Date.now()));
  report.push('저장한 노선 ' + saved.length + '개');
  const text = report.join('\n');
  Logger.log(text);
  return text;
}

// ───────────── 5-1. 가산디지털단지 빠른 환승 칸 (서울교통공사 환승정보, 공공데이터포털) ─────────────
const XFER_NS = '15098252/v1';
function 환승정보찾기() {
  const doc = fetchJson_('https://infuser.odcloud.kr/oas/docs?namespace=' + XFER_NS, 0);
  const paths = Object.keys(doc.paths || {});
  if (!paths.length) throw new Error('환승정보 API 문서를 찾지 못했어요');
  // 여러 버전이 있으면 설명에 적힌 날짜가 가장 최근인 것
  const dateOf = p => { const m = JSON.stringify(doc.paths[p]).match(/20\d{6}/g); return m ? Math.max.apply(null, m.map(Number)) : 0; };
  const path = paths.sort((a, b) => dateOf(a) - dateOf(b))[paths.length - 1];
  const res = fetchJson_('https://api.odcloud.kr/api' + path + '?page=1&perPage=3000&returnType=JSON&serviceKey=' + ggKey_(), 0);
  const pick = (r, test) => { for (const k in r) if (test(k)) return r[k] == null ? '' : String(r[k]).trim(); return ''; };
  const rows = (res.data || []).map(r => ({
    stn: pick(r, k => k.indexOf('환승시작역') === 0 && k.indexOf('코드') < 0),
    line: pick(r, k => k.indexOf('환승시작') === 0 && k.indexOf('호선') >= 0),
    offDir: pick(r, k => k.indexOf('하차') === 0 && k.indexOf('방면') >= 0),
    offCar: pick(r, k => k.indexOf('하차위치') >= 0 && k.indexOf('호차') >= 0),
    offDoor: pick(r, k => k.indexOf('하차위치') >= 0 && k.indexOf('(문') >= 0),
    to: pick(r, k => k.indexOf('환승종료') === 0),
    onDir: pick(r, k => k.indexOf('환승') === 0 && k.indexOf('방면') >= 0),
    onCar: pick(r, k => k.indexOf('승차위치') >= 0 && k.indexOf('호차') >= 0),
    onDoor: pick(r, k => k.indexOf('승차위치') >= 0 && k.indexOf('(문') >= 0),
    time: pick(r, k => k.indexOf('소요시간') >= 0)
  })).filter(r => r.stn.indexOf('가산') >= 0);
  if (!rows.length) throw new Error('환승정보에 가산디지털단지 줄이 없어요');
  const has = (txt, words) => words.some(w => String(txt).indexOf(w) >= 0);
  const SOUTH1 = ['신창', '천안', '서동탄', '병점', '수원', '하행', '독산', '금천구청'];
  const WEST7 = ['석남', '부평구청', '온수', '철산', '하행'];
  const choose = (startLine, dirWords) => {
    const same = rows.filter(r => r.line.indexOf(startLine) >= 0);
    return same.find(r => has(r.onDir, dirWords)) || null;
  };
  const toMin = t => { const m = String(t).match(/(\d+)\s*분/), s = String(t).match(/(\d+)\s*초/);
    if (m || s) return (m ? +m[1] : 0) + (s ? +s[1] / 60 : 0); const n = Number(t); return isNaN(n) ? null : (n > 30 ? n / 60 : n); };
  const shape = r => r && { off: r.offCar && r.offDoor ? r.offCar + '-' + r.offDoor : '', on: r.onCar && r.onDoor ? r.onCar + '-' + r.onDoor : '',
    min: toMin(r.time), offDir: r.offDir, onDir: r.onDir };
  const out = { am: shape(choose('7', SOUTH1)), pm: shape(choose('1', WEST7)), at: Date.now() };
  PropertiesService.getScriptProperties().setProperty('XFER', JSON.stringify(out));
  const line = (k, x) => x ? '✓ ' + k + ': 내릴 칸 ' + (x.off || '?') + ' → 갈아탈 칸 ' + (x.on || '?') + (x.min ? ' · 환승 약 ' + x.min.toFixed(1) + '분' : '') + ' (' + x.offDir + ' → ' + x.onDir + ')'
                                : '✗ ' + k + ': 방향이 맞는 줄을 못 찾았어요';
  const text = '가산디지털단지 빠른 환승\n' + line('출근 7→1호선', out.am) + '\n' + line('퇴근 1→7호선', out.pm) +
    '\n\n가산디지털단지 전체 ' + rows.length + '줄:\n' + rows.map(r => '  ' + r.line + ' ' + r.offDir + ' ' + r.offCar + '-' + r.offDoor + ' → ' + r.to + ' ' + r.onDir + ' ' + r.onCar + '-' + r.onDoor + ' ' + r.time).join('\n');
  Logger.log(text);
  return text;
}
function xfer_() {
  let x = null;
  try { x = JSON.parse(prop_('XFER') || 'null'); } catch (e) {}
  if (!x) {   // 아직 없으면 자동으로 시도 (실패하면 1시간 뒤 다시)
    if (Date.now() - Number(prop_('XFER_TRY_AT') || 0) > 3600000) {
      PropertiesService.getScriptProperties().setProperty('XFER_TRY_AT', String(Date.now()));
      try { 환승정보찾기(); x = JSON.parse(prop_('XFER') || 'null'); } catch (e) {}
    }
  }
  return x;
}

function bestPair_(boards, alights) {
  let best = null;
  for (const b of boards) for (const a of alights) {
    if (a.seq > b.seq && (!best || a.seq - b.seq < best.alight.seq - best.board.seq)) best = { board: b, alight: a };
  }
  return best;
}

// 속성 하나는 최대 9KB라서, 노선이 많으면 여러 칸(ROUTES_0, ROUTES_1 …)에 나눠 저장
function rkey_(rc, k) { return rc && rc.key ? 'RT_' + rc.key + '_' + k : 'ROUTES_' + k; }
function saveRoutes_(list, rc) {
  const r5 = v => Math.round(v * 1e5) / 1e5;
  const stop = s => s && { id: s.id, seq: s.seq, name: s.name, lat: r5(s.lat), lng: r5(s.lng) };
  const pair = p => p && { board: stop(p.board), alight: stop(p.alight) };
  const text = JSON.stringify(list.map(r => ({ group: r.group, routeName: r.routeName, routeId: r.routeId, am: pair(r.am), pm: pair(r.pm) })));
  const props = PropertiesService.getScriptProperties();
  const parts = [];
  for (let i = 0; i < text.length; i += 2500) parts.push(text.slice(i, i + 2500));   // 한글이 3바이트라 2,500글자면 9KB 안쪽
  const old = Number(props.getProperty(rkey_(rc, 'N')) || 0);
  const set = {};
  set[rkey_(rc, 'N')] = String(parts.length);
  parts.forEach((t, i) => { set[rkey_(rc, i)] = t; });
  props.setProperties(set);
  for (let i = parts.length; i < old; i++) props.deleteProperty(rkey_(rc, i));
  if (!rc || !rc.key) props.deleteProperty('ROUTES');
}
function loadRoutes_(rc) {
  const n = Number(prop_(rkey_(rc, 'N')) || 0);
  if (n) { let t = ''; for (let i = 0; i < n; i++) t += prop_(rkey_(rc, i)) || ''; return t; }
  return rc && rc.key ? null : prop_('ROUTES');   // 예전 방식으로 저장된 것
}
function routes_(rc) {
  rc = rc || DEFAULT_RC;
  let r = loadRoutes_(rc);
  const at = Number(prop_(rkey_(rc, 'AT')) || 0);
  // 노선 다시 찾기는 저장된 게 아예 없을 때만 바로 하고, 1주일이 지났으면 하루 한 번만 시도 (실패해도 매번 반복하지 않게)
  const today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd');
  const tryKey = rkey_(rc, 'TRY');
  const hourTry = !r && Date.now() - Number(prop_(rkey_(rc, 'TRY_AT')) || 0) > 3600000;   // 없을 때는 실패해도 1시간 뒤 다시
  if (hourTry || (r && Date.now() - at > 7 * 86400000 && prop_(tryKey) !== today)) {
    PropertiesService.getScriptProperties().setProperty(r ? tryKey : rkey_(rc, 'TRY_AT'), r ? today : String(Date.now()));
    try { 노선찾기(rc); } catch (e) {}
    r = loadRoutes_(rc);
  }
  return JSON.parse(r || '[]');
}

// ───────────── 6. 실시간 → 도착 예상 ─────────────
// 열차 위치(trainSttus: 0 진입, 1 도착, 2 출발, 3 전역출발)를 역 기준 "남은 정거장 수"로 보정
const STTUS_ADJ = { '0': 0.2, '1': 0, '2': -0.4, '3': 0.6 };

function idxOf_(list, name, alias) {
  name = String(name || '').trim();
  if (list.indexOf(name) < 0) name = name.replace(/역$/, '');   // '서울역'은 그대로, '수원역'→'수원'
  if (alias && alias[name]) name = alias[name];
  return list.indexOf(name);
}
function lineOf_(line) {
  return line === '7' ? { list: L7, alias: null, name: '7호선' } : { list: L1, alias: L1_ALIAS, name: '1호선' };
}

/** 목표역(targetIdx)에 오는 열차들의 도착 예상(분) */
function trainsTo_(lineName, list, alias, targetIdx, dir, opt) {
  const down = dir === 'down';
  const out = [];
  for (const t of seoulPos_(lineName)) {
    if (String(t.updnLine) !== (down ? '1' : '0')) continue;
    if (opt.skip && opt.skip[String(t.trainNo)]) continue;
    const idx = idxOf_(list, t.statnNm, alias);
    if (idx < 0) continue;
    const dist = (down ? targetIdx - idx : idx - targetIdx) + (STTUS_ADJ[String(t.trainSttus)] || 0);
    if (dist < -0.05 || dist > CFG.MAX_STOPS_AHEAD) continue;
    const express = t.directAt != null && String(t.directAt) !== '0';
    if (express && opt.noExpress) continue;
    if (!opt.terminalOk(t.statnTnm)) continue;
    const per = (express ? CFG.MIN_PER_STOP.L1_EXP : opt.perStop) * (opt.slow || 1);
    out.push({ eta: Math.max(0, dist) * per, trainNo: String(t.trainNo), terminal: String(t.statnTnm || ''),
      express: express, at: t.statnNm, perStop: per });
  }
  return out.sort((a, b) => a.eta - b.eta);
}

function terminalOk_(list, alias, alightIdx, down, allowUnknown, banned) {
  return function (term) {
    const name = String(term || '').trim();
    if (banned && banned.indexOf(name) >= 0) return false;
    const ti = idxOf_(list, name, alias);
    if (ti < 0) return allowUnknown;
    return down ? ti >= alightIdx : ti <= alightIdx;
  };
}

/** 한 지하철 구간: ready(분) 이후 탈 수 있는 열차 중 목적역에 가장 먼저 도착하는 열차 */
function ride_(ctx, line, from, to, ready) {
  const L = lineOf_(line);
  const fi = idxOf_(L.list, from, L.alias), ti = idxOf_(L.list, to, L.alias);
  if (fi < 0 || ti < 0 || fi === ti) return null;
  const down = ti > fi;
  const expOk = line === '1' && L1_EXPRESS.indexOf(L.list[fi]) >= 0 && L1_EXPRESS.indexOf(L.list[ti]) >= 0;
  const cands = trainsTo_(L.name, L.list, L.alias, fi, down ? 'down' : 'up', {
    perStop: line === '7' ? CFG.MIN_PER_STOP.L7 : CFG.MIN_PER_STOP.L1,
    noExpress: !expOk, skip: ctx.skip, slow: (ctx.slow[line] || {}).factor,
    terminalOk: terminalOk_(L.list, L.alias, ti, down, line === '7' || !down, line === '1' ? ['광명'] : null)
  }).filter(t => t.eta >= ready || (ctx.pin && ctx.pin[t.trainNo]))
    .map(t => Object.assign({}, t, { arrTo: t.eta + Math.abs(ti - fi) * t.perStop }));
  if (!cands.length) return { best: null, from: L.list[fi], to: L.list[ti] };
  const pinned = ctx.pin && cands.find(t => ctx.pin[t.trainNo]);
  const best = pinned || cands.slice().sort((a, b) => a.arrTo - b.arrTo)[0];
  const first = cands[0];
  let tip = null;   // "기다리는 게 더 빨라요"
  if (first !== best && first.arrTo - best.arrTo >= 1) {
    tip = { kind: 'wait', skipDep: first.eta, skipExpress: first.express, gain: first.arrTo - best.arrTo };
  }
  return { best: best, tip: tip, from: L.list[fi], to: L.list[ti] };
}

function subLeg_(line, r, ready, ctx) {
  const b = r.best;
  let fast = null;
  const x = ctx && ctx.xfer && ctx.xfer[ctx.mode];
  if (x) {
    if (r.to === '가산디지털단지' && x.off) fast = '빠른 환승: ' + carText_(x.off) + '에서 내리기';
    if (r.from === '가산디지털단지' && x.on) fast = '빠른 환승: ' + carText_(x.on) + ' 앞에서 타기';
  }
  return leg_('subway', line + '호선 ' + r.from + ' → ' + r.to, b.eta, b.arrTo, b.eta - ready, 'pos',
    { line: line, terminal: b.terminal, express: b.express, at: b.at, trainNo: b.trainNo, from: r.from, to: r.to, tip: r.tip, fast: fast });
}
function carText_(cd) { const p = String(cd).split('-'); return p.length === 2 ? p[0] + '호차 ' + p[1] + '번 문' : cd; }

/** 버스 정류장 도착 예상(분): 도착정보(정확) + 위치정보(정거장 수로 추정), 혼잡도·빈자리 포함 */
function busesTo_(route, leg, skip, ready, locOk) {
  const byVeh = {};
  let arr = [], arrFailed = null;
  try { arr = ggList_('busarrivalservice/v2/getBusArrivalListv2', 'stationId=' + leg.board.id, 'busArrivalList').filter(a => String(a.routeId) === route.routeId); }
  catch (e) { arrFailed = e; }   // 도착정보가 안 되면 위치정보만으로 계산
  const exactRows = arr.filter(a => a.staOrder == null || Number(a.staOrder) === leg.board.seq);
  for (const a of (exactRows.length ? exactRows : arr)) {
    [1, 2].forEach(n => {
      const sec = a['predictTimeSec' + n] != null && a['predictTimeSec' + n] !== '' ? Number(a['predictTimeSec' + n])
        : (a['predictTime' + n] != null && a['predictTime' + n] !== '' ? Number(a['predictTime' + n]) * 60 : NaN);
      const veh = a['vehId' + n];
      if (!isNaN(sec) && veh) byVeh[veh] = { eta: sec / 60, exact: true, crowded: num_(a['crowded' + n]), seats: num_(a['remainSeatCnt' + n]) };
    });
  }
  // 도착정보만으로 탈 버스가 보이면 위치정보는 부르지 않음 (API 하루 한도 아끼기)
  const enough = ready != null && Object.keys(byVeh).some(k => byVeh[k].eta >= ready && !(skip && skip[k]));
  const loc = enough || (!arrFailed && locOk && !locOk[route.routeId]) ? [] : ggList_('buslocationservice/v2/getBusLocationListv2', 'routeId=' + route.routeId, 'busLocationList');
  for (const b of loc) {
    const seen = byVeh[b.vehId];
    if (seen) { if (seen.crowded == null) seen.crowded = num_(b.crowded); if (seen.seats == null) seen.seats = num_(b.remainSeatCnt); continue; }
    const adj = { '1': 0, '2': -0.5, '0': -0.3 }[String(b.stateCd)] || 0;
    const d = leg.board.seq - Number(b.stationSeq) + adj;
    if (d < 0 || d > 60) continue;
    byVeh[b.vehId] = { eta: d * CFG.MIN_PER_STOP.BUS, exact: false, crowded: num_(b.crowded), seats: num_(b.remainSeatCnt) };
  }
  if (arrFailed && !Object.keys(byVeh).length && !loc.length) throw arrFailed;
  const ride = (leg.alight.seq - leg.board.seq) * CFG.MIN_PER_STOP.BUS;
  return Object.keys(byVeh).filter(k => !(skip && skip[String(k)]))
    .map(k => Object.assign({ vehId: String(k), ride: ride, route: route.routeName }, byVeh[k]))
    .sort((a, b) => a.eta - b.eta);
}
function num_(v) { return v == null || v === '' || Number(v) < 0 ? null : Number(v); }

/** 역 그룹(성균관대/화서)의 버스들 중 가장 빨리 도착하는 버스 + 노선별 비교 */
function busLeg_(ctx, group, dir, readyFor) {
  const alts = [], warn = [];
  ctx.routes.filter(r => r.group === group && r[dir]).forEach(r => {
    const ready = readyFor(r);
    let list = [];
    try { list = busesTo_(r, r[dir], ctx.skip, ready, ctx.locOk); } catch (e) { warn.push(r.routeName + '번 조회 실패: ' + e.message); return; }
    const bus = (ctx.pin && list.find(x => ctx.pin[x.vehId])) || list.find(x => x.eta >= ready);
    if (bus) alts.push(Object.assign({ r: r, ready: ready, arr: bus.eta + bus.ride }, bus));
  });
  if (!alts.length) return { best: null, warn: warn };
  const byArr = alts.slice().sort((a, b) => a.arr - b.arr);
  const best = (ctx.pin && alts.find(a => ctx.pin[a.vehId])) || byArr[0];
  const firstCome = alts.slice().sort((a, b) => a.eta - b.eta)[0];
  let tip = null;
  if (firstCome !== best && firstCome.arr - best.arr >= 1) {
    tip = { kind: 'wait', skipDep: firstCome.eta, skipName: firstCome.route + '번', gain: firstCome.arr - best.arr };
  }
  return { best: best, tip: tip, warn: warn, alts: byArr.slice(0, 5).map(a => ({ route: a.route, eta: a.eta, arr: a.arr, exact: a.exact,
    crowded: a.crowded, seats: a.seats, vehId: a.vehId, best: a === best })) };
}

// ───────────── 7. 지연 감지 (열차가 평소보다 느리게 움직이는지) ─────────────
function detectSlow_() {
  const out = {};
  /** @type {Array<[string, string[], any, number]>} */ ([['1', L1, L1_ALIAS, CFG.MIN_PER_STOP.L1], ['7', L7, null, CFG.MIN_PER_STOP.L7]]).forEach(([line, list, alias, per]) => {
    const cache = CacheService.getScriptCache(), key = 'snap' + line, now = Date.now();
    const snap = {};
    for (const t of seoulPos_(line + '호선')) {
      const idx = idxOf_(list, t.statnNm, alias);
      if (idx < 0 || String(t.statnNm) === String(t.statnTnm)) continue;   // 종착역에서 쉬는 열차는 빼고
      const down = String(t.updnLine) === '1', adj = STTUS_ADJ[String(t.trainSttus)] || 0;
      snap[String(t.trainNo)] = down ? idx - adj : idx + adj;
    }
    /** @type {any} */ let prev = null;
    try { prev = JSON.parse(cache.get(key) || 'null'); } catch (e) { prev = null; }
    const age = prev ? (now - prev.t) / 60000 : 0;
    if (prev && age >= 1.5 && age <= 10) {
      const ratios = [];
      for (const no in snap) {
        if (prev.s[no] == null) continue;
        const moved = Math.abs(snap[no] - prev.s[no]), expect = age / per;
        if (expect >= 0.8 && moved <= expect * 1.5) ratios.push(expect / Math.max(moved, 0.15));
      }
      ratios.sort((a, b) => a - b);
      if (ratios.length >= 4) {
        const med = ratios[Math.floor(ratios.length / 2)];
        if (med >= 1.4) out[line] = { factor: Math.min(2, med), note: line + '호선이 평소보다 느려요 · 구간마다 약 ' + Math.min(med, 3).toFixed(1) + '배 걸리는 중' };
      }
    }
    if (!prev || age > 3) { try { cache.put(key, JSON.stringify({ t: now, s: snap }), 900); } catch (e) {} }
  });
  return out;
}

/** 운행 이상 의심: 내 구간(lo~hi 역)에서 여러 열차가 한참 같은 자리에 있음.
 *  열차마다 '이 자리에 처음 보인 시각'을 기억해 두고 비교 (API 추가 호출 없음) */
function detectStall_(line, list, alias, lo, hi) {
  const cache = CacheService.getScriptCache(), key = 'stall' + line, now = Date.now();
  /** @type {any} */ let prev = null;
  try { prev = JSON.parse(cache.get(key) || 'null'); } catch (e) {}
  const was = (prev && prev.tr) || {}, tr = {}, stuck = [];
  for (const t of seoulPos_(line + '호선')) {
    const idx = idxOf_(list, t.statnNm, alias);
    if (idx < 0 || String(t.statnNm) === String(t.statnTnm)) continue;     // 종착역에서 쉬는 열차는 빼고
    const at = idx + ':' + t.trainSttus, no = String(t.trainNo);
    const since = was[no] && was[no].at === at ? was[no].since : now;
    tr[no] = { at: at, since: since };
    const min = (now - since) / 60000;
    if (idx >= lo && idx <= hi && min >= CFG.STALL_MIN) stuck.push({ idx: idx, min: min });
  }
  try { cache.put(key, JSON.stringify({ t: now, tr: tr }), 1800); } catch (e) {}
  if (stuck.length < CFG.STALL_TRAINS) return null;
  const a = Math.min.apply(null, stuck.map(x => x.idx)), b = Math.max.apply(null, stuck.map(x => x.idx));
  const min = Math.round(Math.max.apply(null, stuck.map(x => x.min)));
  return { line: line, min: min, from: list[a], to: list[b], trains: stuck.length,
    note: line + '호선 ' + list[a] + (a !== b ? '~' + list[b] : '') + ' 열차 ' + stuck.length + '대가 ' + min + '분째 멈춰 있어요. 운행 이상일 수 있어요' };
}

// ───────────── 8. 경로 계산 ─────────────
function leg_(kind, title, depMin, arrMin, slack, source, extra) {
  return Object.assign({ kind: kind, title: title, dep: depMin, arr: arrMin, slack: slack, source: source }, extra || {});
}
function transferMin_(ctx, opt) {
  const x = ctx.xfer && ctx.xfer[ctx.mode];
  const walk = x && x.min && x.min > 1 && x.min < 15 ? x.min + 1.5 : CFG.GASAN_TRANSFER_MIN;   // 공식 시간 + 승강장 대기 여유
  return opt.run ? Math.max(2, walk * 0.65) : walk;
}
function resolveOrigin_(from, xy) {
  const at = o => {
    const p = xy && Number(xy.lat) && Number(xy.lng) ? { lat: Number(xy.lat), lng: Number(xy.lng) } : (o.lat ? null : xy_(o.name));
    return p ? Object.assign({}, o, p) : o;
  };
  if (!from) return at(CFG.ORIGIN);
  const raw = String(from).trim();
  const i7 = idxOf_(L7, raw);
  if (i7 >= 0) return at(L7[i7] === CFG.ORIGIN.name ? CFG.ORIGIN : { name: L7[i7], line: '7' });
  const i1 = idxOf_(L1, raw, L1_ALIAS);
  if (i1 >= 0) return at({ name: L1[i1], line: '1' });
  throw new Error("'" + raw + "'역은 아직 지원하지 않아요. 7호선이나 1호선 역 이름을 넣어 주세요.");
}

/** opt: { delay: 몇 분 늦게 출발, run: 뛰고 서두르는 경우 } */
// ───────────── 8-1. 지금 내가 출퇴근 길의 어디쯤인지 ─────────────
// 역 좌표(대략값 — 판단용이라 100~200m 오차는 괜찮아요. 틀리면 여기만 고치면 돼요)
const STATION_XY = {
  '철산': [37.4761, 126.8680], '광명사거리': [37.4792, 126.8549], '가산디지털단지': [37.4815, 126.8826],
  '남구로': [37.4861, 126.8873], '구로': [37.5030, 126.8819], '독산': [37.4663, 126.8893], '금천구청': [37.4559, 126.8943],
  '석수': [37.4349, 126.9022], '관악': [37.4189, 126.9086], '안양': [37.4017, 126.9227], '명학': [37.3846, 126.9353],
  '금정': [37.3722, 126.9433], '군포': [37.3535, 126.9485], '당정': [37.3438, 126.9484], '의왕': [37.3208, 126.9482],
  '성균관대': [37.3004, 126.9707], '화서': [37.2842, 126.9897], '수원': [37.2659, 127.0001]
};
function xy_(name) { const v = STATION_XY[name]; return v && { lat: v[0], lng: v[1] }; }
function nearestStation_(list, lo, hi, here) {
  let best = -1, bd = 1e9;
  for (let i = lo; i <= hi; i++) { const p = xy_(list[i]); if (!p) continue; const d = distM_(here, p); if (d < bd) { bd = d; best = i; } }
  return { idx: best, d: bd };
}
/** here: 현재 위치, moving: GPS 속도로 본 "차를 타고 움직이는 중" 여부 */
function stage_(here, moving, mode, origin, routes, rc) {
  rc = rc || DEFAULT_RC;
  const GROUPS = rc.groups, destNear = rc.dest + ' 근처';
  if (!here) return { kind: 'start', label: '' };
  const d = p => p ? distM_(here, p) : 1e9;
  const stops = routes.reduce((a, r) => a.concat([r.am && r.am.alight, r.pm && r.pm.board].filter(Boolean)), []);
  const nearLab = stops.some(s => d(s) < 250);
  const groupNear = g => d(xy_(g)) < 350 || routes.some(r => r.group === g && [r.am && r.am.board, r.pm && r.pm.alight].some(s => s && d(s) < 200));
  const nearOrigin = origin.lat && d(origin) < 300;
  const gi = origin.line === '1' ? Math.min(L1.indexOf('가산디지털단지'), L1.indexOf(origin.name)) : L1.indexOf('가산디지털단지');
  const hi = Math.max.apply(null, Object.keys(GROUPS).map(g => L1.indexOf(g)));
  const on1 = () => { const n = nearestStation_(L1, gi + 1, hi, here); return n.idx >= 0 && (n.d < 400 || (moving && n.d < 1500)) ? n.idx : -1; };
  const on7 = () => {
    if (origin.line !== '7' || !origin.lat || !moving) return -1;
    const g7 = L7.indexOf('가산디지털단지'), o7 = L7.indexOf(origin.name);
    const n = nearestStation_(L7, Math.min(g7, o7), Math.max(g7, o7), here);
    return n.d < 1200 ? n.idx : -1;
  };
  if (mode === 'am') {
    if (nearLab) return { kind: 'arrived', label: destNear };
    for (const g of Object.keys(GROUPS)) if (groupNear(g)) return { kind: 'station', group: g, label: g + '역 근처' };
    if (nearOrigin && !moving) return { kind: 'start', label: origin.name + '역 근처' };
    if (d(xy_('가산디지털단지')) < 300) return { kind: 'gasan', label: '가산디지털단지역' };
    const k = on1(); if (k >= 0) return { kind: 'on1', idx: k, label: '1호선 ' + L1[k] + ' 부근' };
    const k7 = on7(); if (k7 >= 0) return { kind: 'on7', idx: k7, label: '7호선 ' + L7[k7] + ' 부근' };
    return { kind: 'start', label: '' };
  }
  if (nearOrigin && !moving) return { kind: 'arrived', label: origin.name + '역 근처' };
  if (nearLab) return { kind: 'start', label: destNear };
  for (const g of Object.keys(GROUPS)) if (groupNear(g)) return { kind: 'station', group: g, label: g + '역 근처' };
  if (d(xy_('가산디지털단지')) < 300) return { kind: 'gasan', label: '가산디지털단지역' };
  const k = on1(); if (k >= 0) return { kind: 'on1', idx: k, label: '1호선 ' + L1[k] + ' 부근' };
  const k7 = on7(); if (k7 >= 0) return { kind: 'on7', idx: k7, label: '7호선 ' + L7[k7] + ' 부근' };
  return { kind: 'start', label: '' };
}
/** 지하에서 GPS가 안 될 때: 화면에서 고른 위치. 잘못된 값이면 null(=GPS로 판단) */
function manualStage_(m, mode, origin, rc) {
  if (!m || !m.kind) return null;
  if (m.from && (m.kind === 'on1' || m.kind === 'on7')) m = Object.assign({}, m, { idx: (m.kind === 'on1' ? L1 : L7).indexOf(String(m.from)) });   // 탔어요: 탄 역 이름으로
  const tag = s => Object.assign(s, { manual: true, label: s.label + ' (직접 지정)' });
  // 탔어요: 어떤 열차(번호)를 탔는지, 예상 도착 시각(ms) — 열차가 위치 목록에서 잠깐 빠져도 예상대로 계속
  const board = s => {
    if (m.trainNo) s.trainNo = String(m.trainNo);
    if (m.arrAt) s.arrAt = Number(m.arrAt);
    if (m.trainNo) s.label = s.label.replace(' 부근 (직접 지정)', '') + '에서 탄 열차 (탔어요)';
    return s;
  };
  const endName = mode === 'am' ? rc.dest : origin.name + '역';
  switch (m.kind) {
    case 'start': return tag({ kind: 'start', label: mode === 'am' ? origin.name + '역 근처' : rc.dest + ' 근처' });
    case 'arrived': return tag({ kind: 'arrived', label: endName + ' 근처' });
    case 'gasan': return origin.line === '7' ? tag({ kind: 'gasan', label: '가산디지털단지역' }) : null;
    case 'station': return rc.groups[m.group] ? tag({ kind: 'station', group: m.group, label: m.group + '역 근처' }) : null;
    case 'on1': return L1[m.idx] ? board(tag({ kind: 'on1', idx: Number(m.idx), label: '1호선 ' + L1[m.idx] + ' 부근' })) : null;
    case 'on7': return origin.line === '7' && L7[m.idx] ? board(tag({ kind: 'on7', idx: Number(m.idx), label: '7호선 ' + L7[m.idx] + ' 부근' })) : null;
    case 'onbus': return rc.groups[m.group] && m.arrAt ? board({ kind: 'onbus', group: m.group, to: String(m.to || m.group), manual: true, label: String(m.bus || '버스') + ' 타고 가는 중 (탔어요)' }) : null;
  }
  return null;
}
/** 지금 타고 있는 열차 찾기: 내 위치(역 k) 근처에서 같은 방향으로 가는 열차 */
function myTrain_(ctx, line, k, ti) {
  const L = lineOf_(line), down = ti > k;
  const per = (line === '7' ? CFG.MIN_PER_STOP.L7 : CFG.MIN_PER_STOP.L1) * ((ctx.slow[line] || {}).factor || 1);
  let best = null;
  const st = ctx.stage || {}, mine = st.trainNo;
  for (const t of seoulPos_(L.name)) {
    if (String(t.updnLine) !== (down ? '1' : '0')) continue;
    const idx = idxOf_(L.list, t.statnNm, L.alias);
    if (mine) { if (String(t.trainNo) === mine && idx >= 0) best = { t: t, idx: idx }; continue; }   // 탔어요: 그 열차만
    if (idx < 0 || Math.abs(idx - k) > 1.5) continue;
    if (!best || Math.abs(idx - k) < Math.abs(best.idx - k)) best = { t: t, idx: idx };
  }
  if (best) {
    const t = best.t, express = t.directAt != null && String(t.directAt) !== '0';
    const p = express ? CFG.MIN_PER_STOP.L1_EXP : per;
    const dist = (down ? ti - best.idx : best.idx - ti) + (STTUS_ADJ[String(t.trainSttus)] || 0);
    return { arr: Math.max(0.5, dist * p), trainNo: String(t.trainNo), terminal: String(t.statnTnm || ''), express: express, at: t.statnNm, found: true };
  }
  if (st.arrAt) return { arr: Math.max(0.5, (st.arrAt - Date.now()) / 60000), found: false, expected: true };
  return { arr: Math.max(0.5, Math.abs(ti - k) * per), found: false };
}
function onboardLeg_(line, fromLabel, to, t) {
  return leg_('subway', line + '호선 ' + fromLabel + ' → ' + to, 0, t.arr, null, 'pos',
    { line: line, onboard: true, terminal: t.terminal, express: t.express, at: t.at, trainNo: t.trainNo, from: t.found && t.at ? t.at + ' 부근' : fromLabel, to: to,
      note: t.found ? '타고 있는 열차로 계산' : t.expected ? '열차 위치가 안 보여 탈 때 예상 시각대로 계산' : '열차를 특정하지 못해 정거장 수로 계산' });
}
/** 막차: 기점 막차 시각 + (탈 정류장 순번 × 정거장당 시간). 1시간 안쪽일 때만 { at:'HH:MM', inMin } */
/** 탔어요(버스): 탈 때 본 예상 도착 시각대로 */
function onBus_(st) {
  const arr = Math.max(0.5, (st.arrAt - Date.now()) / 60000);
  return { arr: arr, leg: leg_('bus', st.label.replace(' 타고 가는 중 (탔어요)', '') + ' → ' + st.to, 0, arr, null, 'fixed', { onboard: true, from: '버스 안', to: st.to, note: '탈 때 예상 시각대로 계산' }) };
}
function lastBus_(routeId, seq) {
  let it = null;
  try { it = findList_(fetchJson_(ggUrl_('busrouteservice/v2/getBusRouteInfoItemv2', 'routeId=' + routeId), 21600), 'busRouteInfoItem')[0]; } catch (e) { return null; }
  // 방향: 회차 정류장(turnYn=Y)보다 뒤에서 타면 하행 막차, 아니면 상행 막차 (정류장 목록은 띠 그리기와 같은 캐시라 호출이 늘지 않음)
  let down = false;
  try {
    const list = findList_(fetchJson_(ggUrl_('busrouteservice/v2/getBusRouteStationListv2', 'routeId=' + routeId), APPROACH.ROUTE_LIST_CACHE_SEC), 'busRouteStationList');
    const turn = list.find(x => String(x.turnYn) === 'Y');
    if (turn && Number(seq) > Number(turn.stationSeq)) down = true;
  } catch (e) {}
  const raw = it && ((down && it.downLastTime) || it.upLastTime);
  const t = raw && String(raw).match(/^(\d{1,2}):(\d{2})/);
  if (!t) return null;
  let last = Number(t[1]) * 60 + Number(t[2]) + Math.max(0, (Number(seq) || 1) - 1) * CFG.MIN_PER_STOP.BUS;
  const now = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H')) * 60 + Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'm'));
  if (last < 4 * 60 && now > 12 * 60) last += 24 * 60;   // 자정 넘어 막차
  const inMin = last - now;
  if (inMin < 0 || inMin > 60) return null;
  const hh = Math.floor(last / 60) % 24, mm = Math.round(last % 60);
  return { at: String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'), inMin: Math.round(inMin) };
}
function busLegOut_(b, dir, ready) {
  const s = b.best.r[dir];
  return leg_('bus', b.best.route + '번 ' + s.board.name + ' → ' + s.alight.name, b.best.eta, b.best.arr, b.best.eta - ready,
    b.best.exact ? 'live' : 'pos',
    { vehId: b.best.vehId, crowded: b.best.crowded, seats: b.best.seats, alts: b.alts, tip: b.tip, routeId: b.best.r.routeId, boardSeq: s.board.seq,
      from: s.board.name, to: s.alight.name, stop: { lat: s.board.lat, lng: s.board.lng }, last: lastBus_(b.best.r.routeId, s.board.seq) || undefined });
}

/** 출근: 지금 단계(ctx.stage)부터 계산. opt: { delay: 몇 분 늦게 출발, run: 뛰고 서두르는 경우 } */
function planAm_(ctx, group, opt) {
  const legs = [], warn = [], st = ctx.stage || { kind: 'start' };
  const fast = opt.run ? 1 / CFG.RUN_FACTOR : 1;
  const t0 = opt.delay || 0;
  const done = (arrive, leave, extra) => Object.assign({ legs: legs, arrive: arrive, leaveIn: leave, warn: warn }, extra || {});
  const gi1 = L1.indexOf(group);
  let leaveIn = null, onboard = null, ready = t0, from1 = null;

  if (st.kind === 'station' && st.group !== group) return done(null, null, { skip: true });
  if (st.kind === 'on1' && st.idx >= gi1) return done(null, null, { skip: true });
  if (st.kind === 'onbus') {
    if (st.group !== group) return done(null, null, { skip: true });
    const b = onBus_(st);
    legs.push(b.leg);
    const arrive = b.arr + ctx.rc.destWalk;
    legs.push(leg_('walk', ctx.rc.dest + '까지 도보', b.arr, arrive, null, 'fixed'));
    return done(arrive, null, { onboard: { to: st.to, min: b.arr } });
  }

  if (st.kind === 'start') {
    const walk = walkMin_(ctx.here, ctx.origin, ctx.speed) * fast;
    ready = t0 + walk + CFG.GATE_MIN * fast;
    legs.push(leg_('walk', ctx.origin.name + '역까지 도보', t0, ready, null, ctx.here && ctx.origin.lat ? 'gps' : 'none'));
    from1 = ctx.origin.name;
    if (ctx.origin.line === '7') {
      const r = ride_(ctx, '7', ctx.origin.name, '가산디지털단지', ready);
      if (!r || !r.best) { warn.push('7호선에 탈 열차가 아직 위치에 안 보여요'); return done(null, null); }
      legs.push(subLeg_('7', r, ready, ctx));
      leaveIn = r.best.eta - ready;
      ready = r.best.arrTo + transferMin_(ctx, opt);
      from1 = '가산디지털단지';
    }
  } else if (st.kind === 'on7') {
    const t = myTrain_(ctx, '7', st.idx, L7.indexOf('가산디지털단지'));
    legs.push(onboardLeg_('7', L7[st.idx] + ' 부근', '가산디지털단지', t));
    onboard = { to: '가산디지털단지', min: t.arr };
    ready = t.arr + transferMin_(ctx, opt);
    from1 = '가산디지털단지';
  } else if (st.kind === 'gasan') {
    ready = t0 + 2 * fast;
    legs.push(leg_('walk', '가산디지털단지 1호선 승강장까지 도보', t0, ready, null, 'gps'));
    from1 = '가산디지털단지';
  } else if (st.kind === 'on1') {
    const t = myTrain_(ctx, '1', st.idx, gi1);
    legs.push(onboardLeg_('1', L1[st.idx] + ' 부근', group, t));
    onboard = { to: group, min: t.arr };
    ready = t.arr;
  }

  if (from1 && from1 !== group) {
    const r1 = ride_(ctx, '1', from1, group, ready);
    if (!r1 || !r1.best) { warn.push('1호선에 탈 열차가 아직 위치에 안 보여요 · 가까워지면 표시'); return done(null, leaveIn, { onboard: onboard }); }
    const prev = legs[legs.length - 1];
    if (prev && prev.kind === 'subway') prev.conn = { at: from1, slack: Math.round((r1.best.eta - ready) * 10) / 10 };
    legs.push(subLeg_('1', r1, ready, ctx));
    if (leaveIn == null && !onboard) leaveIn = r1.best.eta - ready;
    ready = r1.best.arrTo;
  }

  let readyFor;
  if (st.kind === 'station') {   // 역 근처: 정류장까지 걸어가는 시간만
    readyFor = r => t0 + walkMin_(ctx.here, { lat: r.am.board.lat, lng: r.am.board.lng }, ctx.speed) * fast + 0.5;
  } else {
    ready += exitMin_(ctx.rc, group) * fast;
    readyFor = () => ready;
  }
  const b = busLeg_(ctx, group, 'am', readyFor);
  warn.push.apply(warn, b.warn);
  if (!b.best) { warn.push('버스가 아직 차고지에 있거나 위치에 안 보여요 · 가까워지면 표시'); return done(null, leaveIn, { onboard: onboard }); }
  if (st.kind === 'station') {
    legs.push(leg_('walk', b.best.r.am.board.name + ' 정류장까지 도보', t0, b.best.ready, null, 'gps'));
    leaveIn = b.best.eta - b.best.ready;
  }
  legs.push(busLegOut_(b, 'am', b.best.ready));
  const arrive = b.best.arr + ctx.rc.destWalk;
  legs.push(leg_('walk', ctx.rc.dest + '까지 도보', b.best.arr, arrive, null, 'fixed'));
  return done(arrive, leaveIn, { onboard: onboard });
}

/** 퇴근: 지금 단계부터 계산 */
function planPm_(ctx, group, opt) {
  const legs = [], warn = [], st = ctx.stage || { kind: 'start' };
  const fast = opt.run ? 1 / CFG.RUN_FACTOR : 1;
  const t0 = opt.delay || 0;
  const done = (arrive, leave, extra) => Object.assign({ legs: legs, arrive: arrive, leaveIn: leave, warn: warn }, extra || {});
  const to1 = ctx.origin.line === '7' ? '가산디지털단지' : ctx.origin.name;
  const gi1 = L1.indexOf(group), ti1 = L1.indexOf(to1);
  let leaveIn = null, onboard = null, ready = t0, arrive = null, from1 = null;

  if (st.kind === 'station' && st.group !== group) return done(null, null, { skip: true });
  if (st.kind === 'on1' && st.idx > gi1) return done(null, null, { skip: true });   // 다른 역 쪽 열차
  if (st.kind === 'onbus' && st.group !== group) return done(null, null, { skip: true });

  if (st.kind === 'start') {
    const walkTo = r => t0 + (ctx.here ? walkMin_(ctx.here, { lat: r.pm.board.lat, lng: r.pm.board.lng }, ctx.speed) : ctx.rc.destWalk) * fast + 0.5;
    const b = busLeg_(ctx, group, 'pm', walkTo);
    warn.push.apply(warn, b.warn);
    if (!b.best) { warn.push('버스가 아직 위치에 안 보여요 · 가까워지면 표시'); return done(null, null); }
    legs.push(leg_('walk', b.best.r.pm.board.name + ' 정류장까지 도보', t0, b.best.ready, null, ctx.here ? 'gps' : 'fixed'));
    legs.push(busLegOut_(b, 'pm', b.best.ready));
    leaveIn = b.best.eta - b.best.ready;
    ready = b.best.arr + exitMin_(ctx.rc, group) * fast;
    from1 = group;
  } else if (st.kind === 'onbus') {
    const b = onBus_(st);
    legs.push(b.leg);
    onboard = { to: st.to, min: b.arr };
    ready = b.arr + exitMin_(ctx.rc, group) * fast;
    from1 = group;
  } else if (st.kind === 'station') {
    ready = t0 + exitMin_(ctx.rc, group) * fast;
    legs.push(leg_('walk', group + '역 승강장까지 도보', t0, ready, null, 'gps'));
    from1 = group;
  } else if (st.kind === 'on1') {
    const t = myTrain_(ctx, '1', st.idx, ti1);
    legs.push(onboardLeg_('1', L1[st.idx] + ' 부근', to1, t));
    onboard = { to: to1, min: t.arr };
    arrive = t.arr;
  } else if (st.kind === 'gasan') {
    arrive = t0;
  } else if (st.kind === 'on7') {
    const t = myTrain_(ctx, '7', st.idx, L7.indexOf(ctx.origin.name));
    legs.push(onboardLeg_('7', L7[st.idx] + ' 부근', ctx.origin.name, t));
    return done(t.arr, null, { onboard: { to: ctx.origin.name, min: t.arr } });
  }

  if (from1) {
    arrive = ready;
    if (from1 !== to1) {
      const r1 = ride_(ctx, '1', from1, to1, ready);
      if (!r1 || !r1.best) { warn.push('1호선에 탈 열차가 아직 위치에 안 보여요 · 가까워지면 표시'); return done(null, leaveIn, { onboard: onboard }); }
      legs.push(subLeg_('1', r1, ready, ctx));
      if (leaveIn == null && !onboard) leaveIn = r1.best.eta - ready;
      arrive = r1.best.arrTo;
    }
  }
  if (ctx.origin.line === '7') {
    ready = arrive + (st.kind === 'gasan' ? 2 * fast : transferMin_(ctx, opt));
    if (st.kind === 'gasan') legs.push(leg_('walk', '가산디지털단지 7호선 승강장까지 도보', t0, ready, null, 'gps'));
    const r7 = ride_(ctx, '7', '가산디지털단지', ctx.origin.name, ready);
    if (!r7 || !r7.best) { warn.push('7호선에 탈 열차가 아직 위치에 안 보여요 · 가까워지면 표시'); return done(null, leaveIn, { onboard: onboard }); }
    const prev = legs[legs.length - 1];
    if (prev && prev.kind === 'subway') prev.conn = { at: '가산디지털단지', slack: Math.round((r7.best.eta - ready) * 10) / 10 };
    legs.push(subLeg_('7', r7, ready, ctx));
    if (leaveIn == null && !onboard) leaveIn = r7.best.eta - ready;
    arrive = r7.best.arrTo;
  }
  return done(arrive, leaveIn, { onboard: onboard });
}

/** 노선 미니맵: 내가 타는 구간 주변 역과 그 위를 달리는 열차들 */
/* ───────── 다가오는 중 띠: 지금 탈(또는 타고 있는) 차가 내 역·정류장까지 얼마나 왔는지 ─────────
   API를 새로 부르지 않음(지하철 위치는 이미 받아 둔 것). 버스는 그 버스를 탈 차례일 때만 위치를 받음 */
const APPROACH = { MIN: 7, MAX: 11, ITEMS: 6, ROUTE_LIST_CACHE_SEC: 21600 };
function approach_(ctx, o) {
  const l = o.legs.find(x => x.onboard) || o.legs.find(x => x.kind !== 'walk');
  if (!l) return null;
  if (l.kind === 'subway') return l.onboard ? subRide_(ctx, l) : subWait_(ctx, l);
  if (l.kind === 'bus' && l.routeId) return busWait_(l);
  return null;
}
function perStop_(ctx, line, express) {
  return (express ? CFG.MIN_PER_STOP.L1_EXP : line === '7' ? CFG.MIN_PER_STOP.L7 : CFG.MIN_PER_STOP.L1) * ((ctx.slow[line] || {}).factor || 1);
}
function isExpress_(t) { return t.directAt != null && String(t.directAt) !== '0'; }
/** 창(window) 만들기: 끝에서 n개 역. 노선 끝을 넘는 빈칸은 잘라 내고 위치를 맞춤 */
function windowOf_(names, items) {
  let cut = 0;
  while (cut < names.length - 1 && !names[cut]) cut++;
  return { stations: names.slice(cut), items: items.map(it => Object.assign({}, it, { pos: Math.max(0, it.pos - cut) })) };
}
/** 탑승 전 지하철: 내 역을 오른쪽 끝에 두고, 같은 방향으로 오는 열차들 */
function subWait_(ctx, l) {
  const L = lineOf_(l.line);
  const fi = idxOf_(L.list, l.from, L.alias), ti = idxOf_(L.list, l.to, L.alias);
  if (fi < 0 || ti < 0 || fi === ti) return null;
  const down = ti > fi;
  const okTerm = terminalOk_(L.list, L.alias, ti, down, l.line === '7' || !down, l.line === '1' ? ['광명'] : null);
  const expOk = l.line === '1' && L1_EXPRESS.indexOf(L.list[fi]) >= 0 && L1_EXPRESS.indexOf(L.list[ti]) >= 0;
  const trains = [];
  for (const t of seoulPos_(L.name)) {
    if (String(t.updnLine) !== (down ? '1' : '0')) continue;
    const idx = idxOf_(L.list, t.statnNm, L.alias);
    if (idx < 0) continue;
    const dist = (down ? fi - idx : idx - fi) + (STTUS_ADJ[String(t.trainSttus)] || 0);
    if (dist < -0.05 || dist > CFG.MAX_STOPS_AHEAD) continue;
    const no = String(t.trainNo), express = isExpress_(t), mine = no === String(l.trainNo || '');
    if (!mine && (!okTerm(t.statnTnm) || (express && !expOk))) continue;   // 내 목적지로 안 가는 열차는 빼기
    trains.push({ no: no, dist: Math.max(0, dist), express: express, terminal: String(t.statnTnm || ''), mine: mine,
      gone: !!ctx.skip[no], per: perStop_(ctx, l.line, express) });
  }
  trains.sort((a, b) => a.dist - b.dist);
  const mi = trains.findIndex(t => t.mine);
  if (mi >= 0 && trains[mi + 1]) trains[mi + 1].next = true;
  const n = Math.min(APPROACH.MAX, Math.max(APPROACH.MIN, Math.ceil(mi >= 0 ? trains[mi].dist : 0) + 2));
  const names = [];
  for (let k = n - 1; k >= 0; k--) { const i = down ? fi - k : fi + k; names.push(i >= 0 && i < L.list.length ? L.list[i] : ''); }
  const shown = trains.filter(t => t.mine || t.next || t.dist <= n - 1).slice(0, APPROACH.ITEMS);
  if (mi >= 0 && shown.indexOf(trains[mi]) < 0) shown.push(trains[mi]);
  const w = windowOf_(names, shown.map(t => ({ pos: (n - 1) - Math.min(t.dist, n - 1), stops: Math.round(t.dist * 10) / 10,
    eta: t.mine ? l.dep : t.dist * t.per, per: t.per, mine: t.mine, next: !!t.next, gone: t.gone, express: t.express,
    terminal: t.terminal, no: t.no, beyond: t.dist > n - 1 })));
  return { kind: 'subway', mode: 'wait', line: l.line, label: L.name, toward: l.to, target: w.stations[w.stations.length - 1],
    stations: w.stations, items: w.items };
}
/** 타고 가는 중 지하철: 내 열차 → 내릴 역 */
function subRide_(ctx, l) {
  const L = lineOf_(l.line), ti = idxOf_(L.list, l.to, L.alias);
  const st = ctx.stage || {};
  if (ti < 0 || st.idx == null) return null;
  const down = ti > st.idx;
  let t = null;
  for (const x of seoulPos_(L.name)) {
    if (String(x.updnLine) !== (down ? '1' : '0')) continue;
    if (l.trainNo && String(x.trainNo) === String(l.trainNo)) { t = x; break; }
  }
  let idx = t ? idxOf_(L.list, t.statnNm, L.alias) : st.idx;
  if (!t && st.arrAt) {   // 탔어요 했는데 열차가 목록에 안 보이면: 남은 시간으로 지금 어디쯤인지 짐작
    const left = Math.round(Math.max(0, l.arr) / perStop_(ctx, l.line, !!l.express));
    idx = down ? Math.max(st.idx, ti - left) : Math.min(st.idx, ti + left);
  }
  const start = idx >= 0 ? idx : st.idx;
  const names = [];
  for (let i = start; down ? i <= ti : i >= ti; i += down ? 1 : -1) names.push(L.list[i]);
  const adj = t ? (STTUS_ADJ[String(t.trainSttus)] || 0) : 0;
  const stops = Math.max(0, names.length - 1 + adj);
  return { kind: 'subway', mode: 'ride', line: l.line, label: L.name, toward: l.to, target: l.to, stations: names,
    items: [{ pos: Math.max(0, -adj), stops: Math.round(stops * 10) / 10, eta: l.arr, per: perStop_(ctx, l.line, !!l.express),
      mine: true, express: !!l.express, terminal: l.terminal || '', no: l.trainNo || '' }] };
}
/** 탑승 전 버스: 내 정류장을 오른쪽 끝에 두고, 그 노선 버스들 */
function busWait_(l) {
  const stops = findList_(fetchJson_(ggUrl_('busrouteservice/v2/getBusRouteStationListv2', 'routeId=' + l.routeId), APPROACH.ROUTE_LIST_CACHE_SEC), 'busRouteStationList');
  const nameAt = {};
  stops.forEach(s => { nameAt[Number(s.stationSeq)] = String(s.stationName || ''); });
  const bs = Number(l.boardSeq);
  const buses = [];
  for (const b of ggList_('buslocationservice/v2/getBusLocationListv2', 'routeId=' + l.routeId, 'busLocationList')) {
    const adj = { '1': 0, '2': -0.5, '0': -0.3 }[String(b.stateCd)] || 0;
    const d = bs - Number(b.stationSeq) + adj;
    if (d < -0.05 || d > 40) continue;
    buses.push({ no: String(b.vehId), dist: Math.max(0, d), mine: String(b.vehId) === String(l.vehId) });
  }
  buses.sort((a, b) => a.dist - b.dist);
  const mi = buses.findIndex(b => b.mine);
  if (mi >= 0 && buses[mi + 1]) buses[mi + 1].next = true;
  const far = mi >= 0 ? buses[mi].dist : (buses[0] ? buses[0].dist : 0);
  const n = Math.min(APPROACH.MAX, Math.max(APPROACH.MIN, Math.ceil(far) + 2));
  const names = [];
  for (let k = n - 1; k >= 0; k--) names.push(nameAt[bs - k] || '');
  const shown = buses.filter(b => b.mine || b.next || b.dist <= n - 1).slice(0, APPROACH.ITEMS);
  const route = String(l.title || '').split('번')[0];
  const w = windowOf_(names, shown.map(b => ({ pos: (n - 1) - Math.min(b.dist, n - 1), stops: Math.round(b.dist * 10) / 10,
    eta: b.mine ? l.dep : b.dist * CFG.MIN_PER_STOP.BUS, per: CFG.MIN_PER_STOP.BUS, mine: b.mine, next: !!b.next,
    no: b.no, beyond: b.dist > n - 1 })));
  return { kind: 'bus', mode: 'wait', line: route, label: route + '번', toward: l.to, target: w.stations[w.stations.length - 1] || l.from,
    stations: w.stations, items: w.items };
}

/** 지금 위치(없으면 출발역)의 날씨. 15분 동안 재사용 */
function weather_(p) {
  if (!p || !p.lat) return '';
  try {
    const lat = Math.round(p.lat * 50) / 50, lng = Math.round(p.lng * 50) / 50;   // 약 2km 단위로 묶어 재사용
    const c = (fetchJson_('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lng + '&current=weather_code,precipitation,rain,snowfall&timezone=Asia%2FSeoul', 900) || {}).current || {};
    const code = Number(c.weather_code);
    if (Number(c.snowfall) > 0 || [71, 73, 75, 77, 85, 86].indexOf(code) >= 0) return 'snow';
    if (Number(c.rain) > 0 || Number(c.precipitation) > 0 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  } catch (e) {}
  return '';
}
/** 페이지에서 호출: {lat, lng, mode, from, target:'HH:MM', skip:[차량번호], walkSpeed} */
function getPlan(req) {
  req = req || {};
  const now = new Date();
  const here = (req.lat && req.lng) ? { lat: Number(req.lat), lng: Number(req.lng) } : null;
  const errors = [];
  let origin, rc = DEFAULT_RC;
  try { origin = resolveOrigin_(req.from, req.fromXY); } catch (e) { origin = CFG.ORIGIN; errors.push(e.message); }
  try { rc = rcOf_(req.route); } catch (e) { errors.push(e.message); }
  if (origin.line === '1') {   // 1호선에서 출발하면 내릴 역은 그보다 남쪽(수원 방향)이어야 해요
    const oi = L1.indexOf(origin.name), bad = Object.keys(rc.groups).filter(g => L1.indexOf(g) <= oi);
    if (bad.length) errors.push('내릴 역(' + bad.join(', ') + ')이 출발역(' + origin.name + ')보다 수원 쪽이어야 해요.');
  }
  const routes = routes_(rc);
  const skip = {};
  (req.skip || []).forEach(s => { skip[String(s)] = 1; });
  // 붙잡기: 화면에서 보던 차는 내 역·정류장을 떠날 때까지 다음 차로 바꾸지 않음 (놓쳤어요가 우선)
  const pin = {};
  (req.pin || []).forEach(s => { if (!skip[String(s)]) pin[String(s)] = 1; });
  const speed = req.walkSpeed && req.walkSpeed > 40 && req.walkSpeed < 130 ? Number(req.walkSpeed) : CFG.WALK_M_PER_MIN;
  let mode = req.mode;
  if (!mode || mode === 'auto') {
    mode = Number(Utilities.formatDate(now, 'Asia/Seoul', 'H')) < CFG.MORNING_UNTIL_HOUR ? 'am' : 'pm';
    if (here) {
      const labStop = routes.find(r => r.pm);
      if (origin.lat && distM_(here, origin) < 1500) mode = 'am';
      else if (labStop && distM_(here, { lat: labStop.pm.board.lat, lng: labStop.pm.board.lng }) < 1500) mode = 'pm';
    }
  }
  // 위치를 계속 추적할 노선: 역 그룹마다 타는 정거장 수가 적은(빨리 가는) 노선 몇 개
  const locOk = {};
  Object.keys(rc.groups).forEach(g => {
    routes.filter(r => r.group === g && r[mode])
      .sort((a, b) => (a[mode].alight.seq - a[mode].board.seq) - (b[mode].alight.seq - b[mode].board.seq))
      .slice(0, CFG.LOC_ROUTES_PER_GROUP).forEach(r => { locOk[r.routeId] = 1; });
  });
  // 지금 어디쯤인지 먼저 보고, API를 얼마나 자주 새로 받을지 정함 (하루 한도 아끼기)
  const stage = manualStage_(req.stage, mode, origin, rc) || stage_(here, !!req.moving, mode, origin, routes, rc);
  const thrift = thrift_(usage_(false));
  const k = thrift ? 3 : 1;
  // 버스가 필요한가: 출근은 도착 전까지, 퇴근은 버스 타기 전(시험소 쪽)에만
  const busNeed = stage.kind !== 'arrived' && stage.kind !== 'onbus' && (mode === 'am' || stage.kind === 'start');
  // 버스까지 멀었나: 출근길에 아직 지하철 전이거나 1호선에서 내릴 역까지 한참 남았을 때
  let busFar = false;
  if (mode === 'am' && ['start', 'on7', 'gasan'].indexOf(stage.kind) >= 0) busFar = true;
  if (mode === 'am' && stage.kind === 'on1') {
    const left = Math.min.apply(null, Object.keys(rc.groups).map(g => L1.indexOf(g) - stage.idx).filter(n => n >= 0));
    busFar = isFinite(left) && left * CFG.MIN_PER_STOP.L1 > CFG.BUS_FAR_MIN;
  }
  SEC.subway = CFG.CACHE_SEC * k;
  SEC.bus = (busFar ? CFG.BUS_FAR_CACHE_SEC : CFG.CACHE_SEC) * k;
  SEC.loc = (busFar ? CFG.BUS_FAR_CACHE_SEC : CFG.LOC_CACHE_SEC) * k;
  // 필요한 실시간 정보를 한꺼번에 동시에 받기
  try {
    const urls = [seoulPosUrl_('1호선')];
    if (origin.line === '7') urls.push(seoulPosUrl_('7호선'));
    prefetch_(urls, SEC.subway);
    if (busNeed) {
      prefetch_(routes.filter(r => r[mode]).map(r => ggUrl_('busarrivalservice/v2/getBusArrivalListv2', 'stationId=' + r[mode].board.id)), SEC.bus);
      // 출근길 버스는 대부분 멀리 있어 위치정보가 필요 → 추적할 노선만 같이 동시에 받아 둠
      if (mode === 'am') prefetch_(Object.keys(locOk).map(id => ggUrl_('buslocationservice/v2/getBusLocationListv2', 'routeId=' + id)), SEC.loc);
    }
  } catch (e) {}
  let slow = {};
  try { slow = detectSlow_(); } catch (e) { slow = {}; }
  let xfer = null;
  try { xfer = xfer_(); } catch (e) {}
  const ctx = { here: here, origin: origin, routes: routes, skip: skip, pin: pin, speed: speed, slow: slow, xfer: xfer, mode: null, locOk: locOk, rc: rc };

  ctx.mode = mode;
  ctx.stage = stage;
  const plan = (g, opt) => mode === 'am' ? planAm_(ctx, g, opt) : planPm_(ctx, g, opt);
  const groups = Object.keys(rc.groups).filter(g => routes.some(r => r.group === g));

  const options = [];
  const sameForAll = mode === 'pm' && ['on1', 'gasan', 'on7'].indexOf(ctx.stage.kind) >= 0;
  for (const g of (ctx.stage.kind === 'arrived' ? [] : sameForAll ? groups.slice(0, 1) : groups)) {
    try {
      const p = plan(g, {});
      // 뛰기 판정: 서두르면 더 빨리 도착하는지
      try {
        const run = plan(g, { run: true });
        if (run.arrive != null && (p.arrive == null || run.arrive <= p.arrive - 1)) {
          const firstRide = run.legs.find(l => l.kind !== 'walk');
          p.run = { arrive: run.arrive, save: p.arrive != null ? p.arrive - run.arrive : null,
                    dep: firstRide ? firstRide.dep : null, title: firstRide ? firstRide.title : '' };
        }
      } catch (e) {}
      // 놓치면? 지금 탈 차를 빼고 다시 계산해서 몇 분 늦어지는지
      const first = p.legs.find(l => (l.kind === 'subway' || l.kind === 'bus') && !l.onboard);
      const firstId = first && (first.trainNo || first.vehId);
      if (!p.skip && firstId && p.arrive != null) {
        try {
          ctx.skip[firstId] = 1;
          const m = plan(g, {});
          delete ctx.skip[firstId];
          p.miss = { what: first.kind === 'bus' ? first.title.split(' ')[0] : first.line + '호선', dep: first.dep,
                     arrive: m.arrive, late: m.arrive != null ? m.arrive - p.arrive : null };
        } catch (e) { delete ctx.skip[firstId]; }
      }
      if (!p.skip) options.push(Object.assign({ name: sameForAll ? '집까지' : g + ' 경로', group: g }, p));
    } catch (e) { errors.push(g + ' 경로: ' + e.message); }
  }
  options.sort((x, y) => (x.arrive == null ? 1e9 : x.arrive) - (y.arrive == null ? 1e9 : y.arrive));

  // 늦게 나가면? — 필요한 분만 계산 (API는 이미 받아 둔 것을 다시 씀)
  const SW = {};
  const arriveAt = d => {
    if (SW[d] !== undefined) return SW[d];
    let best = null;
    if (d === 0) options.forEach(o => { if (o.arrive != null && (!best || o.arrive < best.arrive)) best = o; });
    else {
      const keep = ctx.pin; ctx.pin = null;   // "늦게 나가면?"은 붙잡기 없이 계산 (늦게 나가면 그 열차는 못 탐)
      groups.forEach(g => { try { const p = plan(g, { delay: d }); if (p.arrive != null && (!best || p.arrive < best.arrive)) best = { arrive: p.arrive, name: g + ' 경로' }; } catch (e) {} });
      ctx.pin = keep;
    }
    return (SW[d] = { delay: d, arrive: best ? best.arrive : null, name: best ? best.name : null });
  };
  const riding = ctx.stage.kind === 'on1' || ctx.stage.kind === 'on7' || ctx.stage.kind === 'onbus';
  const whatIf = riding || ctx.stage.kind === 'arrived' ? [] : [0, 3, 5, 10].map(arriveAt);

  // 목표 시각 역산: 1분씩 늦춰 보다가 목표를 넘기면 멈춤
  let target = null;
  if (!riding && req.target && /^\d{1,2}:\d{2}$/.test(req.target)) {
    const [hh, mm] = req.target.split(':').map(Number);
    const nowMin = Number(Utilities.formatDate(now, 'Asia/Seoul', 'H')) * 60 + Number(Utilities.formatDate(now, 'Asia/Seoul', 'm'));
    let tMin = hh * 60 + mm - nowMin;
    if (tMin < -180) tMin += 1440;
    const a0 = arriveAt(0).arrive;
    let latest = null;
    if (a0 != null && a0 <= tMin) {
      latest = 0;
      for (let d = 1; d <= CFG.SWEEP_MAX_MIN; d++) {
        const a = arriveAt(d).arrive;
        if (a == null || a > tMin) break;
        latest = d;
      }
    }
    target = { label: req.target, inMin: tMin, latestDelay: latest,
      lateBy: a0 != null && a0 > tMin ? a0 - tMin : null,
      beyond: latest === CFG.SWEEP_MAX_MIN };
  }

  options.forEach(o => { try { o.approach = approach_(ctx, o); } catch (e) { o.approach = null; } });
  const slowNotes = Object.keys(slow).map(k => slow[k].note);
  // 운행 이상 의심: 내가 지나는 구간만 봄 (1호선: 가산·출발역~내릴 역, 7호선: 출발역~가산)
  const stall = [];
  try {
    const gis = Object.keys(rc.groups).map(g => L1.indexOf(g)).filter(i => i >= 0);
    const a1 = origin.line === '1' ? L1.indexOf(origin.name) : L1.indexOf('가산디지털단지');
    const s1 = gis.length ? detectStall_('1', L1, L1_ALIAS, Math.min(a1, ...gis), Math.max(a1, ...gis)) : null;
    if (s1) stall.push(s1);
    if (origin.line === '7') {
      const o7 = L7.indexOf(origin.name), g7 = L7.indexOf('가산디지털단지');
      const s7 = detectStall_('7', L7, null, Math.min(o7, g7), Math.max(o7, g7));
      if (s7) stall.push(s7);
    }
  } catch (e) {}
  // 카카오맵 길찾기용 목적지 (출근: 최종 정류장, 퇴근: 집 역)
  const destStop = mode === 'am' ? (routes.find(r => r.am) || {}).am : null;
  const destXY = mode === 'am' ? (destStop ? { name: rc.dest, lat: destStop.alight.lat, lng: destStop.alight.lng } : null)
    : (origin.lat ? { name: origin.name + '역', lat: origin.lat, lng: origin.lng } : null);
  let appUrl = '';
  try { appUrl = ScriptApp.getService().getUrl(); } catch (e) {}
  return { mode: mode, now: now.getTime(), hasGps: !!here, origin: origin, options: options, errors: errors,
           whatIf: whatIf, target: target, stage: ctx.stage, slow: slowNotes, speed: speed, appUrl: appUrl, quota: quotaList_(),
           weather: weather_(here || origin), stall: stall, destXY: destXY,
           refresh: { subway: SEC.subway, bus: busNeed ? SEC.bus : 0, loc: busNeed ? SEC.loc : 0 }, thrift: thrift,
           usage: Object.assign({ limit: CFG.DAILY_LIMIT }, usage_(true)) };
}

function setupReport(route) {
  try { return setupReportInner_(route); } finally { usage_(true); }
}
function setupReportInner_(route) {
  let rc = DEFAULT_RC;
  try { rc = rcOf_(route); } catch (e) { return '✗ ' + e.message; }
  let t = (rc.key ? '[내 경로] ' + Object.keys(rc.groups).join('·') + ' → ' + rc.dest + '\n' : '') + 노선찾기(rc);
  if (rc.key) return t;
  try { t += '\n\n' + 환승정보찾기(); } catch (e) { t += '\n\n✗ 빠른 환승 정보: ' + e.message; }
  return t;
}

// ───────────── 9. 버스 진단 (페이지의 "버스 진단" 버튼) ─────────────
function diagnose(mode) {
  const out = [];
  const raw = url => {
    try {
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      const text = res.getContentText('UTF-8');
      let json = null; try { json = JSON.parse(text); } catch (e) {}
      const hdr = json ? (findList_(json, 'msgHeader')[0] || {}) : {};
      return { code: res.getResponseCode(), json: json, text: text, rc: hdr.resultCode, msg: hdr.resultMessage };
    } catch (e) { return { code: 'ERR', text: e.message }; }
  };
  const show = r => 'HTTP ' + r.code + (r.json ? ' · 결과코드 ' + r.rc + ' ' + (r.msg || '') : ' · JSON 아님: ' + String(r.text).replace(/\s+/g, ' ').slice(0, 160));
  mode = mode === 'pm' ? 'pm' : mode === 'am' ? 'am' : (Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H')) < CFG.MORNING_UNTIL_HOUR ? 'am' : 'pm');
  out.push('모드: ' + (mode === 'am' ? '출근' : '퇴근') + ' · 시각 ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'HH:mm:ss'));
  const q = quotaList_();
  out.push(q.length ? '⚠ 오늘 한도를 다 쓴 API: ' + q.join(', ') + ' (자정에 초기화, 진단은 실제로 한 번씩 다시 불러 봐요)' : '오늘 한도 초과 기록 없음');
  let routes = [];
  try { routes = JSON.parse(loadRoutes_() || '[]'); } catch (e) { out.push('✗ 저장된 노선 읽기 실패: ' + e.message); }
  out.push('저장된 노선 ' + routes.length + '개 · 마지막으로 찾은 시각 ' + (prop_('ROUTES_AT') ? Utilities.formatDate(new Date(Number(prop_('ROUTES_AT'))), 'Asia/Seoul', 'MM-dd HH:mm') : '없음') + ' · 저장 칸 ' + (prop_('ROUTES_N') || '예전 방식'));
  const use = routes.filter(r => r[mode]);
  use.forEach(r => out.push('  [' + r.group + '] ' + r.routeName + '번 (' + r.routeId + ') ' + r[mode].board.name + '(' + r[mode].board.id + ', ' + r[mode].board.seq + '번째) → ' + r[mode].alight.name));
  if (!use.length) { out.push('✗ 이 모드에 쓸 노선이 없어요 → "노선·정류장 다시 찾기"를 눌러 보세요'); return out.join('\n'); }

  out.push('\n[도착정보] 정류장별');
  const stops = {};
  use.forEach(r => { stops[r[mode].board.id] = r[mode].board.name; });
  Object.keys(stops).forEach(id => {
    const r = raw(ggUrl_('busarrivalservice/v2/getBusArrivalListv2', 'stationId=' + id));
    const list = r.json ? findList_(r.json, 'busArrivalList') : [];
    const mine = list.filter(a => use.some(u => u.routeId === String(a.routeId)));
    out.push('  ' + stops[id] + '(' + id + '): ' + show(r) + ' · 전체 ' + list.length + '건, 우리 노선 ' + mine.length + '건');
    mine.slice(0, 6).forEach(a => out.push('     ' + a.routeName + '번 ' + (a.predictTime1 !== '' && a.predictTime1 != null ? a.predictTime1 + '분' : '-') + ' / ' + (a.predictTime2 !== '' && a.predictTime2 != null ? a.predictTime2 + '분' : '-') + ' (staOrder ' + a.staOrder + ')'));
  });

  out.push('\n[위치정보] 추적 대상 노선');
  const ordered = use.slice().sort((a, b) => (a[mode].alight.seq - a[mode].board.seq) - (b[mode].alight.seq - b[mode].board.seq));
  const picked = {};
  Object.keys(GROUPS).forEach(g => ordered.filter(r => r.group === g).slice(0, CFG.LOC_ROUTES_PER_GROUP).forEach(r => { picked[r.routeId] = r; }));
  Object.keys(picked).forEach(id => {
    const rt = picked[id];
    const r = raw(ggUrl_('buslocationservice/v2/getBusLocationListv2', 'routeId=' + id));
    const list = r.json ? findList_(r.json, 'busLocationList') : [];
    const before = list.filter(b => Number(b.stationSeq) <= rt[mode].board.seq);
    out.push('  ' + rt.routeName + '번: ' + show(r) + ' · 운행 중 ' + list.length + '대, 탈 정류장 전에 있는 버스 ' + before.length + '대' +
      (before.length ? ' (가장 가까운 버스: ' + (rt[mode].board.seq - Math.max.apply(null, before.map(b => Number(b.stationSeq)))) + '정거장 전)' : ''));
  });

  out.push('\n[계산 결과]');
  try {
    const p = getPlan({ mode: mode });
    p.options.forEach(o => {
      const bus = o.legs.find(l => l.kind === 'bus');
      out.push('  ' + o.name + ': ' + (bus ? bus.title + ' · ' + Math.round(bus.dep) + '분 뒤 탑승' : '버스 없음') + (o.warn.length ? ' · 안내: ' + o.warn.join(' / ') : ''));
    });
    if (p.errors.length) out.push('  오류: ' + p.errors.join(' / '));
  } catch (e) { out.push('  ✗ 계산 중 오류: ' + e.message); }
  const text = out.join('\n');
  Logger.log(text);
  return text;
}
function 버스진단() { return diagnose(); }

/** 설정 화면: 역 이름 목록 (출발역·내릴 역 고르기용) */
function stationLists() { return { l1: L1.slice(), l7: L7.slice() }; }
