/*
 * Eggverse chat & name filter. Shared by the website (window.EggFilter) and the game server (require).
 *
 * check(text) returns { text, action, reason, flag }:
 *   action 'ok'      : nothing found, text unchanged
 *   action 'masked'  : mild swear words replaced with ####
 *   action 'blocked' : the message must not be shown to anyone (slurs, sexual talk, personal info,
 *                      links, asking to move off Eggverse, asking age/address/photos...)
 *   flag true        : looks like grooming, harassment or self-harm talk; the server files an automatic report.
 *
 * It looks through common tricks: l33t letters (sh1t, @ss), repeated letters (fuuuck), dots and spaces
 * between letters (f.u.c.k, f u c k), accents and look-alike letters (fück, ｆｕｃｋ), zero-width characters.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EggFilter = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LEET = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '+': 't', '8': 'b', '9': 'g', '€': 'e', '¢': 'c', '£': 'l', 'ß': 'ss', 'ø': 'o', 'æ': 'ae', 'œ': 'oe', 'ł': 'l', 'đ': 'd', 'ı': 'i' };
  // Cyrillic / Greek letters that look like Latin ones
  var LOOK = { 'а': 'a', 'в': 'b', 'е': 'e', 'ё': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'α': 'a', 'β': 'b', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x' };

  // Mild words: masked with #### (whole word, with common endings).
  var MILD = ['fuck', 'fuk', 'fck', 'fucker', 'fucking', 'fuckin', 'fucked', 'motherfucker', 'shit', 'shitty', 'bullshit', 'bitch', 'bitches', 'cunt', 'dick', 'dickhead', 'cock', 'pussy', 'ass', 'asshole', 'arse', 'arsehole', 'bastard', 'whore', 'slut', 'wanker', 'twat', 'prick', 'bollocks', 'wtf', 'stfu', 'dumbass', 'jackass',
    // Portuguese
    'porra', 'caralho', 'krl', 'crl', 'carai', 'puta', 'puto', 'putaria', 'merda', 'buceta', 'boceta', 'foda', 'foder', 'fodase', 'fodasse', 'fodeu', 'arrombado', 'arrombada', 'cacete', 'piroca', 'bosta', 'vsf', 'pqp', 'fdp', 'tnc', 'otario', 'otaria', 'babaca', 'cuzao', 'corno', 'vagabundo', 'vagabunda', 'desgracado', 'desgracada', 'cu',
    // Spanish
    'mierda', 'pendejo', 'pendeja', 'cabron', 'joder', 'jodete', 'cono', 'verga', 'chinga', 'chingada', 'pinche', 'culero', 'gilipollas', 'hijueputa'];

  // Severe words: the whole message is blocked (slurs, sexual words). Matched anywhere in the squashed message.
  var SEVERE = ['nigger', 'nigga', 'faggot', 'fagot', 'retard', 'tranny', 'kike', 'chink', 'beaner', 'wetback', 'raghead', 'viado', 'viadinho', 'sapatao', 'traveco', 'macaca', 'macaco preto', 'mongoloide', 'judeu sujo',
    'porn', 'porno', 'pornografia', 'hentai', 'xxx', 'nudes', 'naked', 'sexo', 'sexy', 'sexting', 'horny', 'tesao', 'tesuda', 'punheta', 'siririca', 'boquete', 'masturb', 'penis', 'vagina', 'boobs', 'peitinho', 'estupro', 'estuprar', 'molest', 'pedofil', 'onlyfans', 'blowjob', 'handjob', 'dildo', 'orgasm', 'orgasmo', 'gozar', 'gozei', 'pinto duro', 'pau duro', 'transar', 'chupa meu', 'senta no', 'mama aqui',
    'hitler'];
  // Short sexual word that only counts as a whole word ("sex" inside "sussex" is fine).
  var SEVERE_WORDS = ['sex', 'sexy', 'nsfw', 'cum', 'nazi', 'nazis', 'fag', 'fags', 'cp', 'xxx', 'isis', 'rape', 'raped', 'tits', 'nude', 'spic', 'transa'];

  // Off-platform contact, personal info and grooming: blocked and (for grooming) flagged.
  var CONTACT = /\b(discord|disc0rd|dc|insta|instagram|ig|snap|snapchat|whats|whatsapp|wpp|zap|zapzap|telegram|telegran|tg|tiktok|tik tok|facebook|fb|twitter|kik|skype|messenger|email|e-mail|gmail|hotmail|outlook|celular|telefone|phone|numero|number|cel)\b/i;
  var GROOM = [
    /\b(how old (are|r) (you|u)|whats? (is )?(your|ur) age|age\?|asl|a\/s\/l)\b/i,
    /\b(quantos anos (voce|vc|tu) tem|qual (a )?(sua|tua) idade|cuantos anos tienes)\b/i,
    /\b(where (do )?(you|u) live|(your|ur) address|what school|which school|home alone|(are|r) (you|u) alone|parents? (home|around|away))\b/i,
    /\b(onde (voce|vc|tu) mora|qual (o )?(seu|teu) endereco|qual (sua|tua) escola|(ta|esta|estas|tá) sozinh[oa]|seus pais (estao|tao))\b/i,
    /\b(send|show) (me )?(a )?(pic|pics|picture|photo|selfie|vid|video|face)\b/i,
    /\b(manda|me manda|envia|mostra) (uma |sua |tua )?(foto|fotinha|selfie|video|nude|rosto|corpo)\b/i,
    /\b(webcam|cam to cam|video ?call|chamada de video|facetime)\b/i,
    /\b(our (little )?secret|dont tell (your|ur) (mom|dad|parents)|nosso segredo|nao conta (pra|para) (sua|tua) (mae|pai))\b/i,
    /\b(i ?will|ill|i can) (give|send) (you|u) (crumbs|robux|money|items?|free stuff)\b.*\b(if|for)\b/i,
    /\b(meet (me )?(irl|in real life|in person)|vamos nos encontrar|me encontra)\b/i
  ];
  var HARM = [
    /\b(kys|kill (your ?self|urself|yourself)|go die|unalive (your ?self|urself)|hope (you|u) die)\b/i,
    /\b(se mata|vai se matar|morre logo|se mate|matate|suicid)\b/i,
    /\b(i (want|wanna|am going) to (die|kill myself)|quero morrer|vou me matar)\b/i
  ];
  var URL = /\b((https?:\/\/|www\.)\S+|[a-z0-9-]{2,}\s?(\.|\(dot\)|\[dot\]| dot )\s?(com|net|org|br|gg|ly|io|me|xyz|co|tv|app|link|site|info|biz|ru|tk|ml|ga|cf|io|to|be|us|uk|de|fr|es|pt)\b)/i;
  var EMAIL = /[a-z0-9._%+-]+\s?(@|\(at\)|\[at\]| at )\s?[a-z0-9.-]+\s?(\.|\(dot\)| dot )\s?[a-z]{2,}/i;

  var mildSet = {}, i;
  for (i = 0; i < MILD.length; i++) mildSet[MILD[i]] = 1;
  var severeSquashed = SEVERE.map(function (w) { return squash(w); });

  function fold(s) {
    s = String(s || '');
    try { s = s.normalize('NFKD'); } catch (e) {}
    var out = '';
    for (var k = 0; k < s.length; k++) {
      var ch = s[k], code = s.charCodeAt(k);
      if (code >= 0x300 && code <= 0x36f) continue; // accents
      if (code === 0x200b || code === 0x200c || code === 0x200d || code === 0x2060 || code === 0xfeff || code === 0xad) continue; // invisible
      var low = ch.toLowerCase();
      out += LOOK[low] || LEET[low] || low;
    }
    return out;
  }
  function squash(s) { // letters only, repeats collapsed
    var f = fold(s).replace(/[^a-z]/g, '');
    return f.replace(/(.)\1+/g, '$1');
  }
  function wordForm(w) { return fold(w).replace(/[^a-z]/g, '').replace(/(.)\1{2,}/g, '$1$1'); }
  function isMild(w) {
    var f = wordForm(w); if (!f) return false;
    if (mildSet[f]) return true;
    var c = f.replace(/(.)\1+/g, '$1'); // "fuuck" -> "fuck", "shiit" -> "shit"
    if (mildSet[c]) return true;
    // common endings: fucks, shitting, bitchy
    var m = /^(.+?)(s|es|ing|in|er|ers|ed|y|ão|ao|inho|inha|zinho)$/.exec(c);
    return !!(m && mildSet[m[1]] && m[1].length >= 3);
  }

  function check(text, opts) {
    opts = opts || {};
    var raw = String(text == null ? '' : text).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, opts.max || 120);
    var res = { text: raw, action: 'ok', reason: '', flag: false };
    if (!raw) return res;
    var folded = fold(raw), spaced = folded.replace(/[^a-z0-9@./:\s]/g, ' ').replace(/\s+/g, ' ');
    var squ = squash(raw);

    for (var h = 0; h < HARM.length; h++) if (HARM[h].test(spaced)) return block(res, 'harm', true);
    for (var g = 0; g < GROOM.length; g++) if (GROOM[g].test(spaced)) return block(res, 'personal', true);
    if (EMAIL.test(folded) || URL.test(folded)) return block(res, 'link');
    var digits = raw.replace(/[^0-9]/g, '');
    if (/\d[\d\s().-]{6,}\d/.test(raw) && digits.length >= 7) return block(res, 'number');
    if (CONTACT.test(spaced) && /\b(add|me add|my|meu|minha|mi|chama|call|text|hit me|dm|pm|chat|fala|vem|passa|pass|give|da|dá|tem|have|got|join|entra)\b/i.test(spaced)) return block(res, 'contact');
    if (/bo{2,}b(s|\b)/.test(folded.replace(/[^a-z\s]/g, ''))) return block(res, 'severe'); // not "Bob's"
    for (var s = 0; s < severeSquashed.length; s++) if (severeSquashed[s] !== 'bobs' && severeSquashed[s].length >= 4 && squ.indexOf(severeSquashed[s]) >= 0) return block(res, 'severe');
    var words = spaced.split(' ');
    for (var w = 0; w < words.length; w++) { var wf = words[w].replace(/[^a-z]/g, ''); if (wf && (SEVERE_WORDS.indexOf(wf) >= 0 || SEVERE_WORDS.indexOf(wf.replace(/(.)\1+/g, '$1')) >= 0)) return block(res, 'severe'); }

    // mild words: mask word by word
    var parts = raw.split(/(\s+)/), masked = false, severeRun = false;
    for (var p = 0; p < parts.length; p++) {
      if (/^\s+$/.test(parts[p])) continue;
      if (isMild(parts[p])) { parts[p] = mask(parts[p]); masked = true; }
    }
    // spaced-out letters: "f u c k", "f.u.c.k" (single-letter tokens in a row)
    var run = [];
    function flushRun() {
      if (run.length >= 3) {
        var joined = run.map(function (k) { return parts[k]; }).join('');
        if (severeSquashed.indexOf(squash(joined)) >= 0 || SEVERE_WORDS.indexOf(squash(joined)) >= 0) { severeRun = true; } else if (isMild(joined)) { run.forEach(function (k) { parts[k] = '#'; }); masked = true; }
      }
      run = [];
    }
    for (var q = 0; q < parts.length; q++) {
      if (/^\s+$/.test(parts[q])) continue;
      if (fold(parts[q]).replace(/[^a-z]/g, '').length === 1) run.push(q); else flushRun();
    }
    flushRun();
    if (severeRun) return block(res, 'severe');
    if (masked) { res.text = parts.join(''); res.action = 'masked'; res.reason = 'language'; }
    // shouting / spam: long runs of one character, or all caps
    res.text = res.text.replace(/(.)\1{7,}/g, '$1$1$1$1$1$1');
    if (res.text.length > 12 && res.text === res.text.toUpperCase() && /[A-Z]{8,}/.test(res.text)) res.text = res.text.toLowerCase();
    return res;
  }
  // strings inside the scripts of a game that nobody reads: content ids, and ids or numbers alone (the same number without
  // quotes was always fine). Everything else goes through check: links, mail and keys never pass
  function codeText(t) { return /^\s*(?:-?\d{1,20}|rbxassetid:\/\/\d+|rbxasset:\/\/[\w./-]+|https?:\/\/(?:www\.)?roblox\.com\/(?:asset\/?\?id=\d*|(?:Thumbs|Game\/Tools)\/\w+\.ashx(?:\?[\w=&%.-]*)?))\s*$/i.test(t); }
  function block(res, reason, flag) { res.action = 'blocked'; res.reason = reason; res.flag = !!flag; res.text = ''; return res; }
  function mask(w) { return new Array(w.length + 1).join('#'); }

  // Usernames and Nest titles: stricter, any bad word anywhere in the squashed name is refused.
  function nameOk(name) {
    var squ = squash(name), f = fold(name).replace(/[^a-z]/g, '');
    if (!squ) return true;
    for (var s = 0; s < severeSquashed.length; s++) if (severeSquashed[s].length >= 4 && squ.indexOf(severeSquashed[s]) >= 0) return false;
    for (var k = 0; k < MILD.length; k++) { var m = squash(MILD[k]); if (m.length >= 4 && (squ.indexOf(m) >= 0 || f.indexOf(MILD[k]) >= 0)) return false; }
    if (/^(admin|mod|moderator|staff|eggverse|official|system)/i.test(f)) return false;
    return check(name).action === 'ok';
  }

  var REASONS = {
    language: 'Some words were hidden.',
    severe: 'That message was not sent: it breaks the Community Rules.',
    link: 'Links and websites can\'t be shared in chat.',
    number: 'Numbers that look like phone numbers can\'t be shared in chat.',
    contact: 'Asking to talk on other apps isn\'t allowed. Stay safe and chat here.',
    personal: 'That message was not sent. Never share or ask for age, address, school or photos.',
    harm: 'That message was not sent. If you or a friend are not okay, talk to an adult you trust.'
  };

  // Safe Chat: the only messages guests (and anyone who turns Safe Chat on) can send.
  var SAFE = {
    'Hello': ['Hi!', 'Hello everyone!', 'Hey, what\'s up?', 'Good morning!', 'Good night!', 'Welcome!'],
    'Game': ['Follow me!', 'Wait for me!', 'Let\'s race!', 'Nice jump!', 'Almost there!', 'I found an egg!', 'Watch out!', 'Help!', 'Let\'s build something!', 'Good game!'],
    'Feelings': ['Cool!', 'lol', 'Awesome!', 'Oops!', 'Yay!', 'I\'m having fun!', 'That was close!', 'Nice Eggo!'],
    'Answers': ['Yes', 'No', 'Maybe', 'Okay', 'Thanks!', 'You\'re welcome!', 'Sorry!', 'No thanks', 'Be right back', 'Bye!']
  };
  var SAFE_ALL = [];
  Object.keys(SAFE).forEach(function (k) { SAFE_ALL = SAFE_ALL.concat(SAFE[k]); });

  return { codeText: codeText, check: check, nameOk: nameOk, fold: fold, squash: squash, REASONS: REASONS, SAFE: SAFE, SAFE_ALL: SAFE_ALL };
});
