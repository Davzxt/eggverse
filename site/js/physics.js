/*
 * Moving parts of a shared game: gravity, collisions, welds, hinges, ropes, springs and the classic body movers.
 * Runs next to the scripts, in the worker of the room's host (or alone in single player), with cannon-es (MIT).
 * It listens to what the scripts change (the same messages the page gets) plus the "phys" messages of js/lua-sync.js.
 * Parts joined rigidly are one body. Parts that stay put only become bodies while something moves near them.
 */
(function (root) {
  'use strict';
  var CELL = 16, MAX = 250;
  function qOf(r) { // rotation (row by row) -> quaternion
    var t = r[0] + r[4] + r[8], s, q;
    if (t > 0) { s = Math.sqrt(t + 1) * 2; q = [(r[7] - r[5]) / s, (r[2] - r[6]) / s, (r[3] - r[1]) / s, s / 4]; }
    else if (r[0] > r[4] && r[0] > r[8]) { s = Math.sqrt(1 + r[0] - r[4] - r[8]) * 2; q = [s / 4, (r[1] + r[3]) / s, (r[2] + r[6]) / s, (r[7] - r[5]) / s]; }
    else if (r[4] > r[8]) { s = Math.sqrt(1 + r[4] - r[0] - r[8]) * 2; q = [(r[1] + r[3]) / s, s / 4, (r[5] + r[7]) / s, (r[2] - r[6]) / s]; }
    else { s = Math.sqrt(1 + r[8] - r[0] - r[4]) * 2; q = [(r[2] + r[6]) / s, (r[5] + r[7]) / s, s / 4, (r[3] - r[1]) / s]; }
    return q;
  }
  function create(C) {
    var parts = new Map(), joints = new Map(), movers = new Map(), npcs = new Map(), grid = new Map(), big = new Set(), bodies = new Set(), statics = new Map(), rods = [], cons = [];
    var on = false, dirty = false, moves = new Map(), hits = [], hitAt = {}, reached = [], clock = 0, warned = false, people = {}, acc = 0;
    var V3 = C.Vec3, Q = C.Quaternion, world = null, mat = new C.Material('part');
    function vec(a) { return new V3(a[0], a[1], a[2]); }
    // places: { p: Vec3, q: Quaternion }
    function F(a) { var q = qOf(a.slice(3)); return { p: vec(a), q: new Q(q[0], q[1], q[2], q[3]) }; }
    function mul(a, b) { return { p: a.q.vmult(b.p).vadd(a.p), q: a.q.mult(b.q) }; }
    function inv(a) { var q = a.q.inverse(); return { p: q.vmult(a.p).negate(), q: q }; }
    function placeOf(p) { return { p: p.p, q: p.q }; }
    function start(g) {
      if (world) return;
      world = new C.World({ gravity: new V3(0, -(g == null ? 196.2 : g), 0) });
      world.broadphase = new C.SAPBroadphase(world); world.allowSleep = true; world.solver.iterations = 14; world.solver.tolerance = 1e-4;
      world.addContactMaterial(new C.ContactMaterial(mat, mat, { friction: .45, restitution: .05, contactEquationStiffness: 3e8, contactEquationRelaxation: 3, frictionEquationStiffness: 1e8 }));
      on = true; dirty = true;
    }
    /* ---- parts and where they are ---- */
    function cells(p) {
      var h = Math.hypot(p.s[0], p.s[1], p.s[2]) / 2, id = p.id, l = [];
      if (h > CELL * 4) return null;
      for (var x = Math.floor((p.p.x - h) / CELL); x <= Math.floor((p.p.x + h) / CELL); x++) for (var y = Math.floor((p.p.y - h) / CELL); y <= Math.floor((p.p.y + h) / CELL); y++) for (var z = Math.floor((p.p.z - h) / CELL); z <= Math.floor((p.p.z + h) / CELL); z++) l.push(x + ',' + y + ',' + z);
      void id; return l;
    }
    function ungrid(p) { if (p.cells) p.cells.forEach(function (k) { var s = grid.get(k); if (s) { s.delete(p.id); if (!s.size) grid.delete(k); } }); p.cells = null; big.delete(p.id); }
    function regrid(p) { ungrid(p); var c = cells(p); if (!c) { big.add(p.id); return; } p.cells = c; c.forEach(function (k) { var s = grid.get(k); if (!s) grid.set(k, s = new Set()); s.add(p.id); }); }
    function set(p, o) {
      p.p = new V3(o.x + o.w / 2, o.y + o.h / 2, o.z + o.d / 2); var q = o.r ? qOf(o.r) : [0, 0, 0, 1]; p.q = new Q(q[0], q[1], q[2], q[3]);
      var s = o.s || [o.w, o.h, o.d]; s = [s[0], s[1], s[2]]; var same = p.s && Math.abs(p.s[0] - s[0]) + Math.abs(p.s[1] - s[1]) + Math.abs(p.s[2] - s[2]) < 1e-4; p.s = s; return same;
    }
    function add(o) { var p = { id: o.id, shape: o.shape, ghost: !!o.noCollide, loose: !!o.loose }; set(p, o); parts.set(o.id, p); regrid(p); if (o.loose) dirty = true; }
    function shapeOf(p) {
      var s = p.s, sh;
      if (p.shape === 'ball') sh = new C.Sphere(Math.min(s[0], s[1], s[2]) / 2);
      else if (p.shape === 'cyl') { var r = Math.min(s[1], s[2]) / 2; sh = new C.Cylinder(r, r, s[0], 16); sh._turn = new Q().setFromAxisAngle(new V3(0, 0, 1), Math.PI / 2); }
      else if (p.shape === 'wedge' || p.shape === 'cwedge') { var x = s[0] / 2, y = s[1] / 2, z = s[2] / 2; sh = new C.ConvexPolyhedron({ vertices: [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], [x, y, z], [-x, y, z]].map(vec), faces: [[0, 1, 2, 3], [3, 2, 4, 5], [0, 5, 4, 1], [0, 3, 5], [1, 4, 2]] }); }
      else sh = new C.Box(new V3(s[0] / 2, s[1] / 2, s[2] / 2));
      sh.part = p.id; sh.collisionResponse = !p.ghost; return sh;
    }
    function put(b, p, off, q) { var sh = shapeOf(p); b.addShape(sh, off, sh._turn ? q.mult(sh._turn) : q); }
    function heard(b) {
      b.addEventListener('collide', function (e) {
        var c = e.contact, x = c.si.part, y = c.sj.part; if (x == null || y == null) return;
        var k = x < y ? x + ':' + y : y + ':' + x; if (hitAt[k] > clock - .3) return; hitAt[k] = clock; if (hits.length < 200) hits.push([x, y]);
      });
    }
    function still(id) { // the body of a part that stays put
      var b = statics.get(id); if (b) { b.seen = clock; return b; }
      var p = parts.get(id); if (!p) return null;
      b = new C.Body({ mass: 0, type: C.Body.STATIC, material: mat, position: p.p, quaternion: p.q }); put(b, p, new V3(), new Q()); b.seen = clock; world.addBody(b); statics.set(id, b); return b;
    }
    function unstill(id) { var b = statics.get(id); if (b) { world.removeBody(b); statics.delete(id); } }
    /* ---- which parts move together ---- */
    function rebuild() {
      dirty = false; var up = new Map();
      function top(x) { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; }
      var links = new Map();
      function link(a, b, rel) { if (!links.has(a)) links.set(a, []); links.get(a).push([b, rel]); }
      joints.forEach(function (j) {
        if (!j.rigid) return; var a = parts.get(j.a), b = parts.get(j.b); if (!a || !b || (!a.loose && !b.loose)) return;
        [j.a, j.b].forEach(function (x) { if (!up.has(x)) up.set(x, x); }); up.set(top(j.a), top(j.b));
        var rel = mul(F(j.f0), inv(F(j.f1))); link(j.a, j.b, rel); link(j.b, j.a, inv(rel));
      });
      parts.forEach(function (p) { p.anchor = null; if (p.loose && !up.has(p.id)) up.set(p.id, p.id); });
      var groups = new Map(); up.forEach(function (_, id) { var r = top(id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(id); });
      var keep = new Set(), n = 0;
      groups.forEach(function (ids) {
        var fixed = ids.filter(function (id) { return !parts.get(id).loose; });
        // put every part where its weld says, starting from an anchored part (or the biggest one)
        var first = fixed[0] || ids.reduce(function (a, b) { var x = parts.get(a).s, y = parts.get(b).s; return y[0] * y[1] * y[2] > x[0] * x[1] * x[2] ? b : a; });
        var seen = new Set([first]), line = [first];
        while (line.length) { var at = line.shift(); (links.get(at) || []).forEach(function (l) { if (seen.has(l[0])) return; seen.add(l[0]); line.push(l[0]); var o = parts.get(l[0]); if (!o.loose) return; var w = mul(placeOf(parts.get(at)), l[1]);
          if (w.p.distanceTo(o.p) > .01 || Math.abs(w.q.x * o.q.x + w.q.y * o.q.y + w.q.z * o.q.z + w.q.w * o.q.w) < .9999) { o.p = w.p; o.q = w.q; o.moved = true; regrid(o); report(o, null); } }); }
        if (fixed.length) { ids.forEach(function (id) { var p = parts.get(id); if (p.body) { drop(p.body); } if (p.loose) { p.anchor = first; p.rel = mul(inv(placeOf(parts.get(first))), placeOf(p)); var s = statics.get(id); if (s && p.moved) { s.position.copy(p.p); s.quaternion.copy(p.q); s.aabbNeedsUpdate = true; } } p.moved = false; }); return; }
        if (++n > MAX) { if (!warned) { warned = true; api.note = 'Too many moving parts: only the first ' + MAX + ' groups move.'; } ids.forEach(function (id) { var p = parts.get(id); if (p.body) drop(p.body); }); return; }
        ids.sort(function (a, b) { return a - b; });
        var key = ids.map(function (id) { var p = parts.get(id); return id + (p.ghost ? 'g' : '') + (p.shape || '') + p.s.join('x'); }).join('|');
        var old = parts.get(ids[0]).body; if (old && old.key === key && !ids.some(function (id) { return parts.get(id).moved; })) { keep.add(old); return; }
        var vel = old ? old.velocity.clone() : null, spin = old ? old.angularVelocity.clone() : null;
        ids.forEach(function (id) { var p = parts.get(id); if (p.body) drop(p.body); unstill(id); p.moved = false; });
        var mass = 0, com = new V3(); ids.forEach(function (id) { var p = parts.get(id), m = Math.max(.05, p.s[0] * p.s[1] * p.s[2] * .7); mass += m; com.vadd(p.p.scale(m), com); }); com.scale(1 / mass, com);
        var b = new C.Body({ mass: mass, material: mat, position: com, linearDamping: .01, angularDamping: .08, allowSleep: true, sleepSpeedLimit: .6, sleepTimeLimit: .6 });
        b.key = key; b.members = ids.map(function (id) { var p = parts.get(id), off = p.p.vsub(com); put(b, p, off, p.q.clone()); p.body = b; return { id: id, off: off, q: p.q.clone() }; });
        if (vel) { b.velocity.copy(vel); b.angularVelocity.copy(spin); }
        ids.forEach(function (id) { var p = parts.get(id); if (p.v0) { b.velocity.copy(p.v0); p.v0 = null; } if (p.w0) { b.angularVelocity.copy(p.w0); p.w0 = null; } });
        heard(b); world.addBody(b); bodies.add(b); keep.add(b);
      });
      bodies.forEach(function (b) { if (!keep.has(b)) drop(b); });
      npcs.forEach(function (n) { var p = parts.get(n.a), b = p && p.body; if (b && !b.npc) { b.npc = n; b.fixedRotation = true; b.updateMassProperties(); b.allowSleep = false; b.wakeUp(); } if (b) b.npc = n; });
      join();
    }
    function drop(b) { world.removeBody(b); bodies.delete(b); b.members.forEach(function (m) { var p = parts.get(m.id); if (p && p.body === b) p.body = null; }); }
    function bodyOf(id) { var p = parts.get(id); return p && (p.body || still(id)); }
    function local(id, f) { // a place on a part, seen from its body
      var p = parts.get(id); if (!p.body) return f; var m = p.body.members.filter(function (x) { return x.id === id; })[0]; return mul({ p: m.off, q: m.q }, f);
    }
    function join() {
      cons.forEach(function (c) { world.removeConstraint(c); }); cons = []; rods = [];
      joints.forEach(function (j) {
        if (j.rigid) return; var A = bodyOf(j.a), B = bodyOf(j.b); if (!A || !B || A === B || (!A.members && !B.members)) return;
        A.pin = B.pin = true; var a = local(j.a, F(j.f0)), b = local(j.b, F(j.f1));
        if (j.c === 'RodConstraint' || j.c === 'RopeConstraint' || j.c === 'SpringConstraint') { rods.push({ j: j, A: A, B: B, a: a.p, b: b.p }); return; }
        var ax = /^Rotate/.test(j.c) ? new V3(0, 0, 1) : new V3(1, 0, 0), c;
        if (j.c === 'BallSocketConstraint') c = new C.PointToPointConstraint(A, a.p, B, b.p, 1e9);
        else if (j.c === 'PrismaticConstraint' || j.c === 'CylindricalConstraint') { rods.push({ j: j, A: A, B: B, a: a.p, b: b.p, slide: a.q.vmult(ax), rel: a.q.mult(b.q.inverse()) }); return; }
        else {
          c = new C.HingeConstraint(A, B, { pivotA: a.p, axisA: a.q.vmult(ax), pivotB: b.p, axisB: b.q.vmult(ax), maxForce: 1e9 });
          c.j = j; c.zero = [a.q.vmult(new V3(0, 1, 0)), b.q.vmult(new V3(0, 1, 0))];
          if (j.motor === 'Motor' && j.torque > 0) { c.enableMotor(); c.setMotorSpeed(j.vel); c.setMotorMaxForce(j.torque); }
          if (j.motor === 'Servo' && j.stop > 0) { c.enableMotor(); c.setMotorMaxForce(j.stop); }
          if (/^Rotate[PV]$/.test(j.c) && j.vel) { c.enableMotor(); c.setMotorSpeed(j.vel); c.setMotorMaxForce(1e6); }
        }
        c.collideConnected = false; world.addConstraint(c); cons.push(c); A.wakeUp(); B.wakeUp();
      });
    }
    /* ---- forces the scripts ask for ---- */
    var T1 = new V3(), T2 = new V3();
    function turnTo(b, q, rate, cap) { // spin that brings the body to q
      var d = q.mult(b.quaternion.inverse()); if (d.w < 0) d = new Q(-d.x, -d.y, -d.z, -d.w); var s = Math.hypot(d.x, d.y, d.z); if (s < 1e-5) { b.angularVelocity.set(0, 0, 0); return; }
      var an = 2 * Math.atan2(s, d.w), w = Math.min(cap, an * rate); b.angularVelocity.set(d.x / s * w, d.y / s * w, d.z / s * w);
    }
    function push(dt) {
      var g = -world.gravity.y;
      movers.forEach(function (m) {
        var p = parts.get(m.a), b = p && p.body; if (!b) return;
        var mx = typeof m.max === 'number' ? [m.max, m.max, m.max] : m.max || [0, 0, 0], v = m.v, c = m.c;
        function reach(want) { var a = ['x', 'y', 'z']; for (var i = 0; i < 3; i++) { if (!(mx[i] > 0)) continue; var f = b.mass * ((want[i] - b.velocity[a[i]]) / dt + (i === 1 ? g : 0)); b.force[a[i]] += Math.max(-mx[i], Math.min(mx[i], f)); } }
        if (c === 'BodyVelocity' || c === 'LinearVelocity') { b.wakeUp(); reach(v); }
        else if (c === 'BodyPosition' || c === 'AlignPosition') { b.wakeUp(); var at = p.p, k = c === 'AlignPosition' ? Math.min(30, m.P || 10) : 8; reach([(v[0] - at.x) * k, (v[1] - at.y) * k, (v[2] - at.z) * k].map(function (x) { return Math.max(-250, Math.min(250, x)); })); }
        else if (c === 'BodyGyro' || c === 'AlignOrientation') { if (m.g && Math.max(mx[0], mx[1], mx[2]) > 0) { b.wakeUp(); var me = b.members.filter(function (x) { return x.id === m.a; })[0]; turnTo(b, F(m.g).q.mult(me.q.inverse()), 10, 12); } }
        else if (c === 'BodyAngularVelocity' || c === 'AngularVelocity') { b.wakeUp(); b.angularVelocity.set(v[0], v[1], v[2]); }
        else { b.wakeUp(); var f = vec(v); if (c !== 'BodyForce') f = p.q.vmult(f); b.force.vadd(f, b.force); }
      });
      rods.forEach(function (r) {
        var A = r.A, B = r.B, ra = A.quaternion.vmult(r.a), rb = B.quaternion.vmult(r.b), d = B.position.vadd(rb).vsub(A.position.vadd(ra));
        var va = A.velocity.vadd(A.angularVelocity.cross(ra)), vb = B.velocity.vadd(B.angularVelocity.cross(rb)), rel = vb.vsub(va);
        function kick(n, P) { // impulse P along n between the two points
          if (A.members) { A.velocity.vadd(n.scale(-P * A.invMass), A.velocity); A.angularVelocity.vadd(A.invInertiaWorld.vmult(ra.cross(n)).scale(-P), A.angularVelocity); A.wakeUp(); }
          if (B.members) { B.velocity.vadd(n.scale(P * B.invMass), B.velocity); B.angularVelocity.vadd(B.invInertiaWorld.vmult(rb.cross(n)).scale(P), B.angularVelocity); B.wakeUp(); }
        }
        function soft(n) { var w = A.invMass + B.invMass; if (A.members) w += ra.cross(n).dot(A.invInertiaWorld.vmult(ra.cross(n))); if (B.members) w += rb.cross(n).dot(B.invInertiaWorld.vmult(rb.cross(n))); return w || 1; }
        if (r.slide) { // slides along one axis only and keeps its rotation
          var ax = A.quaternion.vmult(r.slide), along = d.dot(ax), off = d.vsub(ax.scale(along)), vo = rel.vsub(ax.scale(rel.dot(ax))), want = vo.negate().vadd(off.scale(-.2 / dt)), l = want.length(); if (l > 1e-5) { var nn = want.scale(1 / l); kick(nn, l / soft(nn)); }
          var j = r.j, sp = null; if (j.motor === 'Motor') sp = j.vel; else if (j.motor === 'Servo') sp = Math.max(-j.speed, Math.min(j.speed, (j.target - along) * 8)); if (j.lim && along > j.hi) sp = Math.min(sp || 0, (j.hi - along) * 8); if (j.lim && along < j.lo) sp = Math.max(sp || 0, (j.lo - along) * 8);
          if (sp != null) kick(ax, (sp - rel.dot(ax) + (ax.y * g * dt)) / soft(ax));
          if (B.members) { if (j.c === 'PrismaticConstraint') turnTo(B, A.quaternion.mult(r.rel), 20, 40); } else if (A.members && j.c === 'PrismaticConstraint') turnTo(A, B.quaternion.mult(r.rel.inverse()), 20, 40);
          return;
        }
        var L = d.length(); if (L < 1e-4) return; var n = d.scale(1 / L), v = rel.dot(n);
        if (r.j.c === 'SpringConstraint') { kick(n, -(r.j.stiff * (L - r.j.len) + r.j.damp * v) * dt); return; }
        if (r.j.c === 'RopeConstraint' && L < r.j.len) return;
        var P = -(v + .2 * (L - r.j.len) / dt) / soft(n); if (r.j.c === 'RopeConstraint' && P > 0) P = 0; kick(n, P);
      });
      cons.forEach(function (c) {
        var j = c.j; if (!j || (j.motor !== 'Servo' && !j.lim)) return;
        var u = c.bodyA.quaternion.vmult(c.zero[0]), w = c.bodyB.quaternion.vmult(c.zero[1]), ax = c.bodyA.quaternion.vmult(c.axisA), an = Math.atan2(u.cross(w).dot(ax), u.dot(w)), D = Math.PI / 180;
        if (j.motor === 'Servo') c.setMotorSpeed(-Math.max(-j.speed, Math.min(j.speed, (an - j.target * D) * 10)));
        if (j.lim && (an > j.hi * D || an < j.lo * D)) { var x = ax.dot(c.bodyB.angularVelocity.vsub(c.bodyA.angularVelocity)), out = an > j.hi * D ? x > 0 : x < 0; if (out) { if (c.bodyB.members) c.bodyB.angularVelocity.vsub(ax.scale(x), c.bodyB.angularVelocity); else c.bodyA.angularVelocity.vadd(ax.scale(x), c.bodyA.angularVelocity); } }
      });
      npcs.forEach(function (n) {
        var p = parts.get(n.a), b = p && p.body; if (!b) return; b.wakeUp(); var tx = 0, tz = 0;
        if (n.go) { var dx = n.go[0] - p.p.x, dz = n.go[1] - p.p.z, l = Math.hypot(dx, dz); n.left -= dt;
          if (l < 1.2 || n.left <= 0) { reached.push([n.id, l < 1.2]); n.go = null; }
          else { tx = dx / l * n.s; tz = dz / l * n.s; var me = b.members.filter(function (x) { return x.id === n.a; })[0], want = new Q().setFromAxisAngle(new V3(0, 1, 0), Math.atan2(-dx, -dz)).mult(me.q.inverse()); b.quaternion.slerp(want, Math.min(1, dt * 10), b.quaternion); b.aabbNeedsUpdate = true;
            if (Math.hypot(b.velocity.x, b.velocity.z) < n.s * .2 && Math.abs(b.velocity.y) < 1) { n.stuck = (n.stuck || 0) + dt; if (n.stuck > .25) { b.velocity.y = 26; n.stuck = 0; } } else n.stuck = 0; } }
        b.velocity.x = tx; b.velocity.z = tz; b.angularVelocity.set(0, 0, 0);
      });
    }
    function around() { // parts that stay put near what moves become bodies; the ones far away stop being bodies
      bodies.forEach(function (b) {
        if (b.sleepState === C.Body.SLEEPING) return; b.updateAABB(); var lo = b.aabb.lowerBound, hi = b.aabb.upperBound, v = b.velocity, t = .12;
        var x0 = lo.x + Math.min(0, v.x * t) - 1, x1 = hi.x + Math.max(0, v.x * t) + 1, y0 = lo.y + Math.min(0, v.y * t) - 1, y1 = hi.y + Math.max(0, v.y * t) + 1, z0 = lo.z + Math.min(0, v.z * t) - 1, z1 = hi.z + Math.max(0, v.z * t) + 1;
        function touch(id) { var p = parts.get(id); if (p && !p.body && (!p.ghost)) still(id); }
        big.forEach(touch);
        for (var x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (var y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y++) for (var z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) { var s = grid.get(x + ',' + y + ',' + z); if (s) s.forEach(touch); }
      });
    }
    function report(p, b) {
      var f = function (v) { return Math.round(v * 1000) / 1000; }, v = b ? b.velocity : V3.ZERO, w = b ? b.angularVelocity : V3.ZERO;
      moves.set(p.id, [p.id, f(p.p.x), f(p.p.y), f(p.p.z), f(p.q.x), f(p.q.y), f(p.q.z), f(p.q.w), f(v.x), f(v.y), f(v.z), f(w.x), f(w.y), f(w.z)]);
    }
    function wakeNear(p) { var h = Math.hypot(p.s[0], p.s[1], p.s[2]) / 2 + 2; bodies.forEach(function (b) { if (b.sleepState && b.position.distanceTo(p.p) < h + (b.boundingRadius || 4)) b.wakeUp(); }); }
    function moved(p) { // a script moved it
      var b = p.body;
      if (b) { var m = b.members.filter(function (x) { return x.id === p.id; })[0], q = p.q.mult(m.q.inverse()); b.quaternion.copy(q); b.position.copy(p.p.vsub(q.vmult(m.off))); b.aabbNeedsUpdate = true; b.wakeUp(); b.members.forEach(function (x) { if (x.id !== p.id) carry(x, b); }); return; }
      regrid(p); var s = statics.get(p.id); if (s) { s.position.copy(p.p); s.quaternion.copy(p.q); s.aabbNeedsUpdate = true; } if (bodies.size) wakeNear(p);
      if (p.loose && p.anchor != null) { p.rel = mul(inv(placeOf(parts.get(p.anchor))), placeOf(p)); return; }
      if (joints.size) parts.forEach(function (o) { if (o.anchor === p.id && o !== p) { var w = mul(placeOf(p), o.rel); o.p = w.p; o.q = w.q; regrid(o); var st = statics.get(o.id); if (st) { st.position.copy(o.p); st.quaternion.copy(o.q); st.aabbNeedsUpdate = true; } report(o, null); } });
    }
    function carry(x, b) { var p = parts.get(x.id); p.p = b.quaternion.vmult(x.off).vadd(b.position); p.q = b.quaternion.mult(x.q); report(p, b); }
    var PH = {
      start: function (o) { start(o.g); }, loose: function (o) { var p = parts.get(o.id); if (p && p.loose !== !!o.on) { p.loose = !!o.on; dirty = true; } },
      joint: function (o) { joints.set(o.id, o); dirty = true; }, unjoint: function (o) { if (joints.delete(o.id)) dirty = true; },
      move: function (o) { movers.set(o.id, o); }, unmove: function (o) { movers.delete(o.id); },
      npc: function (o) { npcs.set(o.id, o); dirty = true; }, unnpc: function (o) { var n = npcs.get(o.id); if (n) { npcs.delete(o.id); bodies.forEach(function (b) { if (b.npc === n) { b.npc = null; b.fixedRotation = false; b.updateMassProperties(); b.allowSleep = true; b.key = ''; } }); dirty = true; } },
      walk: function (o) { var n = npcs.get(o.id); if (n) { n.go = [o.x, o.z]; n.s = Math.min(100, o.s || 16); n.left = 8; } },
      hop: function (o) { var n = npcs.get(o.id), p = n && parts.get(n.a); if (p && p.body && Math.abs(p.body.velocity.y) < 2) p.body.velocity.y = o.v; },
      vel: function (o) { var p = parts.get(o.id); if (!p) return; var v = vec(o.v), b = p.body; if (!b) { if (o.w === 'v') p.v0 = v; else if (o.w === 'w') p.w0 = v; return; } b.wakeUp(); if (o.w === 'v') b.velocity.copy(v); else if (o.w === 'w') b.angularVelocity.copy(v); else if (o.w === 'j') b.velocity.vadd(v.scale(b.invMass), b.velocity); else b.angularVelocity.vadd(b.invInertiaWorld.vmult(v), b.angularVelocity); },
      blast: function (o) { var at = vec(o.v); bodies.forEach(function (b) { var d = b.position.vsub(at), l = d.length(); if (l > o.r + (b.boundingRadius || 0) || b.npc) return; b.wakeUp(); var k = Math.min(160, (o.p || 5e5) / 5000) * Math.max(.2, 1 - l / (o.r * 1.5)); b.velocity.vadd((l < .1 ? new V3(0, 1, 0) : d.scale(1 / l)).scale(k), b.velocity); b.angularVelocity.set(Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4); }); }
    };
    // what the scripts did, in order. The messages of the physics itself come back too (i = 1): they are skipped
    function ops(list) {
      list.forEach(function (o) {
        if (!o) return; var p;
        if (o.op === 'phys') { if (o.k === 'start' || on) PH[o.k](o); return; }
        if (o.op === 'new') add(o.part);
        else if (o.op === 'del') { p = parts.get(o.id); if (p) { ungrid(p); unstill(o.id); if (p.body) { drop(p.body); dirty = true; } if (p.anchor != null || p.loose) dirty = true; parts.delete(o.id); if (on && bodies.size) wakeNear(p); } }
        else if (o.op === 'gravity') { if (world) { world.gravity.y = -o.value; bodies.forEach(function (b) { b.wakeUp(); }); } }
        else if ((o.op === 'place' || o.op === 'move' || o.op === 'resize') && !o.i) {
          p = parts.get(o.id); if (!p) return;
          var same = o.op === 'move' ? (p.p = new V3(o.x + p.s[0] / 2, o.y + p.s[1] / 2, o.z + p.s[2] / 2), true) : set(p, o);
          if (!same) { unstill(p.id); if (p.loose) { p.moved = !!p.body; dirty = true; } }
          if (on) moved(p); else regrid(p);
        } else if (o.op === 'set' && o.k === 'noCollide') { p = parts.get(o.id); if (p) { p.ghost = !!o.v; unstill(p.id); if (p.body) p.body.shapes.forEach(function (s) { if (s.part === p.id) s.collisionResponse = !p.ghost; }); } }
      });
    }
    function step(dt, players) {
      if (!on) return null; if (dirty) rebuild();
      if (!bodies.size && !moves.size) return null;
      clock += dt;
      // the players push things aside; what they stand on does not feel them
      var here = {}; (players || []).forEach(function (a) {
        if (a.dead) return; here[a.id] = 1; var b = people[a.id];
        if (!b) { b = people[a.id] = new C.Body({ mass: 0, type: C.Body.KINEMATIC, material: mat }); b.addShape(new C.Sphere(.95), new V3(0, 2, 0)); b.addShape(new C.Sphere(.95), new V3(0, 4.3, 0)); b.position.set(a.x, a.y, a.z); world.addBody(b); }
        var d = [a.x - b.position.x, a.y - b.position.y, a.z - b.position.z]; if (Math.hypot(d[0], d[1], d[2]) > 8) { b.position.set(a.x, a.y, a.z); b.velocity.set(0, 0, 0); } else b.velocity.set(d[0] / dt, d[1] / dt, d[2] / dt);
      });
      Object.keys(people).forEach(function (id) { if (!here[id]) { world.removeBody(people[id]); delete people[id]; } });
      around();
      acc = Math.min(.1, acc + dt); var h = bodies.size > 60 ? 1 / 60 : 1 / 120; world.solver.iterations = bodies.size > 60 ? 7 : 14;
      while (acc >= h - 1e-6) {
        acc -= h; push(h);
        bodies.forEach(function (b) { var l = b.velocity.length(); if (l > 300) b.velocity.scale(300 / l, b.velocity); l = b.angularVelocity.length(); if (l > 50) b.angularVelocity.scale(50 / l, b.angularVelocity); });
        world.step(h);
      }
      bodies.forEach(function (b) {
        if (!isFinite(b.position.x + b.position.y + b.position.z)) { b.position.set(0, -600, 0); b.velocity.set(0, 0, 0); b.quaternion.set(0, 0, 0, 1); }
        var asleep = b.sleepState === C.Body.SLEEPING; if (asleep && b.told) return; b.told = asleep; b.members.forEach(function (m) { carry(m, b); });
      });
      statics.forEach(function (b, id) { if (!b.pin && b.seen < clock - 3) { b.seen = clock; var near = false; bodies.forEach(function (d) { if (!near && !big.has(id) && d.position.distanceTo(b.position) < 40) near = true; }); if (!near) unstill(id); } });
      var out = { m: Array.from(moves.values()), h: hits, r: reached }; moves = new Map(); hits = []; reached = []; if (Object.keys(hitAt).length > 2000) hitAt = {};
      return out.m.length || out.h.length || out.r.length ? out : null;
    }
    var api = { init: function (l) { l.forEach(add); }, ops: ops, step: step, count: function () { return bodies.size; }, note: null };
    return api;
  }
  root.EggPhysics = { create: create };
  if (typeof module === 'object' && module.exports) module.exports = root.EggPhysics;
})(typeof self !== 'undefined' ? self : globalThis);
