// GitHub Actions: threads/queue.json ішінен уақыты келген БІР ветканы Threads-ке салады.
// Кілт: THREADS_TOKEN (GitHub secret). Нәтиже: threads/posted.json
'use strict';
const fs = require('fs');
const T = 'https://graph.threads.net/v1.0', t = process.env.THREADS_TOKEN;
if (!t) { console.log('THREADS_TOKEN жоқ'); process.exit(1); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const form = o => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
async function api(url, opt) { const r = await fetch(url, opt); const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status); return j; }
(async () => {
  const queue = JSON.parse(fs.readFileSync('threads/queue.json', 'utf8'));
  const posted = fs.existsSync('threads/posted.json') ? JSON.parse(fs.readFileSync('threads/posted.json', 'utf8')) : {};
  const now = Date.now();
  const due = queue.filter(q => !posted[q.id] && Date.parse(q.publishAt) <= now).sort((a, b) => Date.parse(a.publishAt) - Date.parse(b.publishAt))[0];
  if (!due) return console.log('салатын ветка жоқ');
  // 3 сағаттан ескі кешіккен ветканы салмаймыз (түнде жаппай шықпасын) — келесі күнге қалдырмай, белгілеп өтеміз
  if (now - Date.parse(due.publishAt) > 3 * 3600e3) { posted[due.id] = { skipped: 'кешікті', at: new Date().toISOString() }; fs.writeFileSync('threads/posted.json', JSON.stringify(posted, null, 1)); return console.log('кешікті:', due.id); }
  posted[due.id] = { started: new Date().toISOString() }; fs.writeFileSync('threads/posted.json', JSON.stringify(posted, null, 1));
  try {
    let text = due.text, poll, media;
    const pm = text.match(/\n?POLL:\s*(.+)\s*$/); if (pm) { text = text.slice(0, pm.index).trim(); const op = pm[1].split('|').map(x => x.trim()).filter(Boolean).slice(0, 4); if (op.length >= 2) poll = JSON.stringify(Object.fromEntries(op.map((v, i) => ['option_' + 'abcd'[i], v.slice(0, 25)]))); }
    const mm = text.match(/\n?(VIDEO|IMAGE):\s*(https:\/\/\S+)\s*$/); if (mm) { text = text.slice(0, mm.index).trim(); media = { type: mm[1], url: mm[2] }; }
    const me = await api(`${T}/me?fields=id,username&access_token=${encodeURIComponent(t)}`);
    if (me.username !== 'nurym_kanybekuly') throw new Error('басқа аккаунт: ' + me.username);
    const body = { media_type: media ? media.type : 'TEXT', text, access_token: t };
    if (poll && !media) body.poll_attachment = poll;
    if (media) body[media.type === 'VIDEO' ? 'video_url' : 'image_url'] = media.url;
    const c = await api(`${T}/${me.id}/threads`, form(body));
    if (media) for (let i = 0; ; i++) { await sleep(media.type === 'VIDEO' ? 10000 : 3000); const st = await api(`${T}/${c.id}?fields=status,error_message&access_token=${encodeURIComponent(t)}`); if (st.status === 'FINISHED') break; if (st.status === 'ERROR' || i > 40) throw new Error('медиа өңделмеді: ' + (st.error_message || st.status)); }
    await sleep(5000);
    const m = await api(`${T}/${me.id}/threads_publish`, form({ creation_id: c.id, access_token: t }));
    let url = ''; try { url = (await api(`${T}/${m.id}?fields=permalink&access_token=${encodeURIComponent(t)}`)).permalink; } catch {}
    posted[due.id] = { id: m.id, url, at: new Date().toISOString() }; console.log('шықты:', due.id, url);
  } catch (e) { posted[due.id].error = String(e.message).slice(0, 300); console.log('қате:', due.id, e.message); }
  fs.writeFileSync('threads/posted.json', JSON.stringify(posted, null, 1));
})();
