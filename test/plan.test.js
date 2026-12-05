// 서버(Code.gs) 경로 계산 테스트 — 실제 API 대신 mock.js의 가짜 응답 사용
const test = require('node:test'), assert = require('node:assert/strict');
const { makeCtx } = require('./mock.js');

const HOME = { lat: 37.4775, lng: 126.869 }, GASAN = { lat: 37.4816, lng: 126.8828 },
      SKKU = { lat: 37.3006, lng: 126.9705 }, LAB = { lat: 37.28, lng: 126.904 }, ON1 = { lat: 37.375, lng: 126.944 };

function setup(opt) { const m = makeCtx(opt); m.run('노선찾기()'); return m; }
function checkLegs(o) {
  let prev = null;
  for (const l of o.legs) {
    assert.ok(Number.isFinite(l.dep) && Number.isFinite(l.arr), o.name + ': 시간이 숫자여야 함');
    assert.ok(l.arr >= l.dep - 1e-9, o.name + ' ' + l.title + ': 도착이 출발보다 빠름');
    if (prev) assert.ok(l.dep >= prev.arr - 1e-9, o.name + ' ' + l.title + ': 앞 구간 도착 전에 출발함');
    prev = l;
  }
}

test('출근·집: 두 경로(성균관대·화서)를 내고 구간 시간이 이어진다', () => {
  const r = setup().plan({ mode: 'am', ...HOME });
  assert.equal(r.mode, 'am'); assert.equal(r.stage.kind, 'start');
  assert.deepEqual(r.options.map(o => o.name).sort(), ['성균관대 경로', '화서 경로']);
  r.options.forEach(checkLegs);
  assert.equal(r.options[0].legs[0].kind, 'walk', '첫 구간은 역까지 도보');
});

test('경로는 빨리 도착하는 순(도착 미정은 뒤)으로 정렬된다', () => {
  const r = setup().plan({ mode: 'pm', ...LAB });
  const a = r.options.map(o => o.arrive == null ? Infinity : o.arrive);
  assert.deepEqual(a, [...a].sort((x, y) => x - y));
});

test('출근·가산 환승 중이면 7호선 구간은 빼고 가산부터 계산', () => {
  const r = setup().plan({ mode: 'am', ...GASAN });
  assert.equal(r.stage.kind, 'gasan');
  for (const o of r.options) { assert.ok(!o.legs.some(l => l.line === '7')); checkLegs(o); }
});

test('퇴근·1호선 타고 이동 중이면 "집까지" 한 경로와 탑승 정보', () => {
  const r = setup().plan({ mode: 'pm', ...ON1, moving: true });
  assert.equal(r.stage.kind, 'on1');
  assert.equal(r.options.length, 1); assert.equal(r.options[0].name, '집까지');
  assert.ok(r.options[0].onboard && r.options[0].onboard.to === '가산디지털단지');
  assert.equal(r.whatIf.length, 0, '타고 있을 땐 늦게 나가면? 그래프 없음');
});

test('도착하면 경로를 내지 않는다', () => {
  for (const q of [{ mode: 'am', ...LAB }, { mode: 'pm', lat: 37.4763, lng: 126.8682 }]) {
    const r = setup().plan(q);
    assert.equal(r.stage.kind, 'arrived'); assert.equal(r.options.length, 0);
  }
});

test('성균관대역에 있으면 역 출구 시간만 걷고 1호선부터', () => {
  const r = setup().plan({ mode: 'pm', ...SKKU });
  assert.equal(r.stage.kind, 'station'); assert.equal(r.options.length, 1);
  assert.equal(r.options[0].legs[1].line, '1');
});

test('놓치면 비용: 첫 탈것을 놓쳤을 때 늦는 분이 0 이상', () => {
  const r = setup().plan({ mode: 'pm', ...GASAN });
  const m = r.options[0].miss;
  assert.ok(m && m.what === '7호선'); assert.ok(m.late == null || m.late >= 0);
});

test('경기 버스 API 하루 한도(429)여도 멈추지 않고 한도 소진을 알린다', () => {
  const m = makeCtx({ quota: true });
  m.run('노선찾기()');
  const r = m.plan({ mode: 'am', ...HOME });
  assert.ok(Array.isArray(r.options));
  assert.ok(r.quota.length >= 1, 'quota 목록에 경기 버스가 있어야 함');
});

test('노선 목록은 9KB 넘지 않게 나눠 저장한다', () => {
  const m = setup();
  const n = Number(m.props.ROUTES_N);
  assert.ok(n >= 1);
  for (let i = 0; i < n; i++) assert.ok(m.props['ROUTES_' + i].length < 9000);
});

test('목표 시각을 주면 늦게라도 나갈 수 있는 시각을 계산한다', () => {
  const r = setup().plan({ mode: 'pm', ...GASAN, target: '23:59' });
  assert.ok(r.target, 'target 결과가 있어야 함');
});

/* ───── 다가오는 중 띠 ───── */
function checkApproach(a) {
  assert.ok(a, 'approach가 있어야 함');
  assert.ok(a.stations.length >= 2 && a.stations.length <= 11, '역 수 ' + a.stations.length);
  assert.ok(a.stations.every(Boolean), '빈 역 이름 없음');
  for (const it of a.items) {
    assert.ok(it.pos >= 0 && it.pos <= a.stations.length - 1 + 1e-9, '위치가 띠 안: ' + it.pos);
    assert.ok(it.stops >= 0);
  }
  assert.ok(a.items.filter(i => i.mine).length <= 1, '내 열차는 하나');
}
test('다가오는 중(출근·집): 7호선, 내 역(철산)이 오른쪽 끝, 내 열차 표시', () => {
  const r = setup().plan({ mode: 'am', ...HOME });
  const a = r.options[0].approach; checkApproach(a);
  assert.equal(a.kind, 'subway'); assert.equal(a.mode, 'wait'); assert.equal(a.line, '7');
  assert.equal(a.target, '철산'); assert.equal(a.stations[a.stations.length - 1], '철산');
  const mine = a.items.find(i => i.mine); assert.ok(mine, '내 열차가 띠에 있어야 함');
  assert.equal(mine.no, r.options[0].legs.find(l => l.kind === 'subway').trainNo);
});
test('다가오는 중: 내 열차 다음 열차는 next로 표시, 더 멀리 있음', () => {
  const r = setup().plan({ mode: 'am', ...HOME });
  const a = r.options[0].approach, mine = a.items.find(i => i.mine), next = a.items.find(i => i.next);
  if (next) assert.ok(next.stops >= mine.stops);
});
test('다가오는 중(퇴근·1호선 탑승 중): 내릴 역(가산)까지 남은 정거장', () => {
  const r = setup().plan({ mode: 'pm', ...ON1, moving: true });
  const a = r.options[0].approach; checkApproach(a);
  assert.equal(a.mode, 'ride'); assert.equal(a.target, '가산디지털단지');
  assert.equal(a.stations[a.stations.length - 1], '가산디지털단지');
  assert.equal(a.items.length, 1); assert.ok(a.items[0].mine);
});
test('다가오는 중(퇴근·시험소): 다음 탈 것이 버스면 버스 띠', () => {
  const r = setup().plan({ mode: 'pm', ...LAB });
  const o = r.options.find(x => x.legs.find(l => l.kind !== 'walk').kind === 'bus');
  assert.ok(o, '버스로 시작하는 경로'); checkApproach(o.approach);
  assert.equal(o.approach.kind, 'bus');
  assert.equal(o.approach.target, o.legs.find(l => l.kind === 'bus').from);
});
test('다가오는 중: 지하철 띠는 서울 API를 더 부르지 않는다', () => {
  const m = setup(); m.plan({ mode: 'am', ...HOME });
  const n7 = m.fetchLog.filter(u => u.includes('realtimePosition') && decodeURIComponent(u).includes('7호선')).length;
  assert.ok(n7 <= 1, '7호선 위치 호출 ' + n7 + '회');
});

/* ───── 붙잡아 두기: 지금 보던 차는 내 역을 완전히 떠날 때까지 바꾸지 않음 ───── */
const firstRide = o => o.legs.find(l => l.kind !== 'walk');
test('붙잡기 없음: 걸어서 못 타는 7001 대신 7002를 고른다 (기존 동작)', () => {
  const r = setup().plan({ mode: 'am', ...HOME });
  assert.equal(firstRide(r.options[0]).trainNo, '7002');
});
test('붙잡기: 7001이 아직 철산에 오는 중이면 계속 7001', () => {
  const r = setup().plan({ mode: 'am', ...HOME, pin: ['7001'] });
  assert.equal(firstRide(r.options[0]).trainNo, '7001');
  assert.ok(r.options[0].approach.items.find(i => i.mine).no === '7001');
});
test('붙잡기: 7001이 철산에 서 있으면(도착) 아직 계속 7001', () => {
  const m = makeCtx({ pos7: l => l.map(t => t.trainNo === '7001' ? Object.assign(t, { statnNm: '철산', trainSttus: '1' }) : t) });
  m.run('노선찾기()');
  const r = m.plan({ mode: 'am', ...HOME, pin: ['7001'] });
  assert.equal(firstRide(r.options[0]).trainNo, '7001');
});
test('붙잡기: 7001이 철산을 출발하면 다음 열차(7002)로 바꾼다', () => {
  const m = makeCtx({ pos7: l => l.map(t => t.trainNo === '7001' ? Object.assign(t, { statnNm: '철산', trainSttus: '2' }) : t) });
  m.run('노선찾기()');
  const r = m.plan({ mode: 'am', ...HOME, pin: ['7001'] });
  assert.equal(firstRide(r.options[0]).trainNo, '7002');
});
test('붙잡기: 놓쳤어요(skip)가 붙잡기보다 우선', () => {
  const r = setup().plan({ mode: 'am', ...HOME, pin: ['7001'], skip: ['7001'] });
  assert.equal(firstRide(r.options[0]).trainNo, '7002');
});
test('붙잡기: 버스도 정류장을 지나기 전까지 그 버스', () => {
  const base = setup().plan({ mode: 'pm', ...LAB });
  const o = base.options.find(x => x.name === '화서 경로'), b = firstRide(o);
  const other = o.approach.items.find(i => !i.mine);
  assert.ok(other, '다른 버스가 띠에 있어야 함');
  const r = setup().plan({ mode: 'pm', ...LAB, pin: [other.no] });
  assert.equal(firstRide(r.options.find(x => x.name === '화서 경로')).vehId, other.no);
  assert.notEqual(other.no, b.vehId);
});
test('붙잡기는 "늦게 나가면?" 계산에는 쓰지 않는다', () => {
  const a = setup().plan({ mode: 'am', ...HOME }), b = setup().plan({ mode: 'am', ...HOME, pin: ['7001'] });
  assert.deepEqual(b.whatIf.slice(1).map(x => x.arrive), a.whatIf.slice(1).map(x => x.arrive));
});

/* ───── 내 경로(설정에서 출발역·내릴 역·최종 정류장 바꾸기) ───── */
const CUSTOM = { alights: ['화서'], dest: '동물위생시험소' };
test('내 경로: 정류장 이름으로 찾아서 화서 경로만 낸다', () => {
  const m = makeCtx();
  const rep = m.run('setupReport(' + JSON.stringify(CUSTOM) + ')');
  assert.match(String(rep), /화서/);
  const r = m.plan({ mode: 'am', ...HOME, route: CUSTOM });
  assert.deepEqual(r.options.map(o => o.name), ['화서 경로']);
  const s = m.plan({ mode: 'am', lat: 37.28, lng: 126.9008, route: CUSTOM });   // 화서역 정류장 앞
  assert.equal(s.stage.kind, 'station');
  const last = s.options[0].legs[s.options[0].legs.length - 1];
  assert.equal(last.title, '동물위생시험소까지 도보');
});
test('내 경로: 노선 목록은 평소 경로와 따로 저장한다', () => {
  const m = setup();
  const before = m.props.ROUTES_0;
  m.run('setupReport(' + JSON.stringify(CUSTOM) + ')');
  assert.equal(m.props.ROUTES_0, before, '평소 경로 목록은 그대로');
  assert.ok(Object.keys(m.props).some(k => /^RT_.+_0$/.test(k)), '내 경로 목록이 따로 있음');
});
test('내 경로: 1호선 역에서 출발하면 7호선·가산 없이 바로 1호선', () => {
  const m = makeCtx(); m.run('setupReport(' + JSON.stringify({ alights: ['성균관대'], dest: '동물위생시험소' }) + ')');
  const r = m.plan({ mode: 'am', lat: 37.3722, lng: 126.9433, from: '금정', route: { alights: ['성균관대'], dest: '동물위생시험소' } });
  const o = r.options[0];
  assert.ok(o, '경로가 있어야 함');
  assert.ok(!o.legs.some(l => l.line === '7'), '7호선 없음');
  assert.equal(o.legs.find(l => l.kind === 'subway').from, '금정');
});
test('내 경로: 집 역에 출발역 좌표를 주면 그 위치 기준으로 걷는 시간 계산', () => {
  const m = makeCtx(); m.run('setupReport(' + JSON.stringify(CUSTOM) + ')');
  const far = m.plan({ mode: 'am', ...HOME, route: CUSTOM, fromXY: { lat: 37.49, lng: 126.86 } });
  const near = m.plan({ mode: 'am', ...HOME, route: CUSTOM });
  const w = r => r.options[0].legs[0].arr - r.options[0].legs[0].dep;
  assert.ok(w(far) > w(near) + 3, '저장한 역 위치 기준: ' + w(far) + ' vs ' + w(near));
});
test('내 경로: 잘못된 내릴 역은 알기 쉬운 오류로', () => {
  const r = setup().plan({ mode: 'am', ...HOME, route: { alights: ['없는역'], dest: '동물위생시험소' } });
  assert.ok(r.errors.some(e => e.indexOf('없는역') >= 0), JSON.stringify(r.errors));
});

/* ───── API 아끼기: 버스가 멀면 천천히, 오늘 사용량 ───── */
const arrivalCalls = m => m.fetchLog.filter(u => u.includes('getBusArrivalListv2')).length;
test('아끼기: 출근길 집에서는 버스 정보를 길게(2분 넘게) 재사용', () => {
  const r = setup().plan({ mode: 'am', ...HOME });
  assert.ok(r.refresh && r.refresh.bus >= 120, JSON.stringify(r.refresh));
});
test('아끼기: 버스 탈 역에 가까우면 지금처럼 자주', () => {
  const m = makeCtx(); m.run('setupReport(' + JSON.stringify(CUSTOM) + ')');   // 가짜 지도에서 정류장끼리 겹치지 않는 경로로
  const r = m.plan({ mode: 'am', lat: 37.28, lng: 126.9008, route: CUSTOM });
  assert.equal(r.stage.kind, 'station'); assert.ok(r.refresh.bus <= 30, JSON.stringify(r.refresh));
});
test('아끼기: 퇴근길 버스를 내린 뒤(1호선 탑승 중)에는 버스 도착정보를 안 부른다', () => {
  const m = setup(); const n0 = arrivalCalls(m);
  m.plan({ mode: 'pm', ...ON1, moving: true });
  assert.equal(arrivalCalls(m) - n0, 0);
});
test('사용량: 오늘 부른 횟수를 서비스별로 세서 돌려준다', () => {
  const m = setup(); const r = m.plan({ mode: 'am', ...HOME });
  assert.ok(r.usage && r.usage.subway >= 1 && r.usage.limit > 0, JSON.stringify(r.usage));
  const r2 = m.plan({ mode: 'am', ...HOME });
  assert.ok(r2.usage.subway >= r.usage.subway, '누적');
});
test('사용량: 한도의 80%를 넘으면 아끼기 모드', () => {
  const m = setup();
  m.props.USAGE = JSON.stringify({ d: '20261126', c: { subway: 850 } });
  const r = m.plan({ mode: 'am', ...HOME });
  assert.equal(r.thrift, true);
  assert.ok(r.refresh.subway > 20, JSON.stringify(r.refresh));
});

/* ───── 막차 · 직접 위치 지정 · 환승 여유 · 날씨 ───── */
const busLeg = r => r.options.flatMap(o => o.legs).find(l => l.kind === 'bus');
test('막차: 막차가 1시간 안이면 버스 구간에 막차 시각', () => {
  const m = makeCtx({ hour: 22, minute: 0, lastTime: '22:30' }); m.run('노선찾기()');
  const b = busLeg(m.plan({ mode: 'pm', ...LAB }));
  assert.ok(b && b.last, '막차 정보가 있어야 함'); assert.match(b.last.at, /^\d\d:\d\d$/);
  assert.ok(b.last.inMin > 0 && b.last.inMin < 90, JSON.stringify(b.last));
});
test('막차: 아직 한참 남았으면 표시 안 함', () => {
  const m = makeCtx({ hour: 18, minute: 0, lastTime: '22:30' }); m.run('노선찾기()');
  const b = busLeg(m.plan({ mode: 'pm', ...LAB }));
  assert.ok(b && !b.last);
});
test('직접 위치 지정: 1호선 금정 부근으로 지정하면 그 단계부터', () => {
  const m = setup();
  const r = m.plan({ mode: 'pm', ...LAB, stage: { kind: 'on1', idx: m.run("L1.indexOf('금정')") } });
  assert.equal(r.stage.kind, 'on1'); assert.match(r.stage.label, /금정/); assert.ok(r.stage.manual);
});
test('직접 위치 지정: 이상한 값은 무시하고 GPS로', () => {
  const r = setup().plan({ mode: 'am', ...HOME, stage: { kind: 'on1', idx: 9999 } });
  assert.equal(r.stage.kind, 'start'); assert.ok(!r.stage.manual);
});
test('환승 여유: 가산에서 갈아탈 1호선 구간에 여유(분)', () => {
  const m = setup();
  const r = m.plan({ mode: 'pm', ...SKKU });
  const l1 = r.options[0].legs.find(l => l.line === '1');   // 1호선에서 내려 7호선으로 갈아탈 때의 여유
  assert.ok(l1 && l1.conn && l1.conn.at === '가산디지털단지' && l1.conn.slack >= 0, JSON.stringify(l1 && l1.conn));
});
test('날씨: 비가 오면 rain', () => {
  const m = makeCtx({ weather: 'rain' }); m.run('노선찾기()');
  assert.equal(m.plan({ mode: 'am', ...HOME }).weather, 'rain');
});
test('날씨: 눈이면 snow, 맑으면 빈 값', () => {
  const a = makeCtx({ weather: 'snow' }); a.run('노선찾기()');
  assert.equal(a.plan({ mode: 'am', ...HOME }).weather, 'snow');
  assert.equal(setup().plan({ mode: 'am', ...HOME }).weather, '');
});

/* ───── 1호선 운행 이상(열차들이 한참 멈춤) ───── */
test('운행 이상: 처음엔 없음', () => {
  const r = setup().plan({ mode: 'pm', ...SKKU });
  assert.deepEqual(r.stall, []);
});
test('운행 이상: 내 구간 열차 여러 대가 5분 넘게 그대로면 알림 + 카카오맵용 목적지', () => {
  const stuck = l => l.map(t => ['K20', 'K21'].includes(t.trainNo) ? t : t);   // 위치는 그대로 둠
  const m = makeCtx({ pos1: l => l.concat([
    { statnNm: '군포', updnLine: '1', trainSttus: '1', statnTnm: '천안', trainNo: 'S1' },
    { statnNm: '의왕', updnLine: '0', trainSttus: '1', statnTnm: '청량리', trainNo: 'S2' },
    { statnNm: '당정', updnLine: '1', trainSttus: '1', statnTnm: '천안', trainNo: 'S3' }]) });
  m.run('노선찾기()');
  m.plan({ mode: 'pm', ...SKKU });                       // 처음 본 위치 기록
  const st = JSON.parse(m.store.stall1);
  Object.keys(st.tr).forEach(k => { st.tr[k].since -= 6 * 60000; });   // 6분 전부터 같은 자리였다고 가정
  m.store.stall1 = JSON.stringify(st);
  const r = m.plan({ mode: 'pm', ...SKKU });
  assert.equal(r.stall.length, 1, JSON.stringify(r.stall));
  assert.equal(r.stall[0].line, '1'); assert.ok(r.stall[0].min >= 5);
  assert.ok(r.destXY && r.destXY.lat, '목적지 좌표');
});

test('탔어요(7호선): 탄 열차 번호로 그 열차만 따라간다', () => {
  const m = setup();
  const r = m.plan({ mode: 'am', ...HOME, stage: { kind: 'on7', idx: m.run("L7.indexOf('철산')"), trainNo: '7001', arrAt: Date.now() + 5 * 60000 } });
  assert.equal(r.stage.kind, 'on7'); assert.match(r.stage.label, /탔어요/);
  const o = r.options[0]; assert.ok(o.onboard);
  const l = o.legs[0]; assert.equal(l.trainNo, '7001'); assert.match(l.note, /타고 있는 열차/);
  assert.equal(l.terminal, '장암');
  r.options.forEach(checkLegs);
});
test('탔어요(7호선): 열차가 위치 목록에서 빠지면 탈 때 예상 시각대로', () => {
  const m = setup();
  const r = m.plan({ mode: 'am', ...HOME, stage: { kind: 'on7', idx: m.run("L7.indexOf('철산')"), trainNo: '7999', arrAt: Date.now() + 4 * 60000 } });
  const o = r.options[0]; assert.ok(o.onboard);
  assert.ok(Math.abs(o.onboard.min - 4) < 0.2, String(o.onboard.min)); assert.match(o.legs[0].note, /예상 시각/);
});
test('탔어요(버스·퇴근): 버스 안이면 내린 뒤 1호선부터, 버스 정보는 안 부른다', () => {
  const m = setup();
  const r = m.plan({ mode: 'pm', ...LAB, stage: { kind: 'onbus', group: '성균관대', to: '성균관대역', bus: '720-2번', arrAt: Date.now() + 2 * 60000 } });
  assert.equal(r.stage.kind, 'onbus');
  assert.equal(r.options.length, 1);
  const o = r.options[0]; assert.ok(o.onboard); assert.ok(Math.abs(o.onboard.min - 2) < 0.2);
  assert.equal(o.leaveIn, null);
  const sub = o.legs.find(l => l.kind === 'subway'); assert.ok(sub && sub.dep >= 2, JSON.stringify(o.legs.map(l => l.title)));
  checkLegs(o);
});
test('탔어요(버스·출근): 내리면 걸어서 도착', () => {
  const m = setup();
  const r = m.plan({ mode: 'am', ...SKKU, stage: { kind: 'onbus', group: '화서', to: '시험소 앞', arrAt: Date.now() + 6 * 60000 } });
  assert.equal(r.options.length, 1); assert.ok(r.options[0].onboard);
  assert.ok(r.options[0].arrive > 6); assert.equal(r.whatIf.length, 0);
});
test('탔어요: 탄 역 이름(from)으로도 지정할 수 있다', () => {
  const r = setup().plan({ mode: 'am', ...HOME, stage: { kind: 'on7', from: '철산', trainNo: '7001', arrAt: Date.now() + 5 * 60000 } });
  assert.equal(r.stage.kind, 'on7'); assert.equal(r.options[0].legs[0].trainNo, '7001'); assert.ok(r.options[0].group);
});
test('막차: 회차 뒤에서 타면 하행 막차 시각을 쓴다', () => {
  const m = makeCtx({ hour: 22, minute: 0, lastTime: '21:00', downTime: '22:20', turn: { 1: 6 } });
  const r = m.run("lastBus_('1', 8)");
  assert.ok(r, '하행 막차가 1시간 안이면 표시'); assert.match(r.at, /^22:/);
});
test('막차: 회차 전에서 타면 상행 막차 시각', () => {
  const m = makeCtx({ hour: 22, minute: 0, lastTime: '22:20', downTime: '05:00', turn: { 1: 6 } });
  const r = m.run("lastBus_('1', 2)");
  assert.ok(r); assert.match(r.at, /^22:/);
});
test('환승정보: 못 받으면 1시간 지나 다시 시도', () => {
  const m = setup();
  m.run("PropertiesService.getScriptProperties().setProperty('XFER_TRY_AT', String(Date.now() - 2 * 3600000))");
  m.run('xfer_()');
  assert.ok(Date.now() - Number(m.run("prop_('XFER_TRY_AT')")) < 60000);
  const at = m.run("prop_('XFER_TRY_AT')"); m.run('xfer_()');
  assert.equal(m.run("prop_('XFER_TRY_AT')"), at, '1시간 안엔 다시 안 함');
});
