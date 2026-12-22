/*
 * Moving parts of a shared game: gravity, collisions, welds, hinges, sliders, ropes, springs, the classic body movers and
 * walking characters. Runs next to the scripts, on the room's host, with Rapier (WebAssembly, Apache 2.0).
 * It listens to what the scripts change (the same messages the page gets) plus the "phys" messages of js/lua-sync.js.
 * Parts joined rigidly are one body; there is no limit of how many bodies a game has. What lies still costs almost nothing.
 */
(function (root) {
  'use strict';
  /* small vectors [x, y, z] and turns [x, y, z, w] */
  function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mulQ(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
  function conj(q) { return [-q[0], -q[1], -q[2], q[3]]; }
  function turn(q, v) { var x = q[0], y = q[1], z = q[2], w = q[3], a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function qOf(r) { // rotation (row by row) -> turn
    var t = r[0] + r[4] + r[8], s, q;
    if (t > 0) { s = Math.sqrt(t + 1) * 2; q = [(r[7] - r[5]) / s, (r[2] - r[6]) / s, (r[3] - r[1]) / s, s / 4]; }
    else if (r[0] > r[4] && r[0] > r[8]) { s = Math.sqrt(1 + r[0] - r[4] - r[8]) * 2; q = [s / 4, (r[1] + r[3]) / s, (r[2] + r[6]) / s, (r[7] - r[5]) / s]; }
    else if (r[4] > r[8]) { s = Math.sqrt(1 + r[4] - r[0] - r[8]) * 2; q = [(r[1] + r[3]) / s, s / 4, (r[5] + r[7]) / s, (r[2] - r[6]) / s]; }
    else { s = Math.sqrt(1 + r[8] - r[0] - r[4]) * 2; q = [(r[2] + r[6]) / s, (r[5] + r[7]) / s, s / 4, (r[3] - r[1]) / s]; }
    var l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }
  // places: { p, q }
  function F(a) { return { p: [a[0], a[1], a[2]], q: qOf(a.slice(3)) }; }
  function mul(a, b) { return { p: add3(turn(a.q, b.p), a.p), q: mulQ(a.q, b.q) }; }
  function inv(a) { var q = conj(a.q); return { p: turn(q, [-a.p[0], -a.p[1], -a.p[2]]), q: q }; }
  function V(a) { return { x: a[0], y: a[1], z: a[2] }; }
  function Qn(a) { return { x: a[0], y: a[1], z: a[2], w: a[3] }; }
  function A(v) { return [v.x, v.y, v.z]; }

  function create(engine) {
    var R = engine || null, parts = new Map(), joints = new Map(), movers = new Map(), npcs = new Map(), bodies = new Set(), owner = new Map(), posts = new Map(), cons = [], floor = [], skin = null, glued = new Map(), fresh = new Set();
    var world = null, events = null, on = null, dirty = false, moves = new Map(), hits = [], hitAt = {}, reached = [], clock = 0, acc = 0, people = {}, gravity = 196.2, slow = 0;
    function begin() {
      if (world || !R || on === null) return;
      gravity = on; world = new R.World({ x: 0, y: -gravity, z: 0 }); world.integrationParameters.lengthUnit = 1; world.integrationParameters.contact_natural_frequency = 90; world.numSolverIterations = 6; events = new R.EventQueue(false);
      parts.set(-1, { id: -1, shape: 'none', ghost: true, loose: false, sf: null, p: [0, 0, 0], q: [0, 0, 0, 1], s: [.01, .01, .01] }); // the world itself, for what is welded to the terrain
      if (skin && skin.I.length) world.createCollider(R.ColliderDesc.trimesh(skin.P, skin.I, R.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(.6)); // one shape: thousands of still boxes would cost time in every step
      parts.forEach(function (p) { if (!p.loose) still(p); }); dirty = true;
    }
    /* ---- parts ---- */
    function set(p, o) {
      p.p = [o.x + o.w / 2, o.y + o.h / 2, o.z + o.d / 2]; p.q = o.r ? qOf(o.r) : [0, 0, 0, 1];
      var s = o.s || [o.w, o.h, o.d]; s = [s[0], s[1], s[2]]; var same = p.s && Math.abs(p.s[0] - s[0]) + Math.abs(p.s[1] - s[1]) + Math.abs(p.s[2] - s[2]) < 1e-4; p.s = s; return same;
    }
    function add(o) { var p = { id: o.id, shape: o.shape, ghost: !!o.noCollide, loose: !!o.loose, sf: o.sf || null }; set(p, o); parts.set(o.id, p); fresh.add(o.id); if (o.loose) dirty = true; else if (world) still(p); }
    function descOf(p) {
      var s = p.s, d, C = R.ColliderDesc;
      if (p.shape === 'ball') d = C.ball(Math.min(s[0], s[1], s[2]) / 2);
      else if (p.shape === 'cyl') { d = C.cylinder(s[0] / 2, Math.min(s[1], s[2]) / 2); d.lie = [0, 0, Math.SQRT1_2, Math.SQRT1_2]; }
      else if (p.shape === 'wedge' || p.shape === 'cwedge') { var x = s[0] / 2, y = s[1] / 2, z = s[2] / 2; d = C.convexHull(new Float32Array(p.shape === 'wedge' ? [-x, -y, -z, x, -y, -z, x, -y, z, -x, -y, z, x, y, z, -x, y, z] : [-x, -y, -z, x, -y, -z, x, -y, z, -x, -y, z, x, y, -z])); }
      if (!d) d = C.cuboid(s[0] / 2, s[1] / 2, s[2] / 2);
      d.setFriction(.5).setRestitution(.05).setDensity(.7).setSensor(p.ghost); return d;
    }
    function put(p, pos, q, body) { // a collider for a part, on a body or by itself
      var d = descOf(p), r = d.lie ? mulQ(q, d.lie) : q; d.setTranslation(pos[0], pos[1], pos[2]).setRotation(Qn(r));
      if (body) d.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS).setActiveCollisionTypes(R.ActiveCollisionTypes.DEFAULT); p.lie = d.lie || null;
      var c = world.createCollider(d, body || undefined); owner.set(c.handle, p.id); p.c = c; return c;
    }
    function off(p) { if (p.c) { owner.delete(p.c.handle); world.removeCollider(p.c, true); p.c = null; } }
    function still(p) { if (!world || p.c || p.id < 0) return; put(p, p.p, p.q, null); }
    function follow(p) { if (!p.c || p.body) return; var post = posts.get(p.id); if (!post) { p.c.setTranslation(V(p.p)); p.c.setRotation(Qn(p.lie ? mulQ(p.q, p.lie) : p.q)); } else { post.setTranslation(V(p.p), true); post.setRotation(Qn(mulQ(p.q, conj(p.postQ))), true); } }
    /* ---- surfaces: parts put against each other stick by glue, welds, or studs in inlets, as in classic Roblox ---- */
    var AXIS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
    function sticks(a, b) { if (a > 5 || b > 5) return false; if (a === 1 || a === 2 || b === 1 || b === 2) return true; return (a === 3 && b === 4) || (a === 4 && b === 3) || (a === 5 && b >= 3) || (b === 5 && a >= 3); }
    function reach(p, t) { var e = 0; for (var i = 0; i < 3; i++) e += Math.abs(dot(turn(p.q, AXIS[i]), t)) * p.s[i] / 2; return e; }
    function glue() {
      var list = []; fresh.forEach(function (id) { var p = parts.get(id); if (p && p.shape !== 'ball') list.push(p); }); fresh.clear(); if (!list.some(function (p) { return p.sf; })) return;
      var cells = new Map(), C = 12, big = [], turnN = new Map(list.map(function (p, i) { return [p, i]; }));
      function box(p) { var e = AXIS.slice(0, 3).map(function (t) { return reach(p, t) + .1; }); return [p.p[0] - e[0], p.p[1] - e[1], p.p[2] - e[2], p.p[0] + e[0], p.p[1] + e[1], p.p[2] + e[2]]; }
      function over(b, f) { for (var x = Math.floor(b[0] / C); x <= Math.floor(b[3] / C); x++) for (var y = Math.floor(b[1] / C); y <= Math.floor(b[4] / C); y++) for (var z = Math.floor(b[2] / C); z <= Math.floor(b[5] / C); z++) f(x + ',' + y + ',' + z); }
      parts.forEach(function (p) { if (p.shape === 'ball' || p.shape === 'mesh' || p.id < 0) return; p.bb = box(p); if ((p.bb[3] - p.bb[0]) * (p.bb[4] - p.bb[1]) * (p.bb[5] - p.bb[2]) > 4e5) { big.push(p); return; } over(p.bb, function (k) { var l = cells.get(k); if (!l) cells.set(k, l = []); l.push(p); }); });
      list.forEach(function (p) {
        if (p.shape === 'mesh') return; var seen = new Set([p]), near = big.slice(); if (big.indexOf(p) >= 0) return; over(p.bb, function (k) { (cells.get(k) || []).forEach(function (q) { if (!seen.has(q)) { seen.add(q); near.push(q); } }); });
        near.forEach(function (q) {
          if ((!p.loose && !q.loose) || (!p.sf && !q.sf) || (turnN.has(q) && turnN.get(q) < turnN.get(p)) || p.bb[0] > q.bb[3] || p.bb[3] < q.bb[0] || p.bb[1] > q.bb[4] || p.bb[4] < q.bb[1] || p.bb[2] > q.bb[5] || p.bb[5] < q.bb[2]) return;
          for (var f = 0; f < 6; f++) {
            var a = p.sf ? +p.sf[f] : 0, n = turn(p.q, AXIS[f]), m = turn(conj(q.q), [-n[0], -n[1], -n[2]]), g = -1; for (var i = 0; i < 6; i++) if (dot(m, AXIS[i]) > .999) g = i; if (g < 0) continue; var b = q.sf ? +q.sf[g] : 0; var turns = a > 5 || b > 5; if (!turns && !sticks(a, b)) continue;
            var d = sub3(q.p, p.p); if (Math.abs(dot(d, n) - p.s[f % 3] / 2 - q.s[g % 3] / 2) > .09) continue;
            var t1 = turn(p.q, AXIS[(f + 1) % 3]), t2 = turn(p.q, AXIS[(f + 2) % 3]); if (Math.abs(dot(d, t1)) > p.s[(f + 1) % 3] / 2 + reach(q, t1) - .05 || Math.abs(dot(d, t2)) > p.s[(f + 2) % 3] / 2 + reach(q, t2) - .05) continue;
            if (turns) { // a wheel on a hinge or motor surface: it turns around the middle of that face
              var ow = a > 5 ? p : q, nn = a > 5 ? n : [-n[0], -n[1], -n[2]], ci = add3(ow.p, [nn[0] * ow.s[(a > 5 ? f : g) % 3] / 2, nn[1] * ow.s[(a > 5 ? f : g) % 3] / 2, nn[2] * ow.s[(a > 5 ? f : g) % 3] / 2]), hw = 1 + n[2], qz = hw < 1e-4 ? [1, 0, 0, 0] : (function () { var l = Math.hypot(-n[1], n[0], hw); return [-n[1] / l, n[0] / l, 0, hw / l]; })(), W = { p: ci, q: qz };
              joints.set('h' + p.id + ':' + q.id, { id: 'h', c: 'Rotate', auto: 1, a: p.id, b: q.id, F0: mul(inv(p), W), F1: mul(inv(q), W) }); break;
            }
            glued.set(p.id < q.id ? p.id + ':' + q.id : q.id + ':' + p.id, { a: p.id, b: q.id, rel: mul(inv(p), q) }); break;
          }
        });
      });
    }
    function unglue(set) { var some = false; glued.forEach(function (j, k) { if (set.has(j.a) || set.has(j.b)) { glued.delete(k); some = true; } }); joints.forEach(function (j, k) { if (j.auto && (set.has(j.a) || set.has(j.b))) { joints.delete(k); some = true; } }); if (some) dirty = true; }
    /* ---- which parts move together ---- */
    function rebuild() {
      dirty = false; if (hand) { hand = false; glued.forEach(function (j, k) { var a = parts.get(j.a), b = parts.get(j.b); if (!a || !b || (!a.hand && !b.hand)) return; var n = mul(inv(a), b); if (Math.hypot(n.p[0] - j.rel.p[0], n.p[1] - j.rel.p[1], n.p[2] - j.rel.p[2]) > .06) { glued.delete(k); fresh.add(j.a); fresh.add(j.b); } }); parts.forEach(function (p) { p.hand = false; }); }
      glue(); var up = new Map(), links = new Map();
      function top(x) { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; }
      function link(a, b, rel) { if (!links.has(a)) links.set(a, []); links.get(a).push([b, rel]); }
      joints.forEach(function (j) {
        if (!j.rigid) return; var a = parts.get(j.a), b = parts.get(j.b); if (!a || !b || (!a.loose && !b.loose)) return;
        [j.a, j.b].forEach(function (x) { if (!up.has(x)) up.set(x, x); }); up.set(top(j.a), top(j.b));
        var rel = mul(F(j.f0), inv(F(j.f1))); link(j.a, j.b, rel); link(j.b, j.a, inv(rel));
      });
      glued.forEach(function (j, k) { var a = parts.get(j.a), b = parts.get(j.b); if (!a || !b) { glued.delete(k); return; } if (!a.loose && !b.loose) return; [j.a, j.b].forEach(function (x) { if (!up.has(x)) up.set(x, x); }); up.set(top(j.a), top(j.b)); link(j.a, j.b, j.rel); link(j.b, j.a, inv(j.rel)); });
      parts.forEach(function (p) { p.anchor = null; p.tied = null; if (p.loose && !up.has(p.id)) up.set(p.id, p.id); });
      var groups = new Map(); up.forEach(function (_, id) { var r = top(id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(id); });
      var keep = new Set();
      groups.forEach(function (ids) {
        var fixed = ids.filter(function (id) { return !parts.get(id).loose; });
        // put every part where its weld says, starting from an anchored part (or the biggest one)
        var first = fixed[0] || ids.reduce(function (a, b) { var x = parts.get(a).s, y = parts.get(b).s; return y[0] * y[1] * y[2] > x[0] * x[1] * x[2] ? b : a; });
        var seen = new Set([first]), line = [first];
        while (line.length) { var at = line.shift(); (links.get(at) || []).forEach(function (l) { if (seen.has(l[0])) return; seen.add(l[0]); line.push(l[0]); var o = parts.get(l[0]); if (!o.loose) return; var w = mul(parts.get(at), l[1]);
          if (Math.hypot(w.p[0] - o.p[0], w.p[1] - o.p[1], w.p[2] - o.p[2]) > .01 || Math.abs(w.q[0] * o.q[0] + w.q[1] * o.q[1] + w.q[2] * o.q[2] + w.q[3] * o.q[3]) < .9999) { o.p = w.p; o.q = w.q; o.moved = true; report(o, null); } }); }
        if (fixed.length) { var A0 = parts.get(first); A0.tied = []; ids.forEach(function (id) { var p = parts.get(id); if (p.body) drop(p.body); if (p.loose) { p.anchor = first; p.rel = mul(inv(A0), p); A0.tied.push(id); if (p.c) follow(p); else still(p); } p.moved = false; }); return; }
        ids.sort(function (a, b) { return a - b; });
        var key = ids.map(function (id) { var p = parts.get(id); return id + (p.ghost ? 'g' : '') + (p.shape || '') + p.s.join('x'); }).join('|');
        var old = parts.get(ids[0]).body; if (old && old.key === key && !ids.some(function (id) { return parts.get(id).moved; })) { keep.add(old); return; }
        var vel = old ? old.b.linvel() : null, spin = old ? old.b.angvel() : null;
        ids.forEach(function (id) { var p = parts.get(id); if (p.body) drop(p.body); off(p); p.moved = false; });
        var o = parts.get(first), d = R.RigidBodyDesc.dynamic().setTranslation(o.p[0], o.p[1], o.p[2]).setSoftCcdPrediction(3).setLinearDamping(.02).setAngularDamping(.12), B = { key: key };
        B.b = world.createRigidBody(d); B.members = ids.map(function (id) { var p = parts.get(id), at = sub3(p.p, o.p); put(p, at, p.q, B.b); p.body = B; return { id: id, off: at, q: p.q }; }); B.first = B.members[0];
        if (vel) { B.b.setLinvel(vel, true); B.b.setAngvel(spin, true); }
        ids.forEach(function (id) { var p = parts.get(id); if (p.v0) { B.b.setLinvel(V(p.v0), true); p.v0 = null; } if (p.w0) { B.b.setAngvel(V(p.w0), true); p.w0 = null; } });
        bodies.add(B); keep.add(B); B.b.userData = B;
      });
      bodies.forEach(function (B) { if (!keep.has(B)) { var ids = B.members.map(function (m) { return m.id; }); drop(B); ids.forEach(function (id) { var p = parts.get(id); if (p && !p.loose) still(p); }); } });
      parts.forEach(function (p) { if (!p.c && !p.loose) still(p); });
      npcs.forEach(function (n) { var p = parts.get(n.a), B = p && p.body; if (B && B.npc !== n) { B.npc = n; B.b.lockRotations(true, true); var m0 = member(B, n.a), up = turn(m0.q, [0, 1, 0]), hip = n.hip > 1 ? n.hip : 3, rad = Math.min(1, hip / 2.1); B.legs = world.createCollider(R.ColliderDesc.capsule(Math.max(.02, (hip - rad * 2) / 2), rad).setTranslation(m0.off[0] - up[0] * hip / 2, m0.off[1] - up[1] * hip / 2, m0.off[2] - up[2] * hip / 2).setRotation(Qn(m0.q)).setFriction(0).setDensity(.01), B.b); } });
      join();
    }
    function drop(B) { B.members.forEach(function (m) { var p = parts.get(m.id); if (p && p.body === B) { owner.delete(p.c.handle); p.c = null; p.body = null; } }); world.removeRigidBody(B.b); bodies.delete(B); }
    // a joint needs a body on both sides: what stays put gets one without a shape
    function side(id, f) {
      var p = parts.get(id); if (!p) return null; if (p.body) { var m = p.body.members.filter(function (x) { return x.id === id; })[0]; return { b: p.body.b, f: mul({ p: m.off, q: m.q }, f), mass: p.body.b.mass() }; }
      var b = posts.get(id); if (!b) { b = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(p.p[0], p.p[1], p.p[2])); posts.set(id, b); p.postQ = p.q; off(p); put(p, [0, 0, 0], p.q, b); } return { b: b, f: { p: turn(p.postQ, f.p), q: mulQ(p.postQ, f.q) }, mass: 0 };
    }
    function join() {
      cons.forEach(function (c) { try { world.removeImpulseJoint(c, true); } catch (e) { /* went with its body */ } }); cons = []; posts.forEach(function (b, id) { var p = parts.get(id); if (p && !p.body) { if (p.c) owner.delete(p.c.handle); p.c = null; } world.removeRigidBody(b); posts.delete(id); if (p && !p.body) still(p); }); var J = R.JointData, D = Math.PI / 180;
      joints.forEach(function (j) {
        if (j.rigid) return; var a = side(j.a, j.F0 || F(j.f0)), b = side(j.b, j.F1 || F(j.f1)); if (!a || !b || a.b.handle === b.b.handle || (!a.mass && !b.mass)) return;
        function make(d) { var c = world.createImpulseJoint(d, a.b, b.b, true); c.setContactsEnabled(false); cons.push(c); return c; }
        var pa = V(a.f.p), pb = V(b.f.p), m = Math.max(a.mass, b.mass);
        if (j.c === 'RopeConstraint') make(J.rope(j.len, pa, pb));
        else if (j.c === 'RodConstraint') make(J.spring(j.len, m * 6000, m * 150, pa, pb));
        else if (j.c === 'SpringConstraint') make(J.spring(j.len, j.stiff, j.damp, pa, pb));
        else if (j.c === 'BallSocketConstraint') make(J.spherical(pa, pb));
        else {
          var ax = /^Rotate/.test(j.c) ? [0, 0, 1] : [1, 0, 0], xa = turn(a.f.q, ax), xb = turn(b.f.q, ax), ra = A4(a.b.rotation()), rb = A4(b.b.rotation()), wa = turn(ra, xa), wb = turn(rb, xb), slide = j.c === 'PrismaticConstraint' || j.c === 'CylindricalConstraint', c;
          var straight = Math.abs(ra[3]) > .9999 && Math.abs(rb[3]) > .9999 && dot(wa, wb) > .999;
          if (slide) { c = make(J.prismatic(pa, pb, V(xa))); if (j.lim) c.setLimits(j.lo, j.hi); if (j.motor === 'Motor') c.configureMotorVelocity(j.vel, 300); else if (j.motor === 'Servo') c.configureMotorPosition(j.target, 200, 40); return; }
          if (!straight) { // axes that do not line up yet: two ball joints along the axis pull them together
            make(J.spherical(V(add3(a.f.p, xa)), V(add3(b.f.p, xb)))); make(J.spherical(V(sub3(a.f.p, xa)), V(sub3(b.f.p, xb)))); if (j.vel && j.motor !== 'Servo' && (j.torque > 0 || /^Rotate[PV]/.test(j.c))) spins.push({ a: a, b: b, x: xa, v: j.vel }); return;
          }
          c = make(J.revolute(pa, pb, V(xa))); var u = turn(a.f.q, [0, 1, 0]), w = turn(b.f.q, [0, 1, 0]), now = Math.atan2(dot(cross(u, w), xa), dot(u, w));
          if (j.lim) c.setLimits(j.lo * D - now, j.hi * D - now);
          if ((j.motor === 'Motor' && j.torque > 0) || (/^Rotate[PV]/.test(j.c) && j.vel)) c.configureMotorVelocity(j.vel, 300); else if (j.motor === 'Servo' && j.stop > 0) c.configureMotorPosition(j.target * D - now, 200, 40);
        }
      });
    }
    var spins = [], forced = [], busy = 0, hand = false;
    function A4(q) { return [q.x, q.y, q.z, q.w]; }
    /* ---- forces the scripts ask for ---- */
    function turnTo(b, q, rate, cap) { var d = mulQ(q, conj(A4(b.rotation()))); if (d[3] < 0) d = [-d[0], -d[1], -d[2], -d[3]]; var s = Math.hypot(d[0], d[1], d[2]); if (s < 1e-5) { b.setAngvel({ x: 0, y: 0, z: 0 }, true); return; } var w = Math.min(cap, 2 * Math.atan2(s, d[3]) * rate) / s; b.setAngvel({ x: d[0] * w, y: d[1] * w, z: d[2] * w }, true); }
    function push(dt) {
      movers.forEach(function (m) {
        var p = parts.get(m.a), B = p && p.body; if (!B) return; var b = B.b, mass = b.mass(), mx = typeof m.max === 'number' ? [m.max, m.max, m.max] : m.max || [0, 0, 0], v = m.v, c = m.c;
        function reach(want) { var now = A(b.linvel()), J = [0, 0, 0]; for (var i = 0; i < 3; i++) if (mx[i] > 0) J[i] = Math.max(-mx[i], Math.min(mx[i], mass * ((want[i] - now[i]) / dt + (i === 1 ? gravity : 0)))); b.addForce(V(J), true); forced.push(b); }
        if (c === 'BodyVelocity' || c === 'LinearVelocity') reach(v);
        else if (c === 'BodyPosition' || c === 'AlignPosition') { var at = place(B, m.a).p, k = c === 'AlignPosition' ? Math.min(30, m.P || 10) : 8; reach(sub3(v, at).map(function (x) { return Math.max(-250, Math.min(250, x * k)); })); }
        else if (c === 'BodyGyro' || c === 'AlignOrientation') { if (m.g && Math.max(mx[0], mx[1], mx[2]) > 0) turnTo(b, mulQ(F(m.g).q, conj(member(B, m.a).q)), 10, 12); }
        else if (c === 'BodyAngularVelocity' || c === 'AngularVelocity') b.setAngvel(V(v), true);
        else { var f = c === 'BodyForce' ? v : turn(place(B, m.a).q, v); b.addForce(V(f), true); forced.push(b); }
      });
      spins.forEach(function (s) { var x = turn(A4(s.a.b.rotation()), s.x), w = sub3(A(s.b.b.angvel()), A(s.a.b.angvel())), d = s.v - dot(w, x); if (s.b.mass) { var o = A(s.b.b.angvel()); s.b.b.setAngvel(V([o[0] + x[0] * d, o[1] + x[1] * d, o[2] + x[2] * d]), true); } });
      npcs.forEach(function (n) {
        var p = parts.get(n.a), B = p && p.body; if (!B) return; var b = B.b, v = b.linvel(), tx = 0, tz = 0;
        if (n.go) { var at = place(B, n.a).p, dx = n.go[0] - at[0], dz = n.go[1] - at[2], l = Math.hypot(dx, dz); n.left -= dt;
          if (l < 1.2 || n.left <= 0) { reached.push([n.id, l < 1.2]); n.go = null; }
          else { tx = dx / l * n.s; tz = dz / l * n.s; var yaw = Math.atan2(-dx, -dz) / 2, want = mulQ([0, Math.sin(yaw), 0, Math.cos(yaw)], conj(member(B, n.a).q)), r = A4(b.rotation()), k = Math.min(1, dt * 10), sg = r[0] * want[0] + r[1] * want[1] + r[2] * want[2] + r[3] * want[3] < 0 ? -1 : 1, q = r.map(function (x, i) { return x + (want[i] * sg - x) * k; }), L = Math.hypot(q[0], q[1], q[2], q[3]) || 1; b.setRotation(Qn(q.map(function (x) { return x / L; })), true);
            if (Math.hypot(v.x, v.z) < n.s * .2 && Math.abs(v.y) < 1) { n.stuck = (n.stuck || 0) + dt; if (n.stuck > .25) { v.y = 26; n.stuck = 0; } } else n.stuck = 0; } }
        else if (Math.abs(v.x) + Math.abs(v.z) < .01 && b.isSleeping()) return;
        b.setLinvel({ x: tx, y: v.y, z: tz }, true);
      });
    }
    function held(B) { if (cons.some(function (c) { return c.body1().handle === B.b.handle || c.body2().handle === B.b.handle; })) return true; if (movers.size) for (var m of movers.values()) { var p = parts.get(m.a); if (p && p.body === B) return true; } return false; }
    function member(B, id) { for (var i = 0; i < B.members.length; i++) if (B.members[i].id === id) return B.members[i]; }
    function place(B, id) { var m = member(B, id), q = A4(B.b.rotation()); return { p: add3(turn(q, m.off), A(B.b.translation())), q: mulQ(q, m.q) }; }
    function f3(v) { return Math.round(v * 1000) / 1000; }
    function report(p, v, w) { moves.set(p.id, [p.id, f3(p.p[0]), f3(p.p[1]), f3(p.p[2]), f3(p.q[0]), f3(p.q[1]), f3(p.q[2]), f3(p.q[3]), v ? f3(v.x) : 0, v ? f3(v.y) : 0, v ? f3(v.z) : 0, w ? f3(w.x) : 0, w ? f3(w.y) : 0, w ? f3(w.z) : 0]); }
    function carry(B, skip) { var q = A4(B.b.rotation()), t = A(B.b.translation()), v = B.b.linvel(), w = B.b.angvel(); for (var i = 0; i < B.members.length; i++) { var m = B.members[i], p = parts.get(m.id); if (!p || m.id === skip) continue; p.p = add3(turn(q, m.off), t); p.q = mulQ(q, m.q); report(p, v, w); } }
    function moved(p) { // a script moved it
      var B = p.body; if (B) { var m = member(B, p.id), q = mulQ(p.q, conj(m.q)); B.b.setRotation(Qn(q), true); B.b.setTranslation(V(sub3(p.p, turn(q, m.off))), true); carry(B, p.id); return; }
      if (!world) return; if (p.loose && p.anchor != null && parts.get(p.anchor)) p.rel = mul(inv(parts.get(p.anchor)), p);
      follow(p); if (p.tied) p.tied.forEach(function (id) { var o = parts.get(id); if (!o || o === p) return; var w = mul(p, o.rel); o.p = w.p; o.q = w.q; follow(o); report(o, null); });
      if (bodies.size) near(p, 3);
    }
    function near(p, more) { // what may rest on it wakes up
      var h = p.s, r = Math.hypot(h[0], h[1], h[2]) / 2 + more; world.collidersWithAabbIntersectingAabb(V(p.p), { x: r, y: r, z: r }, function (c) { var b = c.parent(); if (b && b.isDynamic()) b.wakeUp(); return true; });
    }
    var PH = {
      start: function (o) { on = o.g == null ? 196.2 : o.g; begin(); }, loose: function (o) { var p = parts.get(o.id); if (p && p.loose !== !!o.on) { p.loose = !!o.on; if (o.on) fresh.add(o.id); dirty = true; } },
      auto: function (o) { o.ids.forEach(function (id) { if (parts.has(id)) fresh.add(id); }); dirty = true; }, unauto: function (o) { var s = new Set(o.ids); o.ids.forEach(function (id) { fresh.delete(id); }); unglue(s); },
      surf: function (o) { var p = parts.get(o.id); if (p) p.sf = o.sf; },
      joint: function (o) { joints.set(o.id, o); dirty = true; }, unjoint: function (o) { if (joints.delete(o.id)) dirty = true; },
      move: function (o) { movers.set(o.id, o); }, unmove: function (o) { movers.delete(o.id); },
      npc: function (o) { npcs.set(o.id, o); dirty = true; }, unnpc: function (o) { var n = npcs.get(o.id); if (n) { npcs.delete(o.id); bodies.forEach(function (B) { if (B.npc === n) { B.npc = null; B.b.lockRotations(false, true); if (B.legs) { world.removeCollider(B.legs, true); B.legs = null; } B.key = ''; } }); dirty = true; } },
      walk: function (o) { var n = npcs.get(o.id); if (n) { n.go = [o.x, o.z]; n.s = Math.min(100, o.s || 16); n.left = 8; } },
      hop: function (o) { var n = npcs.get(o.id), p = n && parts.get(n.a); if (p && p.body) { var v = p.body.b.linvel(); if (Math.abs(v.y) < 2) p.body.b.setLinvel({ x: v.x, y: o.v, z: v.z }, true); } },
      vel: function (o) { var p = parts.get(o.id); if (!p) return; var b = p.body && p.body.b; if (!b) { if (o.w === 'v') p.v0 = o.v; else if (o.w === 'w') p.w0 = o.v; return; } if (o.w === 'v') b.setLinvel(V(o.v), true); else if (o.w === 'w') b.setAngvel(V(o.v), true); else if (o.w === 'j') b.applyImpulse(V(o.v), true); else b.applyTorqueImpulse(V(o.v), true); },
      blast: function (o) { var near = new Set(); parts.forEach(function (p) { if (Math.hypot(p.p[0] - o.v[0], p.p[1] - o.v[1], p.p[2] - o.v[2]) < o.r + Math.min(4, Math.hypot(p.s[0], p.s[1], p.s[2]) / 2)) near.add(p.id); }); unglue(near); if (dirty && world) rebuild();
        bodies.forEach(function (B) { if (B.npc) return; var d = sub3(A(B.b.translation()), o.v), l = Math.hypot(d[0], d[1], d[2]); if (l > o.r + 3) return; var k = Math.min(160, (o.p || 5e5) / 5000) * Math.max(.2, 1 - l / (o.r * 1.5)), v = B.b.linvel(); if (l < .1) { d = [0, 1, 0]; l = 1; } B.b.setLinvel({ x: v.x + d[0] / l * k, y: v.y + d[1] / l * k, z: v.z + d[2] / l * k }, true); B.b.setAngvel({ x: Math.random() * 8 - 4, y: Math.random() * 8 - 4, z: Math.random() * 8 - 4 }, true); }); }
    };
    // what the scripts did, in order. The messages of the physics itself come back too (i = 1): they are skipped
    function ops(list) {
      list.forEach(function (o) {
        if (!o) return; var p;
        if (o.op === 'phys') { PH[o.k](o); return; }
        if (map && o.op !== 'set') map.old = true;
        if (o.op === 'new') add(o.part);
        else if (o.op === 'del') { p = parts.get(o.id); if (!p) return; if (world) { if (bodies.size && !p.loose) near(p, 1); if (p.body) { dirty = true; } else off(p); if (posts.has(o.id)) dirty = true; } if (p.anchor != null || p.loose) dirty = true; if (p.body) { var B = p.body; drop(B); B.members.forEach(function (m) { var q = parts.get(m.id); if (q) q.moved = true; }); } parts.delete(o.id); }
        else if (o.op === 'gravity') { gravity = o.value; if (world) { world.gravity.y = -gravity; bodies.forEach(function (B) { B.b.wakeUp(); }); } else on = on === null ? null : gravity; }
        else if ((o.op === 'place' || o.op === 'move' || o.op === 'resize') && !o.i) {
          p = parts.get(o.id); if (!p) return; var same = true;
          if (o.op === 'move') p.p = [o.x + (o.w || p.s[0]) / 2, o.y + (o.h || p.s[1]) / 2, o.z + (o.d || p.s[2]) / 2]; else same = set(p, o);
          if (!same) { unglue(new Set([p.id])); fresh.add(p.id); if (p.loose) { p.moved = !!p.body; dirty = true; } else if (world) { off(p); still(p); } }
          if (glued.size && (p.loose || p.tied)) { p.hand = hand = true; if (p.anchor != null) dirty = true; } // a script pulled it off, or took all of it somewhere
          moved(p);
        } else if (o.op === 'set' && o.k === 'noCollide') { p = parts.get(o.id); if (p) { p.ghost = !!o.v; if (p.c) p.c.setSensor(p.ghost); } }
      });
    }
    function step(dt, players) {
      if (!world) return null; if (dirty) { spins = []; rebuild(); } clock += dt;
      if (bodies.size) {
        // the players push things aside; what they stand on does not feel them
        var here = {}; (players || []).forEach(function (a) {
          if (a.dead) return; here[a.id] = 1; var b = people[a.id], t = { x: a.x, y: a.y, z: a.z };
          if (!b) { b = people[a.id] = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(a.x, a.y, a.z)); [2, 4.3].forEach(function (y) { world.createCollider(R.ColliderDesc.ball(.95).setTranslation(0, y, 0), b); }); }
          var w = b.translation(); if (Math.hypot(w.x - a.x, w.y - a.y, w.z - a.z) > 8) b.setTranslation(t, true); b.to = t;
        });
        Object.keys(people).forEach(function (id) { if (!here[id]) { world.removeRigidBody(people[id]); delete people[id]; } });
        // small steps while it keeps up, bigger ones when a lot is moving
        acc = Math.min(.1, acc + dt); var h = busy > 600 || slow > 20 ? 1 / 25 : busy > 200 || slow > 10 ? 1 / 45 : 1 / 90, n = Math.max(1, Math.round(acc / h)), t0 = Date.now(); h = Math.min(1 / 20, acc / n); world.numSolverIterations = busy > 600 ? 4 : 6; acc = 0; world.timestep = h;
        for (var i = 1; i <= n; i++) {
          Object.keys(people).forEach(function (id) { var b = people[id], w = b.translation(), k = 1 / (n - i + 1); b.setNextKinematicTranslation({ x: w.x + (b.to.x - w.x) * k, y: w.y + (b.to.y - w.y) * k, z: w.z + (b.to.z - w.z) * k }); });
          push(h); world.step(events); while (forced.length) forced.pop().resetForces(false);
        }
        slow = slow * .9 + (Date.now() - t0) * .1;
        events.drainCollisionEvents(function (x, y, started) { if (!started || hits.length >= 300) return; var a = owner.get(x), b = owner.get(y); if (a == null || b == null) return; var k = a < b ? a + ':' + b : b + ':' + a; if (hitAt[k] > clock - .3) return; hitAt[k] = clock; hits.push([a, b]); });
        busy = 0; world.forEachActiveRigidBody(function (b) { var B = b.userData; if (!B || !B.members) return; busy++; var t = b.translation();
          // what only trembles in place for two seconds is put to rest (a touch, a script or a player wakes it)
          var rf = B.ref, rq = b.rotation(); if (!rf || Math.abs(rf[1] - t.x) + Math.abs(rf[2] - t.y) + Math.abs(rf[3] - t.z) > .12 || Math.abs(rf[4] * rq.x + rf[5] * rq.y + rf[6] * rq.z + rf[7] * rq.w) < .9998) B.ref = [clock, t.x, t.y, t.z, rq.x, rq.y, rq.z, rq.w];
          else if (clock - rf[0] > 2 && !B.npc && !held(B)) { b.sleep(); B.ref = null; } if (!isFinite(t.x + t.y + t.z)) { b.setTranslation({ x: 0, y: -600, z: 0 }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); }
          if (B.at && Math.abs(B.at[0] - t.x) + Math.abs(B.at[1] - t.y) + Math.abs(B.at[2] - t.z) < .0008) { var r = b.rotation(); if (Math.abs(r.x - B.at[3]) + Math.abs(r.y - B.at[4]) + Math.abs(r.z - B.at[5]) < .0005) return; } var q = b.rotation(); B.at = [t.x, t.y, t.z, q.x, q.y, q.z]; carry(B); });
      }
      if (!moves.size && !hits.length && !reached.length) return null;
      var out = { m: Array.from(moves.values()), h: hits, r: reached }; moves = new Map(); hits = []; reached = []; if (Object.keys(hitAt).length > 4000) hitAt = {}; return out;
    }
    /* ---- a way around things, for PathfindingService: A* over what an agent can stand on, 2 studs at a time ---- */
    var map = null, mapAt = 0;
    function look(x, z) { return map.get((x >> 3) * 100003 + (z >> 3)) || []; }
    function chart() {
      if (map && Date.now() - mapAt < 1500 && !map.old) return; map = new Map(); mapAt = Date.now();
      floor.forEach(function (f) { var b = [f[0], f[1], f[2], f[0] + f[3], f[1] + f[4], f[2] + f[5]]; for (var x = Math.floor(b[0] - 3) >> 3; x <= Math.floor(b[3] + 3) >> 3; x++) for (var z = Math.floor(b[2] - 3) >> 3; z <= Math.floor(b[5] + 3) >> 3; z++) { var k = x * 100003 + z, l = map.get(k); if (!l) map.set(k, l = []); l.push(b); } });
      parts.forEach(function (p) {
        if (p.ghost || (p.body && p.body.npc)) return; var s = p.s, u = turn(p.q, [s[0] / 2, 0, 0]), v = turn(p.q, [0, s[1] / 2, 0]), w = turn(p.q, [0, 0, s[2] / 2]), e = [0, 1, 2].map(function (i) { return Math.abs(u[i]) + Math.abs(v[i]) + Math.abs(w[i]); });
        var b = [p.p[0] - e[0], p.p[1] - e[1], p.p[2] - e[2], p.p[0] + e[0], p.p[1] + e[1], p.p[2] + e[2]], x0 = Math.floor(b[0] - 3) >> 3, x1 = Math.floor(b[3] + 3) >> 3, z0 = Math.floor(b[2] - 3) >> 3, z1 = Math.floor(b[5] + 3) >> 3; if ((x1 - x0) * (z1 - z0) > 40000) return;
        for (var x = x0; x <= x1; x++) for (var z = z0; z <= z1; z++) { var k = x * 100003 + z, l = map.get(k); if (!l) map.set(k, l = []); l.push(b); }
      });
    }
    function stand(x, z, y, rise, r, h) { // the height of the floor at x, z reachable from height y; null when there is none or no room
      var l = look(Math.floor(x), Math.floor(z)), tops = [], i, b; for (i = 0; i < l.length; i++) { b = l[i]; if (x >= b[0] - .1 && x <= b[3] + .1 && z >= b[2] - .1 && z <= b[5] + .1 && b[4] <= y + rise && b[4] > y - 16) tops.push(b[4]); }
      tops.sort(function (a, c) { return c - a; });
      next: for (i = 0; i < tops.length && i < 6; i++) { for (var j = 0; j < l.length; j++) { b = l[j]; if (b[4] > tops[i] + .6 && b[1] < tops[i] + h && x + r > b[0] && x - r < b[3] && z + r > b[2] && z - r < b[5] && b[4] > tops[i] + 2.2) continue next; } return tops[i]; }
      return null;
    }
    function path(a, b, o) {
      chart(); o = o || {}; var r = Math.max(.5, Math.min(6, o.r || 2)) * .7, h = Math.max(2, Math.min(20, o.h || 5)), jump = o.jump !== false, G = 2, sy = stand(a[0], a[2], a[1], 1, .3, 2), ey = stand(b[0], b[2], b[1] + 1, 1, .3, 2); if (sy == null) sy = a[1] - 3; if (ey == null) ey = b[1];
      var heap = [], best = new Map(), done = 0; function key(i, j, y) { return i + ',' + j + ',' + Math.round(y / 2); }
      function add(n) { heap.push(n); var i = heap.length - 1; while (i > 0) { var p = (i - 1) >> 1; if (heap[p].f <= n.f) break; heap[i] = heap[p]; i = p; } heap[i] = n; }
      function take() { var t = heap[0], n = heap.pop(); if (heap.length) { var i = 0, l = heap.length; while (true) { var c = i * 2 + 1; if (c >= l) break; if (c + 1 < l && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= n.f) break; heap[i] = heap[c]; i = c; } heap[i] = n; } return t; }
      function far(x, y, z) { return Math.hypot(x - b[0], z - b[2]) + Math.abs(y - ey) * .5; }
      add({ i: 0, j: 0, y: sy, g: 0, f: far(a[0], sy, a[2]), from: null });
      while (heap.length && done++ < 14000) {
        var n = take(), x = a[0] + n.i * G, z = a[2] + n.j * G; if (n.dead) continue; var k0 = key(n.i, n.j, n.y); if (best.get(k0) < n.g) continue;
        if (Math.abs(x - b[0]) <= G && Math.abs(z - b[2]) <= G && Math.abs(n.y - ey) < 5) {
          var l = [[b[0], ey, b[2], 'Walk']]; for (var q = n; q; q = q.from) l.unshift([a[0] + q.i * G, q.y, a[2] + q.j * G, q.hop ? 'Jump' : 'Walk']);
          var out = [l[0]]; for (var i = 1; i < l.length - 1; i++) { var p = out[out.length - 1], c = l[i], d = l[i + 1], u = l[i - 1]; if (c[3] === 'Jump' || d[3] === 'Jump' || Math.hypot(c[0] - p[0], c[2] - p[2]) >= 12 || Math.abs((c[0] - u[0]) - (d[0] - c[0])) + Math.abs((c[2] - u[2]) - (d[2] - c[2])) > .1) out.push(c); } out.push(l[l.length - 1]); return { ok: true, pts: out };
        }
        for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) {
          if (!di && !dj) continue; var nx = x + di * G, nz = z + dj * G, y = stand(nx, nz, n.y, 2.2, r, h), hop = false; if (y == null && jump && !(di && dj)) { y = stand(nx, nz, n.y, 7, r, h); hop = y != null; } if (y == null) continue;
          if (di && dj && (stand(nx, z, n.y, 2.2, r, h) == null || stand(x, nz, n.y, 2.2, r, h) == null)) continue; // no cutting corners
          var g = n.g + Math.hypot(di, dj) * G + (hop ? 8 : 0) + Math.max(0, n.y - y - 3), k = key(n.i + di, n.j + dj, y); if (best.has(k) && best.get(k) <= g) continue; best.set(k, g); add({ i: n.i + di, j: n.j + dj, y: y, g: g, f: g + far(nx, y, nz), from: n, hop: hop });
        }
      }
      return { ok: false, pts: [] };
    }
    var api = { ground: function (g) { floor = g.boxes; skin = g.shell; }, path: path, init: function (l) { l.forEach(add); }, ops: ops, step: step, count: function () { return bodies.size; }, wanted: function () { return on !== null && !R; }, engine: function (r) { R = r; begin(); }, parts: parts, note: null };
    return api;
  }
  root.EggPhysics = { create: create };
  if (typeof module === 'object' && module.exports) module.exports = root.EggPhysics;
})(typeof self !== 'undefined' ? self : globalThis);
