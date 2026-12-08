import { CARDS, COLORS, TOKEN_COLORS, LEVELS, card, noble, tokens } from './data.js';
import { viewFor, simulate, assertInvariants, bonuses, score, total, paymentOptions } from './engine.js';
// Human-like play per level, both as logistic curves:
//  blocking  P(notice an opponent's threat on a card) = 1/(1+e^-(b0 + 1.2*z)), z = threat (points, reaching the target, completing a noble, how soon they can buy it)
//  mistakes  among the best few moves, P(move i) ∝ e^(score_i / temp)  (the many-option form of the logistic curve:
//            with two moves P(runner-up) = 1/(1+e^(gap/temp))). Close calls are often confused, clear ones almost never.
// Stronger levels notice smaller threats and slip less; every level is more careful when the stakes are high.
// v6.0 third pass: the former 'normal' is now 'hard', the former 'hard' is now 'expert'; easy and normal are new, much gentler levels.
// v6.0 fourth pass: easy, normal and hard lowered a lot (wider confusion, some aimless moves); expert unchanged.
// v6.0 fifth pass: normal lowered again to sit just above the old easy (half of its moves aimless, wide confusion).
// v6.2: hard raised moderately (fewer slips and aimless moves, blocks more often), expert raised slightly (more blocking, less noise).
// v6.3: expert made very hard: it notices nearly every threat (β₀ +2) and blocks it, and searches much deeper (8 candidates x 8 deals x
// 3 rounds, trusting the look-ahead more); a little noise (T 0.5) still lets it slip now and then between close moves.
// top = how many of the best moves can be confused; eps = chance of an aimless move (any legal move).
export const PROFILE = { easy: { b0: -5, temp: 0, buy: .45, top: 0, eps: 0 }, normal: { b0: -4.5, temp: 16, buy: 0, top: 12, eps: .5 }, hard: { b0: -2, temp: 3, buy: 0, top: 5, eps: .03 }, expert: { b0: 2, temp: .5, buy: 0, top: 4, eps: 0 } };
const BLOCK_SLOPE = 1.2;
const sig = (x) => 1 / (1 + Math.exp(-x));
function profileOf(d, o, rng) { const b = PROFILE[d]; return { b0: o.b0 ?? b.b0, temp: o.temp ?? b.temp, top: o.top ?? b.top, eps: o.eps ?? b.eps, rng }; }
// Softmax pick over the top moves (sorted best first); temp 0 always takes the best.
function slip(xs, temp, rng, n = 4) { const top = xs.filter(x => Number.isFinite(x.s)).slice(0, n); if (temp <= 0 || top.length < 2)
    return xs[0]; const w = top.map(x => Math.exp((x.s - top[0].s) / temp)), t = sum(w); let r = rng() * t; for (let i = 0; i < top.length; i++) {
    r -= w[i];
    if (r <= 0)
        return top[i];
} return top[0]; }
// How dangerous it is to leave this card to the most threatening opponent: z feeds the logistic curve, m is the blocking value in move-score units.
function threat(v, enemies, id, goal) { const c = card(id); let z = 0, m = 0; for (const q of enemies) {
    const soon = distance(q, id) === 0 ? 1 : turns(q, id) <= 1 ? .55 : 0;
    if (!soon)
        continue;
    const ng = nobleGain(v, q, id) === 3 ? 1 : 0, reach = q.score + c.prestige + ng * 3 >= goal ? 1 : 0;
    const zq = soon * (c.prestige * .45 + reach * 2.2 + ng * 1.2), mq = soon * (c.prestige * .32 + reach * 2 + ng * .9);
    if (zq > z) {
        z = zq;
        m = mq;
    }
} return { z, m }; }
const sum = (a) => a.reduce((x, y) => x + y, 0);
function asPlayer(p) { return { id: p.id, name: p.name, tokens: { ...p.tokens }, purchased: [...p.purchased], nobles: [...p.nobles], reserved: p.reserved.filter(r => r.cardId !== null).map(r => ({ cardId: r.cardId, source: r.source })) }; }
function distance(p, id, t = p.tokens, b = p.bonuses) { const c = card(id), d = COLORS.map(k => Math.max(0, c.cost[k] - b[k] - t[k])); return Math.max(0, sum(d) - t.gold); }
function turns(p, id, t = p.tokens) { const c = card(id), d = COLORS.map(k => Math.max(0, c.cost[k] - p.bonuses[k] - t[k])); return Math.max(0, (sum(d) - t.gold) / 2.7, (Math.max(...d) - t.gold) / 1.65); }
function nobleGain(v, p, id) { const col = card(id).bonus; let best = 0; for (const n of v.nobles) {
    const req = noble(n).requirements;
    const d = sum(COLORS.map(k => Math.max(0, req[k] - p.bonuses[k])));
    if (req[col] > p.bonuses[col])
        best = Math.max(best, d === 1 ? 3 : 1.4 / Math.max(1, d - 1));
} return best; }
function market(v) { return LEVELS.flatMap(l => v.market[l].filter((id) => id !== null)); }
function shuffled(xs, rng) { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; }
function context(v, hard, prof) {
    const p = v.players.find(p => p.id === v.currentPlayer);
    const enemies = v.players.filter(q => q.id !== p.id && !q.resigned);
    const maxEnemy = Math.max(...enemies.map(q => q.score));
    const pressure = Math.max(p.score, maxEnemy);
    const goal = v.target ?? 15;
    const stage = Math.min(1, Math.max(0, (pressure - 3) / (goal - 4)));
    const ids = [...market(v), ...p.reserved.flatMap(r => r.cardId ? [r.cardId] : [])];
    const isLast = v.finalRound !== null;
    const value = (id) => { const c = card(id); const b = p.bonuses[c.bonus]; const demand = sum(ids.map(x => Math.max(0, card(x).cost[c.bonus] - b))) / Math.max(ids.length, 1); return c.prestige * (1.65 + stage * 1.55) + (1 - stage) * (1.7 + Math.min(1.1, demand * .3) / (1 + b * .2)) + nobleGain(v, p, id) * (hard ? 1.2 : .8); };
    const targets = ids.map(id => ({ id, val: value(id), d: turns(p, id) })).sort((a, b) => b.val / (1 + b.d) - a.val / (1 + a.d)).slice(0, 8);
    function utility(t) { let ranked = targets.map(x => x.val / (1 + turns(p, x.id, t))).sort((a, b) => b - a); return (ranked[0] ?? 0) * 1.25 + (ranked[1] ?? 0) * .32 + (ranked[2] ?? 0) * .15 + .09 * total(t) + .3 * t.gold; }
    function trim(t) { const a = { ...t }; while (total(a) > 10) {
        let best = TOKEN_COLORS.filter(k => a[k] > 0).map(k => { const b = { ...a, [k]: a[k] - 1 }; return { k, u: utility(b) }; }).sort((x, y) => y.u - x.u)[0];
        a[best.k]--;
    } return a; }
    const base = utility(p.tokens);
    const noticed = new Map();
    // Rollout policy (no profile): the fixed blocking rule. A level's own decision: each threat is noticed with its logistic probability.
    const deny = (id) => { if (!prof)
        return hard ? Math.max(0, ...enemies.map(q => distance(q, id) === 0 ? (card(id).prestige * .32 + (q.score + card(id).prestige >= goal ? 2 : 0)) : 0)) : 0; if (!noticed.has(id)) {
        const t = threat(v, enemies, id, goal);
        noticed.set(id, t.z > 0 && prof.rng() < sig(prof.b0 + BLOCK_SLOPE * t.z) ? t.m : 0);
    } return noticed.get(id); };
    function rank(a) {
        switch (a.type) {
            case 'buy': {
                const c = card(a.cardId), ng = nobleGain(v, p, a.cardId), pts = c.prestige + (ng === 3 ? 3 : 0);
                if (isLast)
                    return pts > 0 ? pts * 100 - 1 : -30;
                let cost = total({ ...tokens(), ...a.payment });
                return 2.6 + value(a.cardId) * .92 - cost * .26 + deny(a.cardId) + (p.score + pts >= goal ? 35 : 0) - (hard && pressure >= goal - 3 && pts === 0 ? 1.8 : 0);
            }
            case 'takeDifferent':
            case 'takeDouble': {
                if (isLast)
                    return -20;
                let t = { ...p.tokens };
                if (a.type === 'takeDifferent')
                    a.colors.forEach(k => t[k]++);
                else
                    t[a.color] += 2;
                t = trim(t);
                return .5 + 3.0 * (utility(t) - base) + (total(t) - total(p.tokens)) * .27;
            }
            case 'reserveMarket': {
                if (isLast)
                    return -24;
                const t = trim({ ...p.tokens, gold: p.tokens.gold + (v.bank.gold > 0 ? 1 : 0) });
                const c = card(a.cardId);
                const d = turns(p, a.cardId, t);
                return -.65 + (utility(t) - base) * 2.2 + Math.max(0, value(a.cardId) / (1 + d) - 1) * .55 + deny(a.cardId) * .7 - p.reserved.length * .95 - (v.bank.gold === 0 ? .6 : 0) + (hard && c.prestige >= 3 && d < 1.1 ? .55 : 0);
            }
            case 'reserveDeck': return isLast ? -25 : -1.3 + (v.bank.gold ? .75 : 0) - p.reserved.length * .9;
            case 'returnTokens': {
                const t = { ...p.tokens };
                for (const k of TOKEN_COLORS)
                    t[k] -= a.tokens[k] ?? 0;
                return utility(t);
            }
            case 'chooseNoble': return hard ? sum(enemies.map(q => 1 / (1 + sum(COLORS.map(k => Math.max(0, noble(a.nobleId).requirements[k] - q.bonuses[k])))))) : 0;
            case 'pass': return -100;
            case 'resign': return -1000;
        }
    }
    return { p, rank, utility, targets };
}
function ranked(v, hard, prof) { const ctx = context(v, hard, prof); return v.legalActions.map(a => ({ a, s: ctx.rank(a) })).sort((x, y) => y.s - x.s); }
function improvePayment(v, a, hard) { if (a.type !== 'buy' || !hard)
    return a; const ctx = context(v, hard), p = asPlayer(ctx.p); const opts = paymentOptions(p, a.cardId); let best = a.payment, bs = -Infinity; for (const pay of opts) {
    const t = { ...p.tokens };
    for (const k of TOKEN_COLORS)
        t[k] -= pay[k];
    const s = ctx.utility(t);
    if (s > bs) {
        bs = s;
        best = pay;
    }
} return { ...a, payment: best }; }
// Reconstruct only from the acting player's public view, never the actual hidden state.
export function sampleState(v, rng) { const known = new Set([...market(v), ...v.players.flatMap(p => [...p.purchased, ...p.reserved.flatMap(r => r.cardId ? [r.cardId] : [])])]); const pools = Object.fromEntries(LEVELS.map(l => [l, shuffled(CARDS.filter(c => c.level === l && !known.has(c.id)).map(c => c.id), rng)])); const players = v.players.map(p => ({ ...asPlayer(p), reserved: p.reserved.map(r => ({ source: r.source, cardId: r.cardId ?? pools[r.level].pop() })) })); const s = { schema: 1, version: v.version, players, bank: { ...v.bank }, decks: pools, market: structuredClone(v.market), nobles: [...v.nobles], firstPlayer: players.findIndex(p => p.id === v.firstPlayer), currentPlayer: players.findIndex(p => p.id === v.currentPlayer), round: v.round, completedTurns: v.completedTurns, phase: v.phase, finalRound: v.finalRound, winners: [...v.winners], resigned: [...v.resigned], target: v.target }; for (const l of LEVELS)
    if (pools[l].length !== v.deckCounts[l])
        throw new Error('AI hidden pool count mismatch'); assertInvariants(s); return s; }
// Engine potential: value of the best reachable cards and nobles, discounted by the turns still needed.
function potential(s, p) { const b = bonuses(p), t = p.tokens; const ids = [...LEVELS.flatMap(l => s.market[l].filter((x) => x !== null)), ...p.reserved.map(r => r.cardId)]; const vals = ids.map(id => { const c = card(id), d = COLORS.map(k => Math.max(0, c.cost[k] - b[k] - t[k])); const n = Math.max(Math.max(0, sum(d) - t.gold) / 2.7, (Math.max(...d) - t.gold) / 1.65, 0); return (c.prestige * 1.6 + .9) / (1 + n); }).sort((x, y) => y - x); let nob = 0; for (const n of s.nobles) {
    const req = noble(n).requirements;
    const miss = sum(COLORS.map(k => Math.max(0, req[k] - b[k])));
    nob = Math.max(nob, 3 / Math.pow(1 + miss, 1.3));
} return (vals[0] ?? 0) * .9 + (vals[1] ?? 0) * .45 + (vals[2] ?? 0) * .225 + nob * .55; }
// Position score after a rollout: points and material, plus own potential minus the most dangerous opponent's.
function evaluate(s, id) { const p = s.players.find(p => p.id === id); if (s.phase === 'finished')
    return s.winners.includes(id) ? (s.winners.length === 1 ? 60 : 35) : -60; const out = s.resigned ?? []; const others = s.players.filter(q => q.id !== id && !out.includes(q.id)); const max = Math.max(...others.map(score)); let threat = -Infinity, tp = 0; for (const q of others) {
    const pq = potential(s, q), x = score(q) * 2.6 + pq;
    if (x > threat) {
        threat = x;
        tp = pq;
    }
} return score(p) * 2.6 - max * 1.55 + Math.min(p.purchased.length, 12) * .65 + total(p.tokens) * .24 + p.tokens.gold * .28 - p.reserved.length * .12 + potential(s, p) - tp * .35; }
// Search size per level (lighter since the v6.0 balance patches); measured ladder 2p: normal>easy 85%, hard>normal 62%, expert>hard 68%.
// 4p (25% = equal): one hard among three normal wins 48%; one expert among three hard wins 31% (a shorter look-ahead suits 3-4 players).
// Browser (single player, on the player's own device): the full search. Server (online rooms): the lighter v6.2 search, so a room
// stays inside the free plan; online games do not count for the Hall of Fame.
export const SEARCH_PLAN = { expert: { topK: 8, samples: 8, horizon: 3, blend: .4 }, server: { topK: 4, samples: 2, horizon: 2, blend: .8 } };
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(x)));
function guard(v) { if (!v.currentPlayer || !v.legalActions.length)
    throw new Error('AI requires its own active-player view'); const p = v.players.find(p => p.id === v.currentPlayer); if (p.reserved.some(r => r.cardId === null) || v.players.some(q => q.id !== p.id && q.reserved.some(r => r.cardId !== null)))
    throw new Error('AI view privacy violation'); }
// Monte Carlo search over the top candidates: hidden cards are re-dealt from the public view for every sample (no peeking).
// Returns null when the level or the moment needs no search (easy/normal, return/noble phase, final round, single option).
export function searchStart(v, difficulty, options = {}) { guard(v); if (difficulty !== 'expert' || v.phase !== 'action' || v.finalRound !== null)
    return null; const prof = profileOf(difficulty, options, options.random ?? Math.random); const list = ranked(v, true, prof); if (list.length < 2)
    return null; const plan = SEARCH_PLAN.expert; const cands = list.slice(0, clamp(options.topK ?? plan.topK, 1, 8)); return { version: v.version, me: v.currentPlayer, v, rng: options.random ?? Math.random, prof, cands, sum: cands.map(() => 0), n: cands.map(() => 0), samples: clamp(options.samples ?? plan.samples, 1, 8), horizon: clamp(options.horizon ?? plan.horizon, 1, 4), blend: options.blend ?? plan.blend, i: 0, j: 0, base: null, x: null, stop: 0, moves: 0, steps: 0 }; }
// Runs at most `budget` simulated moves and returns true when every rollout is finished, so one decision can be split across short calls.
export function searchStep(q, budget = Infinity) {
    let used = 0;
    while (q.i < q.samples) {
        if (!q.x) {
            if (!q.base)
                q.base = sampleState(q.v, q.rng);
            q.x = simulate(q.base, q.me, q.cands[q.j].a);
            q.stop = q.x.completedTurns + q.horizon * q.x.players.length;
            q.moves = 0;
            used++;
            q.steps++;
        }
        while (q.x.phase !== 'finished' && q.x.completedTurns < q.stop && q.moves < 80) {
            if (used >= budget)
                return false;
            const who = q.x.players[q.x.currentPlayer].id;
            q.x = simulate(q.x, who, ranked(viewFor(q.x, who), true)[0].a);
            q.moves++;
            used++;
            q.steps++;
        }
        q.sum[q.j] += evaluate(q.x, q.me);
        q.n[q.j]++;
        q.x = null;
        if (++q.j === q.cands.length) {
            q.j = 0;
            q.i++;
            q.base = null;
        }
        if (used >= budget && q.i < q.samples)
            return false;
    }
    return true;
}
// Best candidate so far (rollout mean plus a share of the heuristic score); usable before the search ends.
export function searchPick(q) { const sc = q.cands.map((c, j) => ({ j, s: q.n[j] ? q.sum[j] / q.n[j] + c.s * q.blend : -Infinity })).sort((x, y) => y.s - x.s); const best = slip(sc, q.prof.temp, q.prof.rng).j; return improvePayment(q.v, q.cands[best].a, true); }
export function chooseAIAction(v, difficulty, options = {}) {
    guard(v);
    const rng = options.random ?? Math.random;
    const prof = profileOf(difficulty, options, rng);
    if (difficulty === 'easy') {
        const a = v.legalActions;
        if (v.phase === 'action') {
            const me = v.players.find(p => p.id === v.currentPlayer), enemies = v.players.filter(q => q.id !== me.id && !q.resigned);
            let top = null;
            for (const x of a)
                if (x.type === 'buy' || x.type === 'reserveMarket') {
                    const z = threat(v, enemies, x.cardId, v.target ?? 15).z + (x.type === 'buy' ? .01 : 0);
                    if (z > 0 && (!top || z > top.z))
                        top = { a: x, z };
                }
            if (top && rng() < sig(prof.b0 + BLOCK_SLOPE * top.z))
                return top.a;
        }
        const buys = a.filter(x => x.type === 'buy');
        const take = a.filter(x => x.type === 'takeDifferent' || x.type === 'takeDouble');
        const pool = buys.length && rng() < PROFILE.easy.buy ? buys : take.length && rng() < .88 ? take : a;
        return pool[Math.floor(rng() * pool.length)];
    }
    const q = searchStart(v, difficulty, { ...options, random: rng });
    if (q) {
        searchStep(q);
        return searchPick(q);
    }
    const hard = difficulty === 'expert', list = ranked(v, hard, prof);
    let pick = list[0];
    if (v.phase === 'action') {
        const real = list.filter(x => x.a.type !== 'pass');
        pick = prof.eps > 0 && real.length > 1 && rng() < prof.eps ? real[Math.floor(rng() * real.length)] : slip(list, prof.temp, rng, prof.top || 4);
    }
    return improvePayment(v, pick.a, hard);
}
