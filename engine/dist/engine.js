import { CARDS, NOBLES, COLORS, TOKEN_COLORS, LEVELS, card, noble, gems, tokens } from './data.js';
class RuleError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
function requireRule(condition, code, message) { if (!condition)
    throw new RuleError(code, message); }
export const total = (t) => TOKEN_COLORS.reduce((s, c) => s + t[c], 0);
export const active = (s) => s.players[s.currentPlayer];
const supply = (n) => tokens(n === 2 ? 4 : n === 3 ? 5 : 7, 5);
function shuffle(array, random) { const a = [...array]; for (let i = a.length - 1; i > 0; i--) {
    const r = random();
    if (!Number.isFinite(r) || r < 0 || r >= 1)
        throw new Error('Invalid RNG');
    const j = Math.floor(r * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; }
function secureRandom() { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return a[0] / 4294967296; }
// Prestige that starts the last round: 15 by the rules; 18, 19 or 20 for a longer game.
export const TARGETS = [15, 18, 19, 20];
export const targetOf = (s) => s.target ?? 15;
export function createGame(players, options = {}) {
    const n = players.length, first = options.firstPlayer ?? 0;
    if (n < 2 || n > 4 || !Number.isInteger(first) || first < 0 || first >= n || new Set(players.map(p => p.id)).size !== n || players.some(p => typeof p.id !== 'string' || !p.id.trim() || typeof p.name !== 'string' || !p.name.trim()))
        throw new Error('Invalid players or first player');
    const target = options.target ?? 15;
    if (!TARGETS.includes(target))
        throw new Error('Invalid target score');
    const rng = options.random ?? secureRandom;
    const decks = { 1: [], 2: [], 3: [] };
    const market = { 1: [], 2: [], 3: [] };
    for (const l of LEVELS) {
        decks[l] = shuffle(CARDS.filter(c => c.level === l).map(c => c.id), rng);
        market[l] = decks[l].splice(0, 4);
    }
    const s = { schema: 1, version: 0, players: players.map(p => ({ id: p.id, name: p.name, tokens: tokens(), purchased: [], reserved: [], nobles: [] })), bank: supply(n), decks, market, nobles: shuffle(NOBLES.map(n => n.id), rng).slice(0, n + 1), firstPlayer: first, currentPlayer: first, round: 1, completedTurns: 0, phase: 'action', finalRound: null, winners: [], resigned: [], target };
    assertInvariants(s);
    return s;
}
export function bonuses(p) { const b = gems(); for (const id of p.purchased)
    b[card(id).bonus]++; return b; }
export function score(p) { return p.purchased.reduce((v, id) => v + card(id).prestige, 0) + p.nobles.reduce((v, id) => v + noble(id).prestige, 0); }
export function remainingCost(p, cardId) { const b = bonuses(p), c = card(cardId); return gems(COLORS.map(k => Math.max(0, c.cost[k] - b[k]))); }
export function defaultPayment(p, cardId) { const cost = remainingCost(p, cardId), out = tokens(); for (const c of COLORS) {
    out[c] = Math.min(cost[c], p.tokens[c]);
    out.gold += cost[c] - out[c];
} return out.gold <= p.tokens.gold ? out : null; }
export function eligibleNobles(s, p = active(s)) { const b = bonuses(p); return s.nobles.filter(id => COLORS.every(c => b[c] >= noble(id).requirements[c])); }
export const resignedIds = (s) => s.resigned ?? [];
const isOut = (s, i) => resignedIds(s).includes(s.players[i].id);
export function determineWinners(allPlayers, resigned = []) { const players = allPlayers.filter(p => !resigned.includes(p.id)); const max = Math.max(...players.map(score)); const tied = players.filter(p => score(p) === max); const min = Math.min(...tied.map(p => p.purchased.length)); return tied.filter(p => p.purchased.length === min).map(p => p.id); }
function marketIds(s) { return LEVELS.flatMap(l => s.market[l].filter((x) => x !== null)); }
function combinations(a, n) { if (n === 0)
    return [[]]; return a.flatMap((x, i) => combinations(a.slice(i + 1), n - 1).map(y => [x, ...y])); }
function primaryActions(s) { const p = active(s), out = []; const available = COLORS.filter(c => s.bank[c] > 0); if (available.length)
    for (const colors of combinations(available, Math.min(3, available.length)))
        out.push({ type: 'takeDifferent', colors }); for (const color of COLORS)
    if (s.bank[color] >= 4)
        out.push({ type: 'takeDouble', color }); const ids = marketIds(s); if (p.reserved.length < 3) {
    for (const cardId of ids)
        out.push({ type: 'reserveMarket', cardId });
    for (const level of LEVELS)
        if (s.decks[level].length)
            out.push({ type: 'reserveDeck', level });
} for (const cardId of [...ids, ...p.reserved.map(r => r.cardId)]) {
    const payment = defaultPayment(p, cardId);
    if (payment)
        out.push({ type: 'buy', cardId, payment });
} return out; }
// Passing changes nothing, so if no seat can take, reserve or buy, the game can never progress: finish the current round and score it.
export function isStalemate(s) { return s.phase === 'action' && s.players.every((_, i) => isOut(s, i) || primaryActions({ ...s, currentPlayer: i }).length === 0); }
function allocations(available, amount) { const out = []; const t = tokens(); function walk(i, left) { if (i === TOKEN_COLORS.length) {
    if (left === 0)
        out.push({ ...t });
    return;
} const c = TOKEN_COLORS[i]; for (let k = 0; k <= Math.min(left, available[c]); k++) {
    t[c] = k;
    walk(i + 1, left - k);
} } walk(0, amount); return out; }
export function legalActions(s) { switch (s.phase) {
    case 'finished': return [];
    case 'returnTokens': return allocations(active(s).tokens, total(active(s).tokens) - 10).map(tokens => ({ type: 'returnTokens', tokens }));
    case 'chooseNoble': return eligibleNobles(s).map(nobleId => ({ type: 'chooseNoble', nobleId }));
    case 'action': {
        const a = primaryActions(s);
        return a.length ? a : [{ type: 'pass' }];
    }
} }
// All exact payments, including optional use of gold despite owning the matching gem.
export function paymentOptions(p, cardId) { const cost = remainingCost(p, cardId), out = []; const t = tokens(); function walk(i, gold) { if (gold > p.tokens.gold)
    return; if (i === COLORS.length) {
    out.push({ ...t, gold });
    return;
} const c = COLORS[i]; for (let k = Math.min(cost[c], p.tokens[c]); k >= 0; k--) {
    t[c] = k;
    walk(i + 1, gold + cost[c] - k);
} } walk(0, 0); return out; }
function readTokens(raw) { requireRule(raw !== null && typeof raw === 'object' && !Array.isArray(raw), 'BAD_TOKENS', '토큰 수량 객체가 필요합니다.'); const r = raw; const t = tokens(); for (const [k, v] of Object.entries(r)) {
    requireRule(TOKEN_COLORS.includes(k) && typeof v === 'number' && Number.isSafeInteger(v) && v >= 0, 'BAD_TOKENS', '유효하지 않은 토큰 수량입니다.');
    t[k] = v;
} return t; }
function transfer(from, to, amount) { for (const c of TOKEN_COLORS)
    requireRule(amount[c] <= from[c], 'INSUFFICIENT_TOKENS', '보유 토큰이 부족합니다.'); for (const c of TOKEN_COLORS) {
    from[c] -= amount[c];
    to[c] += amount[c];
} }
function removeMarket(s, id) { for (const l of LEVELS) {
    const i = s.market[l].indexOf(id);
    if (i >= 0) {
        s.market[l][i] = s.decks[l].shift() ?? null;
        return;
    }
} throw new RuleError('CARD_UNAVAILABLE', '공개 카드가 아닙니다.'); }
function finish(s) { s.phase = 'finished'; s.winners = determineWinners(s.players, resignedIds(s)); }
// Next seat that has not resigned; passing the first seat (even a resigned one) closes the round.
function advance(s) { const n = s.players.length; let i = s.currentPlayer, wrapped = false; do {
    i = (i + 1) % n;
    if (i === s.firstPlayer)
        wrapped = true;
} while (isOut(s, i) && i !== s.currentPlayer); if (wrapped) {
    if (s.finalRound !== null) {
        finish(s);
        return;
    }
    s.round++;
} s.currentPlayer = i; s.phase = 'action'; }
function finishTurn(s) { if (s.finalRound === null && score(active(s)) >= targetOf(s))
    s.finalRound = s.round; s.completedTurns++; advance(s); }
// A resigning seat becomes a spectator: tokens go back to the supply, reserved cards to the bottom of their decks.
function resignSeat(s, id) { const i = s.players.findIndex(p => p.id === id), p = s.players[i], wasActive = i === s.currentPlayer; transfer(p.tokens, s.bank, { ...p.tokens }); for (const r of p.reserved)
    s.decks[card(r.cardId).level].push(r.cardId); p.reserved = []; for (const l of LEVELS)
    for (let k = 0; k < 4; k++)
        if (s.market[l][k] === null && s.decks[l].length)
            s.market[l][k] = s.decks[l].shift(); s.resigned = [...resignedIds(s), id]; if (s.players.length - s.resigned.length === 1) {
    finish(s);
    return;
} if (wasActive)
    advance(s); }
// Competition ranking (1,1,3) among remaining seats by score then fewer cards; resigned seats follow, the first to resign last.
export function standings(s) { const out = resignedIds(s); const live = s.players.filter(p => !out.includes(p.id)).sort((a, b) => score(b) - score(a) || a.purchased.length - b.purchased.length); const res = []; live.forEach((p, i) => { const q = live[i - 1]; res.push({ id: p.id, rank: i && score(q) === score(p) && q.purchased.length === p.purchased.length ? res[i - 1].rank : i + 1, resigned: false }); }); [...out].reverse().forEach(id => res.push({ id, rank: res.length + 1, resigned: true })); return res; }
function claim(s, id) { s.nobles.splice(s.nobles.indexOf(id), 1); active(s).nobles.push(id); finishTurn(s); }
function checkNobles(s) { const ids = eligibleNobles(s); if (ids.length > 1)
    s.phase = 'chooseNoble';
else if (ids.length === 1)
    claim(s, ids[0]);
else
    finishTurn(s); }
function afterPrimary(s) { if (total(active(s).tokens) > 10)
    s.phase = 'returnTokens';
else
    checkNobles(s); }
function validId(x) { return typeof x === 'string' && x.length > 0; }
function runAction(s, a) {
    const p = active(s);
    requireRule(a !== null && typeof a === 'object' && !Array.isArray(a), 'BAD_ACTION', '행동 형식이 잘못되었습니다.');
    if (s.phase === 'returnTokens') {
        requireRule(a.type === 'returnTokens', 'WRONG_PHASE', '초과 토큰을 먼저 반환해야 합니다.');
        const t = readTokens(a.tokens);
        requireRule(total(t) === total(p.tokens) - 10, 'RETURN_COUNT', '정확한 초과분을 반환해야 합니다.');
        transfer(p.tokens, s.bank, t);
        checkNobles(s);
        return;
    }
    if (s.phase === 'chooseNoble') {
        requireRule(a.type === 'chooseNoble', 'WRONG_PHASE', '귀족을 선택해야 합니다.');
        requireRule(eligibleNobles(s).includes(a.nobleId), 'NOBLE_UNAVAILABLE', '획득 가능한 귀족이 아닙니다.');
        claim(s, a.nobleId);
        return;
    }
    requireRule(s.phase === 'action', 'FINISHED', '게임이 종료되었습니다.');
    switch (a.type) {
        case 'takeDifferent': {
            const colors = a.colors;
            const n = COLORS.filter(c => s.bank[c] > 0).length;
            requireRule(Array.isArray(colors) && n > 0 && colors.length === Math.min(n, 3) && new Set(colors).size === colors.length && colors.every(c => COLORS.includes(c) && s.bank[c] > 0), 'INVALID_TAKE', '공급 가능한 서로 다른 색상을 최대 3개 가져와야 합니다.');
            const t = tokens();
            for (const c of colors)
                t[c]++;
            transfer(s.bank, p.tokens, t);
            break;
        }
        case 'takeDouble': {
            requireRule(COLORS.includes(a.color) && s.bank[a.color] >= 4, 'INVALID_DOUBLE', '같은 색 보석을 가져오려면 공급처에 4개 이상 있어야 합니다.');
            const t = tokens();
            t[a.color] = 2;
            transfer(s.bank, p.tokens, t);
            break;
        }
        case 'reserveMarket':
        case 'reserveDeck': {
            requireRule(p.reserved.length < 3, 'RESERVE_LIMIT', '예약 카드는 최대 3장입니다.');
            let id;
            if (a.type === 'reserveMarket') {
                requireRule(validId(a.cardId) && marketIds(s).includes(a.cardId), 'CARD_UNAVAILABLE', '공개 카드가 아닙니다.');
                id = a.cardId;
                removeMarket(s, id);
            }
            else {
                requireRule(LEVELS.includes(a.level) && s.decks[a.level].length > 0, 'DECK_EMPTY', '선택한 덱이 비었습니다.');
                id = s.decks[a.level].shift();
            }
            p.reserved.push({ cardId: id, source: a.type === 'reserveMarket' ? 'market' : 'deck' });
            if (s.bank.gold) {
                s.bank.gold--;
                p.tokens.gold++;
            }
            break;
        }
        case 'buy': {
            requireRule(validId(a.cardId), 'BAD_CARD', '카드 ID가 필요합니다.');
            const idx = p.reserved.findIndex(r => r.cardId === a.cardId);
            requireRule(idx >= 0 || marketIds(s).includes(a.cardId), 'CARD_UNAVAILABLE', '구매 가능한 카드가 아닙니다.');
            const cost = remainingCost(p, a.cardId);
            const t = a.payment === undefined ? defaultPayment(p, a.cardId) : readTokens(a.payment);
            requireRule(t !== null, 'CANNOT_AFFORD', '구매 비용이 부족합니다.');
            requireRule(COLORS.every(c => t[c] <= cost[c]) && COLORS.reduce((sum, c) => sum + cost[c] - t[c], 0) === t.gold, 'INVALID_PAYMENT', '할인 후 비용과 정확히 일치해야 합니다.');
            transfer(p.tokens, s.bank, t);
            if (idx >= 0)
                p.reserved.splice(idx, 1);
            else
                removeMarket(s, a.cardId);
            p.purchased.push(a.cardId);
            break;
        }
        case 'pass':
            requireRule(primaryActions(s).length === 0, 'PASS_NOT_ALLOWED', '가능한 행동이 있습니다.');
            if (s.finalRound === null && isStalemate(s))
                s.finalRound = s.round;
            break;
        default: throw new RuleError('BAD_ACTION', '알 수 없는 행동입니다.');
    }
    afterPrimary(s);
}
// The actorId must come from an authenticated server-side seat, not the request body.
export function applyCommand(state, actorId, raw) { try {
    requireRule(raw !== null && typeof raw === 'object' && !Array.isArray(raw), 'BAD_COMMAND', '요청 형식 오류');
    const cmd = raw;
    requireRule(Number.isSafeInteger(cmd.expectedVersion) && cmd.expectedVersion === state.version, 'STALE_VERSION', '최신 게임 상태가 아닙니다.');
    requireRule(state.phase !== 'finished', 'FINISHED', '게임이 종료되었습니다.');
    const a = cmd.action;
    if (a !== null && typeof a === 'object' && a.type === 'resign') {
        requireRule(state.players.some(p => p.id === actorId), 'BAD_ACTOR', '이 게임의 플레이어가 아닙니다.');
        requireRule(!resignedIds(state).includes(actorId), 'ALREADY_RESIGNED', '이미 기권했습니다.');
        const s = structuredClone(state);
        resignSeat(s, actorId);
        s.version++;
        assertInvariants(s);
        return { ok: true, state: s };
    }
    requireRule(active(state).id === actorId, 'NOT_YOUR_TURN', '현재 차례의 플레이어가 아닙니다.');
    const s = structuredClone(state);
    runAction(s, cmd.action);
    s.version++;
    assertInvariants(s);
    return { ok: true, state: s };
}
catch (e) {
    if (e instanceof RuleError)
        return { ok: false, code: e.code, message: e.message };
    throw e;
} }
// AI search only: the same rule checks as applyCommand on an already valid state, without the full invariant audit (about 2x faster per simulated move).
export function simulate(state, actorId, action) { requireRule(state.phase !== 'finished', 'FINISHED', '게임이 종료되었습니다.'); requireRule(active(state).id === actorId, 'NOT_YOUR_TURN', '현재 차례의 플레이어가 아닙니다.'); const s = structuredClone(state); runAction(s, action); s.version++; return s; }
// Replays a whole game from its first position: every move is rule-checked; one clone and one invariant audit keep it cheap
// enough for a server request (used to check a submitted Hall of Fame game).
export function replay(start, moves) { const s = structuredClone(start); for (const m of moves) {
    requireRule(s.phase !== 'finished', 'FINISHED', '게임이 종료되었습니다.');
    requireRule(m !== null && typeof m === 'object' && m.p === s.currentPlayer, 'NOT_YOUR_TURN', '차례가 맞지 않습니다.');
    runAction(s, m.a);
    s.version++;
} assertInvariants(s); return s; }
export function viewFor(s, viewerId) { return { schema: s.schema, version: s.version, target: targetOf(s), phase: s.phase, round: s.round, completedTurns: s.completedTurns, firstPlayer: s.players[s.firstPlayer].id, currentPlayer: s.phase === 'finished' ? null : active(s).id, finalRound: s.finalRound, winners: [...s.winners], resigned: [...resignedIds(s)], bank: { ...s.bank }, market: structuredClone(s.market), deckCounts: Object.fromEntries(LEVELS.map(l => [l, s.decks[l].length])), nobles: [...s.nobles], players: s.players.map(p => ({ id: p.id, name: p.name, tokens: { ...p.tokens }, purchased: [...p.purchased], reserved: p.reserved.map(r => ({ level: card(r.cardId).level, source: r.source, cardId: p.id === viewerId ? r.cardId : null })), nobles: [...p.nobles], bonuses: bonuses(p), score: score(p), resigned: resignedIds(s).includes(p.id) })), legalActions: s.phase !== 'finished' && viewerId === active(s).id ? legalActions(s) : [] }; }
// Invariants check engine output and trusted storage restores; never accept client-supplied State.
export function assertInvariants(s) {
    const fail = (m) => { throw new Error(`Invariant: ${m}`); };
    if (s.target !== undefined && !TARGETS.includes(s.target))
        fail('target');
    const n = s.players.length;
    if (s.schema !== 1 || n < 2 || n > 4 || new Set(s.players.map(p => p.id)).size !== n)
        fail('players/schema');
    if (!Number.isSafeInteger(s.version) || s.version < 0 || !Number.isInteger(s.firstPlayer) || s.firstPlayer < 0 || s.firstPlayer >= n || !Number.isInteger(s.currentPlayer) || s.currentPlayer < 0 || s.currentPlayer >= n || !Number.isInteger(s.round) || s.round < 1 || !Number.isInteger(s.completedTurns) || s.completedTurns < 0 || !['action', 'returnTokens', 'chooseNoble', 'finished'].includes(s.phase))
        fail('turn metadata');
    const pool = supply(n);
    for (const c of TOKEN_COLORS) {
        const counts = [s.bank[c], ...s.players.map(p => p.tokens[c])];
        if (counts.some(v => !Number.isSafeInteger(v) || v < 0) || counts.reduce((a, b) => a + b, 0) !== pool[c])
            fail(`token conservation ${c}`);
    }
    const ids = [];
    for (const l of LEVELS) {
        const row = s.market[l];
        if (row.length !== 4 || s.decks[l].length > 0 && row.includes(null))
            fail('market size');
        for (const id of [...s.decks[l], ...row])
            if (id !== null) {
                if (card(id).level !== l)
                    fail('wrong level');
                ids.push(id);
            }
    }
    for (const p of s.players) {
        if (p.reserved.length > 3 || p.reserved.some(r => r.source !== 'deck' && r.source !== 'market'))
            fail('reservation');
        ids.push(...p.purchased, ...p.reserved.map(r => r.cardId));
        if (total(p.tokens) > 10 && !(s.phase === 'returnTokens' && p === active(s)))
            fail('token limit');
    }
    if (ids.length !== CARDS.length || new Set(ids).size !== CARDS.length || ids.some(id => !CARDS.some(c => c.id === id)))
        fail('card conservation');
    const ns = [...s.nobles, ...s.players.flatMap(p => p.nobles)];
    if (ns.length !== n + 1 || new Set(ns).size !== ns.length || ns.some(id => !NOBLES.some(x => x.id === id)))
        fail('noble conservation');
    if (s.phase === 'returnTokens' && total(active(s).tokens) <= 10)
        fail('return phase');
    if (s.phase === 'chooseNoble' && eligibleNobles(s).length < 2)
        fail('noble phase');
    if (s.finalRound !== null && s.finalRound !== s.round)
        fail('final round');
    const out = s.resigned;
    if (out !== undefined && (!Array.isArray(out) || new Set(out).size !== out.length || out.length >= n || out.some(id => !s.players.some(p => p.id === id))))
        fail('resigned list');
    const outIds = resignedIds(s);
    for (const p of s.players)
        if (outIds.includes(p.id) && (total(p.tokens) !== 0 || p.reserved.length))
            fail('resigned seat holds tokens or reservations');
    const live = n - outIds.length;
    if (s.phase === 'finished') {
        if (s.finalRound === null && live > 1 || JSON.stringify(s.winners) !== JSON.stringify(determineWinners(s.players, outIds)) || !outIds.length && s.completedTurns !== s.round * n)
            fail('finished');
    }
    else {
        if (s.winners.length || outIds.includes(active(s).id) || !outIds.length && s.completedTurns !== (s.round - 1) * n + (s.currentPlayer - s.firstPlayer + n) % n)
            fail('turn count');
    }
}
