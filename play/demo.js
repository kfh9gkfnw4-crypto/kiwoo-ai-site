/* Web orchestration only. Game rules run through the unchanged iOS JSON API. */
"use strict";
const DEMO_SAVE = "kiwoo.web.demo.v1";
const DEMO_LANGS = ["ko", "en", "ja"];
const DEMO_TRANSLATORS = new WeakMap();
const DEMO_SCREENS = ["home", "schedule", "run", "choice", "result", "summary", "graduation", "teaser"];
const FIRST_TOUCH = {
  a_wiki: ["art_notice", "백과사전엔 ‘휴무’의 뜻만 나와요. 이 집이 오늘 쉬는지는 공지를 펼쳐 봐야겠어요.", "올해 공지 펼치기", "작년에 휴무였는데 올해는 영업이네요. 이 집 변했어요."],
  a_chicken: ["art_umbrellas", "첫 리뷰가 “우산도 빌려주나요?”예요. 이름표가 붙은 두 자루를 대여함에 둬요.", "두 자루를 대여함에 넣기", "두 자루, 대여함에 넣었어요. 색이 같아서 한 자루가 야근한 줄 알았어요."],
  a_sleep: ["art_power", "일정표는 접어 뒀어요. 작업대 불도 꺼 주실래요?", "작업대 전원 내리기", "나갔다 오셔도 돼요. 저는 여기 있어요."]
};
class WebDemo {
  constructor(resources, storage) {
    this.resources = resources; this.storage = storage; this.lang = "ko";
    this.s = null; this.screen = "title"; this.notice = ""; this.resetDraft();
    try {
      const raw = storage?.getItem(DEMO_SAVE);
      if (raw) this.restore(JSON.parse(raw));
    } catch {
      this.s=null; this.screen="title"; this.lang="ko"; this.resetDraft();
      this.notice="저장 파일을 읽지 못했어요. 기존 저장은 그대로 두었어요.";
    }
    this.loadContent();
    this.nameDraft=this.defaultName(); this.nameEdited=false;
    if (this.screen==="choice" && !this.preview().week && this.s.week!==8) this.completeActions();
  }
  resetDraft() {
    this.slots = [null, null, null]; this.choice = {}; this.cursor = 0; this.touched = [];
    this.report = null; this.pending = null; this.cut = 0; this.line = ""; this.quickResults = false;
  }
  loadContent() {
    this.c = this.resources.content[this.lang]; this.table = this.resources.strings[this.lang] || {};
    let cache=DEMO_TRANSLATORS.get(this.resources);
    if (!cache) { cache={}; DEMO_TRANSLATORS.set(this.resources,cache); }
    if (cache[this.lang]) {
      this.canonical=cache[this.lang].canonical; this.formats=cache[this.lang].formats;
      API.load(JSON.stringify(this.c)); return;
    }
    const canonical=new Map();
    for (const table of Object.values(this.resources.strings)) for (const [ko,value] of Object.entries(table)) { canonical.set(ko,ko); canonical.set(value,ko); }
    this.canonical=canonical;
    this.formats = [...canonical].filter(([k]) => /\{(?:\d|name|wrong)\}/.test(k) && k.replace(/\{[^}]+\}/g,"").trim()).sort((a,b) => b[0].length-a[0].length).map(([key,ko]) => {
      const value=this.table[ko]||ko;
      const indexes = [];
      const pattern = key.split(/(\{(?:\d|name|wrong)\})/).map(part => {
        if (/^\{(?:\d|name|wrong)\}$/.test(part)) { indexes.push(part); return "(.+?)"; }
        return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }).join("");
      return {regex: new RegExp("^"+pattern+"$"), value, indexes};
    });
    cache[this.lang]={canonical:this.canonical,formats:this.formats};
    API.load(JSON.stringify(this.c));
  }
  text(value) {
    const input = String(value ?? "");
    const ko=this.canonical.get(input)||input;
    if (this.table[ko]) return this.table[ko];
    if (this.lang==="ko" && ko!==input) return ko;
    if (this.lang==="ko" && /[가-힣]/.test(input)) return input;
    if (this.lang==="en" && !/[가-힣ㄱ-ㅎㅏ-ㅣぁ-ヿ一-龯]/.test(input)) return input;
    for (const {regex,value,indexes} of this.formats) {
      const match = input.match(regex);
      if (match) return value.replace(/\{(?:\d|name|wrong)\}/g, key => {
        const index = indexes.indexOf(key);
        return index < 0 ? key : this.text(match[index+1]);
      });
    }
    if (input.includes("\n")) return input.split("\n").map(x=>this.text(x)).join("\n");
    if (input.includes(" · ")) return input.split(" · ").map(x=>this.text(x)).join(" · ");
    const quoted=input.replace(/"([^"\n]+)"|“([^”\n]+)”/g,(quote,a,b)=>quote.replace(a||b,this.text(a||b)));
    if (quoted!==input) return this.text(quoted);
    const sentences=input.split(/(?<=[.!?。！？])\s+/);
    if (sentences.length>1) {
      // 번역 줄 하나가 두 문장 이상일 수 있어, 앞에서부터 가장 길게 맞는 줄을 찾는다.
      const out=[];
      for (let i=0;i<sentences.length;) {
        let n=sentences.length-i;
        while (n>1 && (n===sentences.length || !this.canonical.has(sentences.slice(i,i+n).join(" ")))) n--;
        out.push(this.text(sentences.slice(i,i+n).join(" "))); i+=n;
      }
      return out.join(" ");
    }
    return input;
  }
  fill(value, state=this.s) { return this.text(API.fill(String(value ?? ""), JSON.stringify(state))); }
  json(method, ...args) { return JSON.parse(API[method](...args)); }
  state() { return JSON.stringify(this.s); }
  snapshot() {
    return {version:1, lang:this.lang, s:this.s, screen:this.screen, slots:this.slots, choice:this.choice,
      cursor:this.cursor, touched:this.touched, report:this.report, pending:this.pending, cut:this.cut, line:this.line, quickResults:this.quickResults};
  }
  restore(saved) {
    const s=saved.s;
    if (saved.version!==1 || !DEMO_LANGS.includes(saved.lang) || !DEMO_SCREENS.includes(saved.screen)
      || !s || s.gen!==1 || !Number.isInteger(s.week) || s.week<1 || s.week>9
      || typeof s.name!=="string" || !s.v || typeof s.v!=="object" || Array.isArray(s.v) || !Array.isArray(s.owned) || !Array.isArray(s.flags)
      || !Array.isArray(s.rivals) || !Array.isArray(s.seen) || !Array.isArray(s.last) || !s.economy || typeof s.economy!=="object" || Array.isArray(s.economy)
      || !Array.isArray(saved.slots) || saved.slots.length!==3 || !saved.choice || typeof saved.choice!=="object" || Array.isArray(saved.choice)
      || !Array.isArray(saved.touched) || !Number.isInteger(saved.cursor) || saved.cursor<0 || saved.cursor>3
      || !Number.isInteger(saved.cut) || saved.cut<0 || saved.cut>5) throw Error("save");
    const c=this.resources.content[saved.lang];
    if (saved.slots.some(id=>id!==null && !c.actions.some(a=>a.id===id && (a.gen||1)===1))
      || (s.ending && !c.endings.some(e=>e.id===s.ending)) || (s.week===9 && !s.ending)) throw Error("save");
    if (["result","summary"].includes(saved.screen) && (!saved.report || saved.report.week!==s.week
      || !saved.pending || saved.pending.gen!==1 || saved.pending.week!==s.week+1)) throw Error("save");
    if (["graduation","teaser"].includes(saved.screen) && !s.ending) throw Error("save");
    if (["run","choice"].includes(saved.screen) && (saved.slots.includes(null) || s.ending)) throw Error("save");
    if (saved.screen==="run" && saved.cursor>=3 || saved.screen==="graduation" && saved.cut>=3
      || saved.touched.some(i=>!Number.isInteger(i)||i<0||i>2)) throw Error("save");
    if (["result","summary"].includes(saved.screen) && (!Array.isArray(saved.report.steps) || !Array.isArray(saved.report.news)
      || !saved.pending.v || !Array.isArray(saved.pending.flags)
      || saved.screen==="result" && saved.cut>=[saved.report.event,saved.report.incident,saved.report.bulletin].filter(Boolean).length)) throw Error("save");
    for (const key of Object.keys(this.snapshot())) if (key!=="version" && key!=="quickResults") this[key]=saved[key];
    this.quickResults=saved.quickResults===true;
    this.normalize();
  }
  save() {
    if (!this.s) return;
    try { this.storage?.setItem(DEMO_SAVE,JSON.stringify(this.snapshot())); this.notice=""; }
    catch { this.notice="이 브라우저에서는 저장할 수 없어요. 탭을 닫으면 진행이 사라질 수 있어요."; }
  }
  defaultName() { return ({ko:"키우",en:"Kiwoo",ja:"キウ"})[this.lang]; }
  start(name) {
    const cleaned=String(name ?? "").trim() || this.defaultName();
    const limit=/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(cleaned)?2:/[ぁ-ヿ一-龯]/.test(cleaned)?4:6;
    if (Array.from(cleaned).length>limit || /[\u0000-\u001f{}]/.test(cleaned)) return false;
    this.loadContent(); this.s=this.json("newGame",cleaned); this.resetDraft(); this.nameDraft=cleaned; this.screen="home"; this.save(); return true;
  }
  changeLanguage(lang) {
    if (!DEMO_LANGS.includes(lang) || lang===this.lang) return;
    const reverse=Object.fromEntries(Object.entries(this.table).map(([ko,v])=>[v,ko]));
    const next=this.resources.strings[lang] || {};
    const remap=value=> {
      if (Array.isArray(value)) return value.map(remap);
      if (value && typeof value==="object") return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,k==="name" || k==="nickname" ? v : remap(v)]));
      if (typeof value==="string") { const ko=reverse[value] || value; return next[ko] || ko; }
      return value;
    };
    this.s=remap(this.s); this.pending=remap(this.pending); this.report=remap(this.report); this.line=remap(this.line);
    this.lang=lang;
    if (!this.nameEdited) this.nameDraft=this.defaultName();
    this.loadContent(); this.save();
  }
  normalize() {
    if (!this.s) return;
    if ((this.s.v.collapse||0)>=6) this.slots[0]="ec_service";
    if (!this.slots.includes("ec_research")) delete this.s.economy.research;
  }
  editable(index) { return index>=0 && index<3 && !(index===0 && (this.s.v.collapse||0)>=6); }
  activities() {
    return this.c.actions.filter(a=>(a.gen||1)===1 && (a.requires||[]).every(id=>this.s.owned.includes(id))
      && (!a.id.startsWith("field_") || this.s.owned.includes(a.id.slice(6)))
      && a.id!=="ec_research" && (a.id!=="care_visit" || this.s.care?.resident));
  }
  setSlot(index,id) {
    if (this.screen!=="schedule" || !this.editable(index) || (id!==null && !this.activities().some(a=>a.id===id))) return false;
    this.slots[index]=id; this.normalize(); this.save(); return true;
  }
  nextEmptySlot(index) {
    return [1,2,3].map(offset=>(index+offset)%3).find(i=>!this.slots[i] && this.editable(i)) ?? -1;
  }
  canResearch() {
    return this.s.week>1 && this.c.nodes.some(n=>(n.gen||1)===1 && this.json("status",n.id,this.state())[0]==="ok");
  }
  reserve(index,id) {
    if (this.screen!=="schedule" || !this.editable(index) || !this.c.nodes.some(n=>n.id===id && (n.gen||1)===1)) return false;
    const state=this.json("operation","queue",id,this.state());
    if (!state) return false;
    this.s=state; this.slots=this.slots.map(x=>x==="ec_research"?null:x); this.slots[index]="ec_research"; this.save(); return true;
  }
  preview() { return this.json("preview",JSON.stringify(this.slots.filter(Boolean)),this.state(),JSON.stringify(this.choice)); }
  schedule() {
    if (!this.s || this.s.ending || this.s.week>8) return false;
    // 앱처럼 첫 주는 공부·일·쉬기가 미리 놓여 있다.
    if (this.s.week===1 && this.slots.every(id=>id===null)) this.slots=Object.keys(FIRST_TOUCH);
    this.screen="schedule"; this.normalize(); this.save(); return true;
  }
  begin() {
    if (this.screen!=="schedule" || this.slots.includes(null) || this.preview().issue
      || !API.canAfford(JSON.stringify(this.slots),this.state(),JSON.stringify(this.choice))) return false;
    this.cursor=0; this.touched=[]; this.screen="run"; this.save(); return true;
  }
  touchInfo() {
    const a=this.preview().actionSteps[this.cursor]?.a;
    return this.s.week===1 && a ? FIRST_TOUCH[a.id] || null : null;
  }
  activityArt(a) {
    return ({a_wiki:"icon_study",a_crawl:"ev_meme",a_chicken:"ev_chicken",a_homework:"ev_homework",a_meme:"ev_meme",a_sleep:"art_power",care_board:"art_notice",ec_notice:"art_notice",care_rain:"art_umbrellas"})[a.id] || "icon_"+a.kind;
  }
  touch() { if (this.screen==="run" && this.touchInfo() && !this.touched.includes(this.cursor)) { this.touched.push(this.cursor); this.save(); } }
  risk(step) { return (step.d.collapse||0)>0 || (step.d.heat||0)>=10 || (step.d.credits||0)<=-3; }
  familiar(step) {
    return (this.s.care?.seenActions?.[step.a.id]||0)>=2 && !step.a.id.startsWith("care_")
      && !["ec_research","ec_service"].includes(step.a.id) && !this.risk(step);
  }
  nextAction() {
    if (this.screen!=="run" || this.touchInfo() && !this.touched.includes(this.cursor)) return false;
    this.cursor++;
    if (this.cursor===3) this.completeActions();
    this.save(); return true;
  }
  completeActions() {
    this.screen="choice";
    if (this.s.week===8 && this.s.labChoices?.[7]) this.choice.fairTrack=this.s.labChoices[7];
    if (!this.preview().week && this.s.week!==8) this.commit();
  }
  fastForward() {
    if (this.screen!=="run" || this.touchInfo() || !this.familiar(this.preview().actionSteps[this.cursor])) return false;
    return this.nextAction();
  }
  showResults() {
    if (this.screen!=="run" && this.screen!=="result") return false;
    this.quickResults=true;
    if (this.screen==="run") { this.cursor=3; this.completeActions(); }
    else this.screen="summary";
    this.save();
    return true;
  }
  ready() {
    if (this.screen!=="choice" || this.cursor!==3 || this.preview().issue) return false;
    const week=this.preview().week;
    if (week && !week.options.some(o=>o.id===this.choice.option)) return false;
    return this.s.week!==8 || ["speed","evidence","neighbor"].includes(this.choice.fairTrack)
      && ["forecast","flyer","note"].includes(this.choice.fairSource) && ["first","compare","ask"].includes(this.choice.fairMethod);
  }
  commit() {
    if (!this.ready() || this.s.gen!==1 || this.s.week>8 || this.s.ending) return false;
    const state=JSON.parse(this.state());
    for (const cursor of this.touched) {
      const a=this.c.actions.find(x=>x.id===this.slots[cursor]), flag=`firstTouch.${cursor}.${a.kind}`;
      if (!state.flags.includes(flag)) state.flags.push(flag);
    }
    const result=this.json("runWeek",JSON.stringify(this.slots),JSON.stringify(state),Date.now(),JSON.stringify(this.choice));
    if (!result.r) return false;
    this.pending=result.s; this.report=result.r; this.cut=0; this.screen=this.cards().length && !this.quickResults?"result":"summary"; this.save(); return true;
  }
  cards() { return [this.report?.event,this.report?.incident,this.report?.bulletin].filter(Boolean); }
  nextResult() { if (this.screen!=="result") return false; if (++this.cut>=this.cards().length) this.screen="summary"; this.save(); return true; }
  finish() {
    if (this.screen!=="summary" || !this.pending) return false;
    this.s=this.pending; this.resetDraft();
    if (!this.s.ending && this.s.last.length===3) this.slots=this.s.last.map(id=>this.activities().some(a=>a.id===id)?id:null);
    this.normalize(); this.screen=this.s.ending?"graduation":"home"; this.save(); return true;
  }
  nextGraduation() { if (this.screen!=="graduation") return false; if (++this.cut===3) this.screen="teaser"; this.save(); return true; }
  talk(id) {
    if (this.screen!=="home" || !this.c.talks.some(t=>t.id===id) || !API.canTalk(this.state())) return false;
    const result=this.json("talk",id,this.state()); this.s=result.s; this.line=result.line; this.save(); return true;
  }
  care(key,value) {
    if (this.screen!=="home") return false;
    const state=this.json("careRespond",key,value,this.state());
    if (!state) return false;
    this.s=state; this.save(); return true;
  }
  press(id,value) {
    if (this.screen!=="home") return false;
    const state=this.json("pressAnswer",id,value,this.state());
    if (!state) return false;
    this.s=state; this.save(); return true;
  }
}
globalThis.WebDemo=WebDemo;
