// Avaliador mínimo de Makefile (subconjunto do GNU make) — só para ler as listas de
// fontes (SOURCES_C, SOURCES_CXX, INCFLAGS...) dos Makefile.common dos cores libretro,
// já que o Windows aqui não tem `make`. Não executa receitas nem regras.
import fs from 'node:fs';
import path from 'node:path';

export function evalMakefile(file, initVars = {}, opts = {}) {
  const vars = new Map(Object.entries(initVars).map(([k, v]) => [k, { v: String(v), simple: true }]));
  const baseDir = opts.cwd || path.dirname(file);

  const get = (name) => {
    const e = vars.get(name);
    if (!e) return process.env[name] && opts.useEnv ? process.env[name] : '';
    return e.simple ? e.v : expand(e.v);
  };

  function splitArgs(s) { // divide por vírgulas no nível 0 de parênteses
    const out = []; let depth = 0, cur = '';
    for (const c of s) {
      if (c === '(' || c === '{') depth++;
      if (c === ')' || c === '}') depth--;
      if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur); return out;
  }
  const words = (s) => s.split(/\s+/).filter(Boolean);
  const pat = (p) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace('%', '(.*)') + '$');

  function wildcard(globs) {
    const res = [];
    for (const g of words(globs)) {
      const abs = path.isAbsolute(g) ? g : path.join(baseDir, g);
      const dir = path.dirname(abs), base = path.basename(abs);
      if (!/[*?]/.test(base)) { if (fs.existsSync(abs)) res.push(g); continue; }
      if (!fs.existsSync(dir)) continue;
      const re = new RegExp('^' + base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
      for (const f of fs.readdirSync(dir).sort()) if (re.test(f)) res.push(path.join(path.dirname(g), f).replace(/\\/g, '/'));
    }
    return res.join(' ');
  }

  function func(name, argStr) {
    const a = () => splitArgs(argStr);
    switch (name) {
      case 'wildcard': return wildcard(expand(argStr));
      case 'foreach': {
        const [v, list, body] = a(); const vn = expand(v).trim(); const save = vars.get(vn);
        const out = words(expand(list)).map(w => { vars.set(vn, { v: w, simple: true }); return expand(body); });
        if (save) vars.set(vn, save); else vars.delete(vn);
        return out.join(' ');
      }
      case 'findstring': { const [x, y] = a().map(expand); return y.includes(x) ? x : ''; }
      case 'filter': { const [p, t] = a().map(expand); const ps = words(p).map(pat); return words(t).filter(w => ps.some(r => r.test(w))).join(' '); }
      case 'filter-out': { const [p, t] = a().map(expand); const ps = words(p).map(pat); return words(t).filter(w => !ps.some(r => r.test(w))).join(' '); }
      case 'patsubst': { const [p, r, t] = a().map(expand); const re = pat(p.trim()); return words(t).map(w => { const m = w.match(re); return m ? r.trim().replace('%', m[1] ?? '') : w; }).join(' '); }
      case 'subst': { const [f, r, t] = a().map(expand); return t.split(f).join(r); }
      case 'addprefix': { const [p, t] = a().map(expand); return words(t).map(w => p.trim() + w).join(' '); }
      case 'addsuffix': { const [p, t] = a().map(expand); return words(t).map(w => w + p.trim()).join(' '); }
      case 'strip': return words(expand(argStr)).join(' ');
      case 'sort': return [...new Set(words(expand(argStr)))].sort().join(' ');
      case 'notdir': return words(expand(argStr)).map(w => path.basename(w)).join(' ');
      case 'dir': return words(expand(argStr)).map(w => path.dirname(w) + '/').join(' ');
      case 'basename': return words(expand(argStr)).map(w => w.replace(/\.[^./]*$/, '')).join(' ');
      case 'suffix': return words(expand(argStr)).map(w => (w.match(/\.[^./]*$/) || [''])[0]).join(' ');
      case 'if': { const [c, t, e] = a(); return expand(c).trim() ? expand(t) : expand(e ?? ''); }
      case 'or': { for (const x of a()) { const v = expand(x).trim(); if (v) return v; } return ''; }
      case 'and': { let v = ''; for (const x of a()) { v = expand(x).trim(); if (!v) return ''; } return v; }
      case 'word': { const [n, t] = a().map(expand); return words(t)[+n - 1] || ''; }
      case 'words': return String(words(expand(argStr)).length);
      case 'firstword': return words(expand(argStr))[0] || '';
      case 'shell': return opts.shell ? opts.shell(expand(argStr)) : '';
      case 'info': case 'warning': return '';
      case 'error': throw new Error('make $(error): ' + expand(argStr));
      case 'abspath': case 'realpath': return words(expand(argStr)).map(w => path.resolve(baseDir, w).replace(/\\/g, '/')).join(' ');
      case 'lastword': { const w = words(expand(argStr)); return w[w.length - 1] || ''; }
      case 'call': { const [fn, ...args] = a(); const save = []; args.forEach((x, i) => { save.push(vars.get(String(i + 1))); vars.set(String(i + 1), { v: expand(x), simple: true }); }); const r = get(expand(fn).trim()); args.forEach((_, i) => { if (save[i]) vars.set(String(i + 1), save[i]); else vars.delete(String(i + 1)); }); return r; }
      case 'eval': return '';
      case 'origin': return vars.has(expand(argStr).trim()) ? 'file' : 'undefined';
      case 'value': { const e = vars.get(expand(argStr).trim()); return e ? e.v : ''; }
      default: return null;
    }
  }

  function expand(s) {
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c !== '$') { out += c; continue; }
      const n = s[i + 1];
      if (n === '$') { out += '$'; i++; continue; }
      if (n === '(' || n === '{') {
        const close = n === '(' ? ')' : '}';
        let depth = 1, j = i + 2;
        for (; j < s.length && depth; j++) { if (s[j] === n) depth++; else if (s[j] === close) depth--; }
        const inner = s.slice(i + 2, j - 1); i = j - 1;
        const m = inner.match(/^([a-z-]+)\s+([\s\S]*)$/);
        if (m) { const r = func(m[1], m[2]); if (r !== null) { out += r; continue; } }
        const sub = inner.match(/^([^:]+):([^=]*)=(.*)$/); // $(VAR:.c=.o)
        if (sub) { const val = get(expand(sub[1])); out += words(val).map(w => w.endsWith(sub[2]) ? w.slice(0, -sub[2].length) + sub[3] : w).join(' '); continue; }
        out += get(expand(inner).trim());
        continue;
      }
      if (n) { out += get(n); i++; }
    }
    return out;
  }

  function cond(line) {
    let m;
    if ((m = line.match(/^(ifeq|ifneq)\s*(.*)$/))) {
      const rest = m[2].trim(); let x, y;
      if (rest.startsWith('(')) { const inner = rest.slice(1, rest.lastIndexOf(')')); [x, y] = splitArgs(inner); }
      else { const q = rest.match(/^(["'])(.*?)\1\s+(["'])(.*?)\3/); x = q ? q[2] : ''; y = q ? q[4] : ''; }
      const eq = expand(x ?? '').trim() === expand(y ?? '').trim();
      return m[1] === 'ifeq' ? eq : !eq;
    }
    if ((m = line.match(/^(ifdef|ifndef)\s+(.*)$/))) { const d = get(expand(m[2]).trim()).length > 0; return m[1] === 'ifdef' ? d : !d; }
    throw new Error('condicional não entendido: ' + line);
  }

  function run(fileToRead) {
    const raw = fs.readFileSync(fileToRead, 'utf8').replace(/\r/g, '').replace(/\\\n[ \t]*/g, ' ').split('\n');
    // pilha: {active, taken, parentActive}
    const stack = [];
    const active = () => stack.every(s => s.active);
    let inRecipe = false;
    for (let line of raw) {
      if (line.startsWith('\t') && inRecipe) continue;
      const hash = line.search(/(^|[^\\])#/); if (hash >= 0) line = line.slice(0, hash + (line[hash] === '#' ? 0 : 1));
      const t = line.trim();
      if (!t) continue;
      if (/^(ifeq|ifneq|ifdef|ifndef)\b/.test(t)) { const parent = active(); const r = parent && cond(t); stack.push({ active: r, taken: r, parent }); continue; }
      if (/^else\b/.test(t)) {
        const top = stack[stack.length - 1]; const rest = t.slice(4).trim();
        if (top.taken || !top.parent) { top.active = false; continue; }
        if (rest) { const r = cond(rest); top.active = r; top.taken = r; } else { top.active = true; top.taken = true; }
        continue;
      }
      if (/^endif\b/.test(t)) { stack.pop(); continue; }
      if (!active()) continue;
      let m;
      if ((m = t.match(/^-?(include|sinclude)\s+(.*)$/))) {
        for (const f of words(expand(m[2]))) { const p = path.isAbsolute(f) ? f : path.join(baseDir, f); if (fs.existsSync(p)) run(p); }
        continue;
      }
      if ((m = t.match(/^(?:override\s+|export\s+)?([A-Za-z0-9_.\-]+)\s*(:{1,2}=|\+=|\?=|=)\s*(.*)$/))) {
        inRecipe = false;
        const [, name, op, val] = m;
        if (opts.locked && opts.locked.includes(name)) continue;
        if (op === '=') vars.set(name, { v: val, simple: false });
        else if (op === ':=' || op === '::=') vars.set(name, { v: expand(val), simple: true });
        else if (op === '?=') { if (!vars.has(name)) vars.set(name, { v: val, simple: false }); }
        else { const e = vars.get(name); if (!e) vars.set(name, { v: val, simple: false }); else if (e.simple) e.v = (e.v + ' ' + expand(val)).trim(); else e.v = (e.v + ' ' + val).trim(); }
        continue;
      }
      if (/^[^\t].*:/.test(line)) { inRecipe = true; continue; } // regra: ignora
    }
  }

  run(file);
  return { get, expand, vars };
}
