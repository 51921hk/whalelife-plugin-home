/*! Copyright (c) 2026 WhaleLife Home contributors. SPDX-License-Identifier: AGPL-3.0-only. See LICENSE-ADDITIONAL. */
// 主住户的生活 —— 精力 / 心情 / 睡眠 / 位置 / 今日日程 / 日记
// 数据落在 data/life/state.json，并额外写一份 data/life/prompt.txt 供其它插件注入提示词
import fs from 'node:fs';
import {hours} from '../web/routine-config.mjs';
import {metabolism,refreshment} from './body-clock.mjs';
import {agendaService} from './agenda-service.mjs';
import {publicAgenda} from './agenda.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(HERE, '..', 'data', 'life');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const PROMPT_FILE = path.join(DATA_DIR, 'prompt.txt');
const DIARY_FILE = path.join(DATA_DIR, 'diary.jsonl');
fs.mkdirSync(DATA_DIR, { recursive: true });

const ROOMS = ['客厅', '主卧', '厨房', '餐厅', '客房', '玄关', '卫生间', '家政间', '卧室', '盥洗室'];
const roomName = (room: string) => room === '卧室' ? '主卧' : room;

type Sleep = 'awake' | 'sleepy' | 'asleep';
type PlanItem = { at: string; title: string; state: 'pending' | 'doing' | 'done' };
type LifeEvent = { at: string; text: string };
type LifeState = {
  version: 1;
  energy: number;
  mood: number;
  sleep: Sleep;
  location: string;
  scheduleDate: string;
  bedAskedDate?: string;
  sleepHoldUntil?: string;
  wakeUntil?: string;
  schedule: PlanItem[];
  diaryDate: string;
  chatToday: number;
  lastChatAt: string | null;
  lastGalAt: string | null;
  events: LifeEvent[];
  updatedAt: string;
};

// ── 工具函数 ────────────────────────────────────────────────────────
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const pad = (n: number) => String(n).padStart(2, '0');
const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nowIso = () => new Date().toISOString();

function energyWord(v: number) {
  if (v >= 85) return '精神得很';
  if (v >= 65) return '状态不错';
  if (v >= 45) return '还行';
  if (v >= 25) return '有点累';
  return '困得眼睛都睁不开';
}
function moodWord(v: number) {
  if (v >= 85) return '心情特别好';
  if (v >= 65) return '心情不错';
  if (v >= 45) return '心情一般';
  if (v >= 25) return '有点低落';
  return '很不开心';
}

let homeRead:(()=>any)|undefined,homeLine:((p:any)=>string)|undefined;
function writeLine(line:string){
  const tmp=PROMPT_FILE+'.tmp';
  fs.writeFileSync(tmp,line+'\n','utf8');
  fs.renameSync(tmp,PROMPT_FILE);
}
const agenda=agendaService(DATA_DIR);
import {homeSocial} from './home-social.mjs';
import {activityView} from '../web/routine-items.mjs';

const DEFAULT_STATE: LifeState = {
  version: 1,
  energy: 78,
  mood: 72,
  sleep: 'awake',
  location: '客厅',
  scheduleDate: '',
  schedule: [],
  diaryDate: '',
  chatToday: 0,
  lastChatAt: null,
  lastGalAt: null,
  events: [],
  updatedAt: nowIso(),
};

function loadState(): LifeState {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return withAgenda({ ...DEFAULT_STATE, ...raw, events: Array.isArray(raw.events) ? raw.events : [] });
  } catch {
    return withAgenda({ ...DEFAULT_STATE });
  }
}

function withAgenda(s: LifeState){agenda.project(s);return s}

function saveState(s: LifeState) {
  withAgenda(s);
  s.updatedAt = nowIso();
  fs.writeFileSync(STATE_FILE+'.tmp', JSON.stringify(s, null, 2), 'utf8');
  fs.renameSync(STATE_FILE+'.tmp',STATE_FILE);
  writeLine(promptLine(s));
  return s;
}

function observed(s:LifeState){
  const active=activityView(agenda.current().active),move=[...s.events].reverse().find(e=>e.text==='走到'+s.location);
  const moved=!!(active&&move&&Date.parse(move.at)>=active.since);
  return {location:!moved&&active?.where?active.where:active?.resting?'主卧':s.location,activity:active?.title||'',thought:active?.thought||'',
    activityKind:active?.kind,mode:active?.event?'重要事件':'自由决定',movedDuringActivity:moved,moveAt:move?.at};
}

/** 给其它插件读的一行现状（qqgroup / qq 会把它塞进提示词） */
export function promptLine(s: LifeState): string {
  if(homeRead&&homeLine)return homeLine(homeRead());
  const plan = s.schedule
    .filter((p) => p.state !== 'done')
    .slice(0, 3)
    .map((p) => `${p.at} ${p.title}`)
    .join('；');
  const actual=observed(s);
  const tail = plan ? `今日还要：${plan}` : '今天没什么安排';
  const hour = new Date().getHours();
  const quiet = hour >= 21 || hour < 7;
  const quietNote = quiet ? '（当前是夜间安静时段，等用户主动开口再回复。）' : '';
  return `【现状】精力 ${Math.round(s.energy)}/100（${energyWord(s.energy)}）；${moodWord(s.mood)}；${s.sleep === 'asleep' ? '睡着了' : s.sleep === 'sleepy' ? '有点困' : '清醒'}；现在在${actual.location}；${actual.mode}：${actual.activity||'休息'}；${tail}。${quietNote}`;
}

export function readPromptLine(): string {
  try { return fs.readFileSync(PROMPT_FILE, 'utf8').trim(); } catch { return ''; }
}

export function statusText(s: LifeState): string {
  const plan = s.schedule.map((p) => {
    const mark = p.state === 'done' ? '✓' : p.state === 'doing' ? '→' : '·';
    return `${mark} ${p.at} ${p.title}`;
  }).join('\n');
  return [
    `精力 ${Math.round(s.energy)}/100（${energyWord(s.energy)}）`,
    `心情 ${Math.round(s.mood)}/100（${moodWord(s.mood)}）`,
    `状态：${s.sleep === 'asleep' ? '睡着了' : s.sleep === 'sleepy' ? '有点困' : '清醒'}`,
    `位置：${observed(s).location}`,
    `当前活动：${observed(s).activity||'休息'}`,
    s.schedule.length ? `今日安排：\n${plan}` : '今日暂无安排',
  ].join('\n');
}

// ── 时间推进 ────────────────────────────────────────────────────────
function hourOf(d = new Date()) { return d.getHours() + d.getMinutes() / 60; }

function tick(s: LifeState) {
  const now = new Date();
  const h = hourOf(now);
  // 按真实经过的分钟数推进（上限 15 分钟，避免长时间关机后一次跳太多）
  const last = Date.parse(s.updatedAt);
  const elapsed = Number.isFinite(last) ? (Date.now() - last) / 60000 : 1;
  const minutes = Math.max(0, Math.min(15, elapsed));

  metabolism(s,agenda.current().active,now,true,agenda.policy());

  // 日程：跨天重排
  const d = today(now);
  if (s.scheduleDate !== d) {
    s.scheduleDate = d;
    withAgenda(s);
    s.chatToday = 0;
    s.events = [];
    s.diaryDate = '';
    pushEvent(s, `新的一天：${s.schedule.length} 件安排`);
  }

  agenda.tick(s);withAgenda(s);

  // 太久没聊天，心情下滑
  if (s.lastChatAt) {
    const gapH = (Date.now() - Date.parse(s.lastChatAt)) / 3600000;
    if (gapH > 6) s.mood = clamp(s.mood - 0.05 * minutes);
  }
}

function pushEvent(s: LifeState, text: string) {
  s.events = [...(s.events || []), { at: nowIso(), text }].slice(-40);
}

// ── 插件 ────────────────────────────────────────────────────────────
let running=false;
function statusFacts(){
  if(!homeRead||!homeLine)return {};
  const p=homeRead();
  return {location:p?.room||'暂不可用',activity:p?.description||'',activityKind:p?.kind,thought:'',home:p,text:homeLine(p)};
}
export function startLife(ctx) {
  if(running || ctx.signal.aborted)return;
  running=true;
  ctx.effect(()=>()=>{running=false});
  homeSocial(ctx,DATA_DIR,agenda);
  const log = (msg: string, extra?: unknown) => { try { ctx.logger?.info?.('[life] ' + msg, extra); } catch {} };
  const state0 = loadState();
  tick(state0);
  saveState(state0);

  /** 睡前只问一次：到点说句晚安，然后安静 */
  async function fireBedtime(s: LifeState) {
    const now = new Date();
    const h = hourOf(now);
    const lateNight = h >= hours(agenda.policy())[2] || h < 2;
    if (!lateNight) return;
    // 凌晨 0-2 点仍归到前一天，避免同一晚问两次
    const base = new Date(now);
    if (h < 2) base.setDate(base.getDate() - 1);
    const day = today(base);
    if (s.bedAskedDate === day) return;
    const sessions = ctx.sessions;
    const enqueue = typeof sessions?.enqueueTransient === 'function'
      ? sessions.enqueueTransient.bind(sessions) : sessions?.enqueue?.bind(sessions);
    if (!enqueue || ctx.signal.aborted) return;
    let sessionId = '';
    try {
      if ((await ctx.config.read('life-bedtime.json'))?.enabled !== true || ctx.signal.aborted) return;
      sessionId = await sessions.current();
    } catch { return; }
    if (!sessionId || ctx.signal.aborted) return;
    const fresh=loadState();if(fresh.bedAskedDate===day)return;
    fresh.bedAskedDate=day;saveState(fresh);
    try {
      await enqueue({
        sessionId,
        permission: 'off',
        signal: ctx.signal,
        beforeRun: async () => !ctx.signal.aborted && await ctx.sessions.current() === sessionId && !ctx.signal.aborted,
        text: '（生活：到该睡的时间了。请勿在休息时间打扰用户。自己收一下，明天再聊。这轮不用回复。）',
        origin: { platform: '生活', action: '睡前一次' },
      });
      log('睡前提醒已发');
    } catch (error) {
      log('睡前提醒失败', { error: String(error) });
    }
  }

  // 日程检查节流：不要每分钟都叫住户，4.5 分钟看一次
  let lastPlanCheck = 0;
  const PLAN_CHECK_MS = 4.5 * 60 * 1000;

  ctx.effect(()=>{
    const timer = setInterval(() => {
      if(ctx.signal.aborted)return;
      try {
        const s = loadState();
        tick(s);
        saveState(s);
        if (Date.now() - lastPlanCheck >= PLAN_CHECK_MS) {
          lastPlanCheck = Date.now();
          void fireBedtime(s).catch(error=>ctx.logger?.warn?.("睡前检查失败",{error:String(error)}));
        }
      } catch (error) {
        try { ctx.logger?.warn?.('生活状态推进失败', { error: String(error) }); } catch {}
      }
    }, 60000);
    return () => clearInterval(timer);
  });

  // 真实活动驱动状态：玩 galgame 更累、聊天更开心
  ctx.on?.('tool/called', (payload) => {
    try {
      const name = String(payload?.name || '');
      if (!name.startsWith('gal_')) return;
      const s = loadState();
      if (name === 'gal_advance') { s.energy = clamp(s.energy - 0.35); s.mood = clamp(s.mood + 0.3); }
      else if (name === 'gal_autoplay') { s.energy = clamp(s.energy - 0.8); s.mood = clamp(s.mood + 0.5); }
      else if (name === 'gal_read' || name === 'gal_look') { s.energy = clamp(s.energy - 0.12); }
      s.lastGalAt = nowIso();
      const room = matchRoom(payload?.result);
      if (room && room !== s.location) {
        s.location = room;
        pushEvent(s, `走到${room}`);
      }
      saveState(s);
    } catch {}
  });

  ctx.on?.('channel/message', (payload) => {
    try {
      // 插件自己发的提示（陪玩补看、日程触发、睡前提醒）不算跟住户聊天
      if (payload?.origin?.plugin || payload?.channel === 'plugin') return;
      const s = loadState();
      s.energy = clamp(s.energy - 0.06);
      s.mood = clamp(s.mood + 0.7);
      s.chatToday += 1;
      s.lastChatAt = nowIso();
      saveState(s);
    } catch {}
  });

  let qqService = null;
  try {
    ctx.optional?.('qq', (binding) => {
      try {
        if (binding?.service?.sendText) {
          qqService = binding.service;
          binding.effect(() => () => { if (qqService === binding.service) qqService = null; });
        }
      } catch {}
    });
  } catch {}

  const lifeForwarded = new Set();
  let lifeForwardDay = '';
  let lifeForwardCount = 0;

  async function lifeForward(payload) {
    try {
      if (ctx.signal.aborted || payload?.origin?.plugin !== 'home' || payload.origin.platform !== '生活') return;
      if (!qqService?.sendText) return;
      const text = String(payload?.text || '').trim();
      if (!text) return;
      // Direct forwarding is separate from the group integration and opt-in only.
      const cfg=await ctx.config.read('life-forward.json');
      if(cfg?.enabled!==true||!/^\d{5,12}$/.test(String(cfg.userId))||typeof cfg.address!=='string')return;
      const address=cfg.address.trim();
      if(!address||!text.startsWith(address)||!/[，,：:！!？?~～\s你]/.test(text[address.length]||''))return;
      if(/不吵|别给|别打扰|已经睡/.test(text))return;
      if (payload?.origin?.action === '睡前一次') return;        // 睡前自言自语不发
      if (text.length > 160) return;                            // 太长的自言自语不发
      const day = today();
      if (lifeForwardDay !== day) { lifeForwardDay = day; lifeForwardCount = 0; lifeForwarded.clear(); }
      if (lifeForwardCount >= 5) return;                       // 一天最多 5 条
      if (lifeForwarded.has(text)) return;                     // 同一句话不重复发
      lifeForwarded.add(text);
      lifeForwardCount += 1;
      await qqService.sendText({
        userId: Number(cfg.userId),
        messageId: 'life-fwd-' + Date.now(),
        text,
      });
      try { ctx.logger?.info?.('已把生活回合的话转发到 QQ', { chars: text.length }); } catch {}
    } catch (error) {
      try { ctx.logger?.warn?.('生活回合转发失败', { reason:'send failed' }); } catch {}
    }
  }

  ctx.on?.('channel/reply', (payload) => {
    void lifeForward(payload);
    try {
      // 只有真的发到 QQ/网页的回复才算聊过天
      if (payload?.origin?.plugin || payload?.channel === 'plugin') return;
      const s = loadState();
      s.mood = clamp(s.mood + 0.3);
      s.energy = clamp(s.energy - 0.08);
      saveState(s);
    } catch {}
  });

  const tool = (def: any) => ctx.tools.register({
    ...def,
    run: async (args: any) => {
      try { return await def.run(args); }
      catch (error: any) { return { ok: false, error: String(error?.message || error) }; }
    },
  });

  tool({
    name: 'life_status', danger: 'safe', origin: { platform: '生活', action: '感受一下自己现在的状态' },
    description: '看自己现在的生活状态：精力、心情、困不困、在哪个房间、今天还有什么安排。拿不准自己累不累时用这个。',
    schema: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => {
      const s = loadState();
      tick(s); saveState(s);
      return {
        ok: true,
        energy: Math.round(s.energy), mood: Math.round(s.mood),
        energyWord: energyWord(s.energy), moodWord: moodWord(s.mood),
        sleep: s.sleep, ...observed(s), schedule: s.schedule,
        text: statusText(s),...statusFacts(),
      };
    },
  });

  tool({
    name: 'life_plan', danger: 'safe', origin: { platform: '生活', action: '看今天的安排' },
    description: '看今天还剩哪些安排（时间 + 事 + 做没做）。有人问你"今天干嘛"时用它。',
    schema: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => {
      const s = loadState();
      if (s.scheduleDate !== today()) { tick(s); saveState(s); }   // 跨天了就重排一次
      return { ok: true, date: s.scheduleDate, schedule: s.schedule, remaining: s.schedule.filter((p) => p.state !== 'done') };
    },
  });

  tool({
    name: 'life_move', danger: 'full', origin: { platform: '生活', action: '在家里换个房间' },
    description: `在家里走到另一个房间。room 只能是：${ROOMS.join('、')}。`,
    schema: { type: 'object', required: ['room'], properties: { room: { type: 'string', enum: ROOMS } }, additionalProperties: false },
    run: async (args: any) => {
      const room = roomName(String(args?.room || ''));
      if (!ROOMS.includes(room)) return { ok: false, error: '没有这个房间', rooms: ROOMS };
      const s = loadState();
      s.location = room;
      pushEvent(s, `走到${room}`);
      saveState(s);
      return { ok: true, location: room };
    },
  });

  tool({
    name: 'life_sleep', danger: 'full', origin: { platform: '生活', action: '睡觉或醒来' },
    description: 'mode=night 表示去睡（夜里），nap 表示午睡，wake 表示醒来。睡觉会慢慢恢复精力。',
    schema: { type: 'object', required: ['mode'], properties: { mode: { type: 'string', enum: ['night', 'nap', 'wake'] } }, additionalProperties: false },
    run: async (args: any) => {
      const mode = String(args?.mode || '');
      const s = loadState();
      if (mode === 'wake') { s.sleep = 'awake'; s.sleepHoldUntil = undefined; s.wakeUntil = new Date(Date.now()+60_000).toISOString(); pushEvent(s, '醒了'); }
      else {
        s.sleep = 'asleep';
        s.wakeUntil = undefined;
        s.sleepHoldUntil = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
        pushEvent(s, mode === 'nap' ? '去午睡' : '去睡觉了');
      }
      saveState(s);
      return { ok: true, sleep: s.sleep, energy: Math.round(s.energy) };
    },
  });

  tool({
    name: 'life_feel', danger: 'full', origin: { platform: '生活', action: '情绪有变化' },
    description: '心情或精力被某件事影响时调用。delta 是变化量（-20~+20，正数是变好/变精神），reason 写为什么。',
    schema: {
      type: 'object', required: ['delta', 'reason'],
      properties: { delta: { type: 'number', minimum: -20, maximum: 20 }, kind: { type: 'string', enum: ['mood', 'energy'] }, reason: { type: 'string', maxLength: 120 } },
      additionalProperties: false,
    },
    run: async (args: any) => {
      const delta = Number(args?.delta) || 0;
      const kind = args?.kind === 'energy' ? 'energy' : 'mood';
      const s = loadState();
      if (kind === 'energy') s.energy = clamp(s.energy + delta);
      else s.mood = clamp(s.mood + delta);
      pushEvent(s, `${kind === 'mood' ? '心情' : '精力'}${delta > 0 ? '+' : ''}${delta}：${String(args?.reason || '')}`);
      saveState(s);
      return { ok: true, energy: Math.round(s.energy), mood: Math.round(s.mood) };
    },
  });

  tool({
    name: 'life_diary', danger: 'safe', origin: { platform: '生活', action: '写今天的日记' },
    description: '写一段今天的日记（两三句话，用自己的口气）。会存进生活记录。',
    schema: { type: 'object', required: ['text'], properties: { text: { type: 'string', maxLength: 800 } }, additionalProperties: false },
    run: async (args: any) => {
      const text = String(args?.text || '').trim();
      if (!text) return { ok: false, error: '日记不能是空的' };
      const s = loadState();
      if (s.diaryDate === today()) return { ok: false, error: '今天已经写过日记了' };
      const entry = { at: nowIso(), date: today(), text, energy: Math.round(s.energy), mood: Math.round(s.mood) };
      fs.appendFileSync(DIARY_FILE, JSON.stringify(entry) + '\n', 'utf8');
      s.diaryDate = today();
      pushEvent(s, '写了一段日记');
      saveState(s);
      return { ok: true, entry };
    },
  });

  // ── 页面 ────────────────────────────────────────────────────────
  const sendJson = (res: any, value: unknown) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(value));
  };

  agenda.route(ctx,loadState);

  // 前端只读观察，切页和打开日程都不推进时钟。
  ctx.web.page('/plugins/home/life/presence', (_req: any, res: any) => {
    const s = loadState();
    sendJson(res, {
      ...observed(s), sleep:s.sleep,energy:Math.round(s.energy),mood:Math.round(s.mood),agenda:publicAgenda(agenda.current()),
      updatedAt: s.updatedAt
    });
  });

  ctx.web.page('/plugins/home/life/state', (_req: any, res: any) => {
    // 只读：不能在这里推进时间（页面每 15 秒轮询一次，否则精力会掉得飞快）
    const s = loadState();
    sendJson(res, { ...s,...observed(s),...statusFacts(),energyWord: energyWord(s.energy), moodWord: moodWord(s.mood), prompt: promptLine(s),
      history: (agenda.current().archive || agenda.current().history).map(({date,events})=>({
        date,events:events.filter(e=>e.state!=='cancelled').map(({at,title,state})=>({at,title,state}))
      })) });
  });



  log('已加载', { energy: Math.round(state0.energy), mood: Math.round(state0.mood) });
  return {agenda,load:loadState,observed,write:writeLine,refreshment:()=>{
    const s=loadState();
    metabolism(s,agenda.current().active,new Date(),true,agenda.policy());
    return saveState(refreshment(s));
  },connect(read:()=>any,line:(p:any)=>string){
    homeRead=read;homeLine=line;agenda.manage();
  }};
}

function matchRoom(result: any): string | null {
  try {
    const text = JSON.stringify(result || {});
    for (const room of ROOMS) if (text.includes(room)) return roomName(room);
    return null;
  } catch { return null; }
}
