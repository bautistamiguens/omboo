/* dc-lite: motor mínimo para las páginas de OMBOO (plantillas con {{ }}, sc-if, sc-for). */
(function () {
  'use strict';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var BOOL = { controls: 1, autoplay: 1, muted: 1, loop: 1, playsinline: 1, disabled: 1, checked: 1, readonly: 1, required: 1, hidden: 1, selected: 1, multiple: 1, open: 1, novalidate: 1, allowfullscreen: 1 };
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;
  var WHOLE = /^\{\{\s*([^}]*?)\s*\}\}$/;

  function lookup(expr, scopes) {
    if (expr === 'true') return true;
    if (expr === 'false') return false;
    if (expr === 'null') return null;
    if (expr === 'undefined' || expr === '') return undefined;
    if (/^-?\d+(\.\d+)?$/.test(expr)) return parseFloat(expr);
    if (/^'.*'$|^".*"$/.test(expr)) return expr.slice(1, -1);
    var parts = expr.split('.');
    for (var i = scopes.length - 1; i >= 0; i--) {
      var s = scopes[i];
      if (s && Object.prototype.hasOwnProperty.call(s, parts[0])) {
        var v = s[parts[0]];
        for (var j = 1; j < parts.length; j++) { if (v == null) return undefined; v = v[parts[j]]; }
        return v;
      }
    }
    return undefined;
  }
  function interp(str, scopes) {
    var m = WHOLE.exec(str);
    if (m) return lookup(m[1], scopes);
    if (str.indexOf('{{') < 0) return str;
    return str.replace(HOLE, function (_, e) { var v = lookup(e, scopes); return v == null ? '' : String(v); });
  }

  // ---- template -> vnodes ----
  function build(nodes, scopes, keyBase, out, svg) {
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], key = keyBase + '.' + i;
      if (n.nodeType === 3) {
        var txt = n.nodeValue;
        if (txt.indexOf('{{') < 0) { out.push({ t: '#', k: key, v: txt }); continue; }
        var parts = txt.split(HOLE); // even: literal, odd: expr
        for (var p = 0; p < parts.length; p++) {
          if (p % 2 === 0) { if (parts[p]) out.push({ t: '#', k: key + 't' + p, v: parts[p] }); }
          else { var val = lookup(parts[p], scopes); out.push({ t: '#', k: key + 't' + p, v: val == null ? '' : String(val) }); }
        }
        continue;
      }
      if (n.nodeType !== 1) continue;
      var tag = n.localName;
      if (tag === 'sc-if') {
        if (interp(n.getAttribute('value') || '', scopes)) build(n.childNodes, scopes, key, out, svg);
        continue;
      }
      if (tag === 'sc-for') {
        var list = interp(n.getAttribute('list') || '', scopes) || [];
        var as = n.getAttribute('as') || 'item';
        for (var li = 0; li < list.length; li++) {
          var sc = {}; sc[as] = list[li]; sc.$index = li;
          build(n.childNodes, scopes.concat([sc]), key + '@' + li, out, svg);
        }
        continue;
      }
      var isSvg = svg || tag === 'svg';
      var props = {};
      for (var a = 0; a < n.attributes.length; a++) {
        var at = n.attributes[a], name = at.name;
        if (name.indexOf('hint-') === 0) continue;
        var v = interp(at.value, scopes);
        if (!isSvg && BOOL[name.toLowerCase()] && v === '') v = true;
        props[name] = v;
      }
      var kids = [];
      var src = tag === 'template' ? n.content.childNodes : n.childNodes;
      build(src, scopes, key, kids, isSvg && tag !== 'foreignObject');
      out.push({ t: n.tagName.toLowerCase() === tag ? tag : n.tagName, k: key, p: props, c: kids, svg: isSvg });
    }
    return out;
  }

  // ---- vnodes -> DOM ----
  function evtName(dom, name) {
    var e = name.slice(2).toLowerCase();
    if (e === 'change' && (dom.localName === 'input' || dom.localName === 'textarea') && dom.type !== 'checkbox' && dom.type !== 'radio') e = 'input';
    if (e === 'doubleclick') e = 'dblclick';
    return e;
  }
  function proxy(ev) { var f = this.__l && this.__l[ev.type]; if (f) f(ev); }
  function setProp(dom, name, val, old, svg) {
    if (val === old && name !== 'value') return;
    var low = name.toLowerCase();
    if (low === 'ref') { if (typeof val === 'function' && val !== old) val(dom); return; }
    if (low.indexOf('on') === 0 && (typeof val === 'function' || typeof old === 'function')) {
      var e = evtName(dom, name);
      dom.__l = dom.__l || {};
      if (!dom.__l[e]) dom.addEventListener(e, proxy);
      dom.__l[e] = typeof val === 'function' ? val : null;
      return;
    }
    if (low === 'style') { if (svg) dom.setAttribute('style', val || ''); else dom.style.cssText = val || ''; return; }
    if (low === 'classname') name = 'class';
    if (low === 'htmlfor') name = 'for';
    if (!svg && (low === 'value' || low === 'checked' || low === 'muted' || low === 'selected')) {
      var pn = low;
      var nv = low === 'value' ? (val == null ? '' : String(val)) : !!val;
      if (dom[pn] !== nv) dom[pn] = nv;
      if (low === 'muted') { if (val) dom.setAttribute('muted', ''); else dom.removeAttribute('muted'); }
      return;
    }
    // aria-pressed / aria-expanded necesitan "true" o "false" escrito, no un atributo vacío.
    if (low.indexOf('aria-') === 0 && typeof val === 'boolean') { dom.setAttribute(name, String(val)); return; }
    if (val === false || val == null) { dom.removeAttribute(name); return; }
    if (val === true) { dom.setAttribute(name, ''); return; }
    if (typeof val === 'function' || typeof val === 'object') return;
    dom.setAttribute(name, String(val));
  }
  function create(v) {
    if (v.t === '#') { var tn = document.createTextNode(v.v); tn.__v = v; return tn; }
    var dom = v.svg ? document.createElementNS(SVG_NS, v.t) : document.createElement(v.t);
    var refs = [];
    for (var k in v.p) { if (k.toLowerCase() === 'ref') { refs.push(v.p[k]); continue; } setProp(dom, k, v.p[k], undefined, v.svg); }
    for (var i = 0; i < v.c.length; i++) dom.appendChild(create(v.c[i]));
    if (v.t === 'video' && v.p.autoplay) { dom.muted = true; dom.addEventListener('canplay', function () { if (dom.autoplay && dom.paused) { var pr = dom.play(); if (pr && pr.catch) pr.catch(function () {}); } }, { once: true }); }
    dom.__v = v;
    refs.forEach(function (r) { if (typeof r === 'function') r(dom); });
    return dom;
  }
  function patch(dom, nv) {
    var ov = dom.__v;
    if (nv.t === '#') { if (dom.nodeValue !== nv.v) dom.nodeValue = nv.v; dom.__v = nv; return; }
    var k;
    for (k in ov.p) if (!(k in nv.p)) setProp(dom, k, null, ov.p[k], nv.svg);
    for (k in nv.p) setProp(dom, k, nv.p[k], ov.p[k], nv.svg);
    patchChildren(dom, nv.c);
    dom.__v = nv;
  }
  function patchChildren(parent, list) {
    var old = {}, cn = parent.childNodes, i;
    for (i = 0; i < cn.length; i++) { var c = cn[i]; if (c.__v) old[c.__v.k] = c; }
    var used = {};
    var ref = parent.firstChild;
    for (i = 0; i < list.length; i++) {
      var v = list[i], d = old[v.k];
      if (d && d.__v.t === v.t && !used[v.k]) { patch(d, v); }
      else d = create(v);
      used[v.k] = 1;
      if (d !== ref) parent.insertBefore(d, ref); else ref = ref.nextSibling;
      ref = d.nextSibling;
    }
    for (var key in old) if (!used[key] && old[key].parentNode === parent) parent.removeChild(old[key]);
  }

  // ---- component ----
  var inst = null, tpl = null, root = null, queued = false;
  function render() {
    queued = false;
    var vals = inst.renderVals ? inst.renderVals() : {};
    var vn = build(tpl.childNodes, [vals], 'r', [], false);
    patchChildren(root, vn);
  }
  function schedule() { if (!queued) { queued = true; Promise.resolve().then(render); } }

  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (u, cb) {
    var n = typeof u === 'function' ? u(this.state, this.props) : u;
    if (n) this.state = Object.assign({}, this.state, n);
    schedule();
    if (cb) Promise.resolve().then(function () { Promise.resolve().then(cb); });
  };
  DCLogic.prototype.forceUpdate = function () { schedule(); };
  window.DCLogic = DCLogic;

  window.DC = {
    mount: function (Comp) {
      tpl = document.getElementById('dc-tpl').content;
      root = document.getElementById('dc-root');
      inst = new Comp({});
      render();
      if (inst.componentDidMount) inst.componentDidMount();
      var h = location.hash;
      if (h && h.length > 1) { var el = document.getElementById(decodeURIComponent(h.slice(1))); if (el) el.scrollIntoView(); }
    }
  };
})();
