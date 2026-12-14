// Link phones: everyone's phone captions the voice closest to it, and the lines show up on every
// linked phone with the person's name. Phones talk to each other directly (WebRTC, encrypted);
// a public relay only helps them find each other (Trystero over Nostr), with the room code as the password.
// ?linkTransport=local uses a BroadcastChannel instead (same browser, for tests).
const APP_ID = 'rubberly.github.io/echolens';

async function trysteroTransport(code) {
  const { joinRoom } = await import('https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm');
  const room = joinRoom({ appId: APP_ID, password: 'echolens-' + code }, 'room-' + code);
  const action = room.makeAction('msg');
  const t = {
    send: msg => action.send(msg),
    onMessage: fn => action.onMessage((data, ctx) => fn(data, (ctx && (ctx.peerId || ctx.userId)) || '?')),
    onJoin: fn => room.onPeerJoin(ctx => fn((ctx && (ctx.peerId || ctx.userId)) || ctx)),
    onLeave: fn => room.onPeerLeave(ctx => fn((ctx && (ctx.peerId || ctx.userId)) || ctx)),
    leave: () => room.leave(),
  };
  return t;
}

function localTransport(code) {
  const me = Math.random().toString(36).slice(2);
  const ch = new BroadcastChannel('echolens-room-' + code);
  let onMsg = () => {}, onJoin = () => {}, onLeave = () => {};
  const seen = new Set();
  ch.onmessage = ({ data }) => {
    if (data.to && data.to !== me) return;
    if (data.kind === 'hi') { if (!seen.has(data.from)) { seen.add(data.from); onJoin(data.from); ch.postMessage({ kind: 'hi', from: me, to: data.from }); } return; }
    if (data.kind === 'bye') { seen.delete(data.from); onLeave(data.from); return; }
    onMsg(data.msg, data.from);
  };
  return {
    send: (msg, to) => ch.postMessage({ kind: 'msg', from: me, to, msg }),
    onMessage: fn => { onMsg = fn; },
    onJoin: fn => { onJoin = fn; ch.postMessage({ kind: 'hi', from: me }); },
    onLeave: fn => { onLeave = fn; },
    leave: () => { ch.postMessage({ kind: 'bye', from: me }); ch.close(); },
  };
}

export class RoomLink {
  constructor({ onLine, onChange, onTraining } = {}) {
    this.onLine = onLine || (() => {});
    this.onTraining = onTraining || (() => {});
    this.onChange = onChange || (() => {});
    this.code = ''; this.name = ''; this.peers = new Map(); this.t = null; this.state = 'off'; this.error = '';
  }
  get linked() { return this.state === 'on'; }
  get names() { return [...this.peers.values()]; }
  async join(code, name) {
    await this.leave();
    this.code = code; this.name = name || 'Someone'; this.state = 'joining'; this.error = ''; this.onChange();
    try {
      const local = new URLSearchParams(location.search).get('linkTransport') === 'local';
      this.t = local ? localTransport(code) : await trysteroTransport(code);
    } catch (e) {
      this.state = 'failed'; this.error = 'Couldn\'t reach the internet to link phones.'; this.onChange();
      return false;
    }
    this.t.onMessage((m, from) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'hello') { this.peers.set(from, String(m.name || 'Someone').slice(0, 24)); this.onChange(); return; }
      // sound training from a linked phone: only the model (type names and learned numbers), never sound
      if (m.type === 'training' && m.model && typeof m.model === 'object') {
        if (JSON.stringify(m.model).length > 400000) return;
        this.onTraining({ model: m.model, name: String(m.name || this.peers.get(from) || 'Someone').slice(0, 24), peer: from });
        return;
      }
      if (m.type === 'line' && typeof m.text === 'string' && m.text.trim()) {
        if (!this.peers.has(from) && m.name) this.peers.set(from, String(m.name).slice(0, 24));
        this.onLine({ text: m.text.slice(0, 500), name: String(m.name || this.peers.get(from) || 'Someone').slice(0, 24), level: Number(m.level) || 0, typed: !!m.typed, peer: from });
      }
    });
    // say who you are whenever someone joins (to everyone: cheap, and needs no addressing)
    this.t.onJoin(() => { this.t.send({ type: 'hello', name: this.name }); this.onChange(); });
    this.t.onLeave(peer => { this.peers.delete(peer); this.onChange(); });
    this.state = 'on'; this.onChange();
    return true;
  }
  setName(name) { this.name = name || 'Someone'; if (this.t) this.t.send({ type: 'hello', name: this.name }); }
  sendTraining(model) {
    if (!this.t || this.state !== 'on' || !model) return false;
    this.t.send({ type: 'training', model, name: this.name });
    return true;
  }
  send(text, { level = 0, typed = false } = {}) {
    if (!this.t || this.state !== 'on' || !text) return;
    this.t.send({ type: 'line', text, level, typed, name: this.name });
  }
  async leave() {
    const t = this.t;
    this.t = null; this.peers.clear();
    if (t) { try { await t.leave(); } catch { /* gone already */ } }
    if (this.state !== 'off') { this.state = 'off'; this.code = ''; this.onChange(); }
  }
}
