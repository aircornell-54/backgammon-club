const BG = (() => {
  const sg = c => c === 'w' ? 1 : -1;
  const opp = c => c === 'w' ? 'b' : 'w';
  function start() {
    const b = Array(24).fill(0);
    b[23] = 2; b[12] = 5; b[7] = 3; b[5] = 5;
    b[0] = -2; b[11] = -5; b[16] = -3; b[18] = -5;
    return { b, bar: { w: 0, b: 0 }, off: { w: 0, b: 0 } };
  }
  const clone = p => ({ b: p.b.slice(), bar: { ...p.bar }, off: { ...p.off } });
  const inHome = (c, i) => c === 'w' ? i <= 5 : i >= 18;
  function allHome(p, c) {
    if (p.bar[c]) return false;
    const s = sg(c);
    for (let i = 0; i < 24; i++) if (p.b[i] * s > 0 && !inHome(c, i)) return false;
    return true;
  }
  function singles(p, c, d) {
    const s = sg(c), out = [];
    if (p.bar[c] > 0) {
      const t = c === 'w' ? 24 - d : d - 1;
      if (p.b[t] * s >= -1) out.push({ from: 'bar', to: t, d });
      return out;
    }
    const home = allHome(p, c);
    for (let i = 0; i < 24; i++) {
      if (p.b[i] * s <= 0) continue;
      const t = i - s * d;
      if (t >= 0 && t <= 23) {
        if (p.b[t] * s >= -1) out.push({ from: i, to: t, d });
      } else if (home) {
        const exact = c === 'w' ? t === -1 : t === 24;
        if (exact) { out.push({ from: i, to: 'off', d }); continue; }
        let higher = false;
        if (c === 'w') { for (let j = i + 1; j <= 5; j++) if (p.b[j] > 0) higher = true; }
        else { for (let j = 18; j < i; j++) if (p.b[j] < 0) higher = true; }
        if (!higher) out.push({ from: i, to: 'off', d });
      }
    }
    return out;
  }
  function apply(p, c, m) {
    const q = clone(p), s = sg(c);
    let hit = false;
    if (m.from === 'bar') q.bar[c]--; else q.b[m.from] -= s;
    if (m.to === 'off') q.off[c]++;
    else {
      if (q.b[m.to] * s === -1) { q.b[m.to] = 0; q.bar[opp(c)]++; hit = true; }
      q.b[m.to] += s;
    }
    return { pos: q, hit };
  }
  function sequences(p, c, dice) {
    const out = [];
    const rec = (pos, rem, path) => {
      let any = false;
      const tried = new Set();
      for (let k = 0; k < rem.length; k++) {
        const d = rem[k];
        if (tried.has(d)) continue;
        tried.add(d);
        for (const m of singles(pos, c, d)) {
          any = true;
          const r = rem.slice(); r.splice(k, 1);
          rec(apply(pos, c, m).pos, r, path.concat([m]));
        }
      }
      if (!any) out.push(path);
    };
    rec(p, dice, []);
    const max = Math.max(0, ...out.map(s => s.length));
    let res = out.filter(s => s.length === max);
    if (max === 1 && dice.length === 2 && dice[0] !== dice[1]) {
      const hi = Math.max(...dice);
      if (res.some(s => s[0].d === hi)) res = res.filter(s => s[0].d === hi);
    }
    return { seqs: res, max };
  }
  function result(p, winner) {
    const l = opp(winner), sl = sg(l);
    if (p.off[l] > 0) return { kind: 'single', mult: 1 };
    let bg = p.bar[l] > 0;
    for (let i = 0; i < 24; i++) if (p.b[i] * sl > 0 && inHome(winner, i)) bg = true;
    return bg ? { kind: 'backgammon', mult: 3 } : { kind: 'gammon', mult: 2 };
  }
  function pips(p, c) {
    const s = sg(c);
    let n = p.bar[c] * 25;
    for (let i = 0; i < 24; i++) if (p.b[i] * s > 0) n += p.b[i] * s * (c === 'w' ? i + 1 : 24 - i);
    return n;
  }
  return { start, singles, apply, sequences, result, pips, opp, sg, allHome };
})();
if (typeof module !== 'undefined') module.exports = BG;
