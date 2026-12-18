import assert from "node:assert/strict";
import { act, createElement, Fragment, useState } from "react";
import { Window } from "happy-dom";
import { createServer } from "vite";

const dom = new Window({ url: "http://localhost:5173/" });
const names = ["window", "document", "navigator", "localStorage", "Event", "CustomEvent", "HTMLElement", "Element", "Node", "ResizeObserver", "IS_REACT_ACT_ENVIRONMENT"] as const;
const previous = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : dom[name as keyof Window] });
Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Windows NT 10.0" });
const chatHarness = { turns:0, cancels:0, manualSends:0, level:null as null | ((level:number) => void), reply:null as null | ((value: unknown) => void), reject:null as null | ((error: Error) => void), resolve:null as null | ((value: unknown) => void), ready:null as null | (()=>void), delayReady:false };
Object.assign(globalThis, { __calmChatHarness:chatHarness });
const mocks: Record<string, string> = {
  "/lib/aiChat.ts": 'export const boundVoiceResources=x=>x;export const buildSafeChatContext=x=>x;export const sendChatMessage=()=>new Promise(resolve=>{globalThis.__calmChatHarness.reply=resolve;});',
  "/lib/audioRecorder.ts": 'const h=globalThis.__calmChatHarness;export const audioRecorder={isRecording:()=>true,stop:async()=>{h.manualSends++;const result={audio:new Blob(["capture"],{type:"audio/wav"}),durationMs:700};h.resolve?.(result);return result;},addLevelListener:callback=>{h.level=callback;return()=>{h.level=null;};},recordTurn:config=>{h.turns++;h.ready=config.onRecordingStarted;if(!h.delayReady)h.ready?.();return new Promise((resolve,reject)=>{h.resolve=resolve;h.reject=reject;});},cancel:()=>{h.cancels++;h.reject?.(new Error("Recording cancelled"));h.reject=null;}};',

  "/auth/authContext.ts": 'export const useAuth=()=>({session:null,loading:false,error:null,loginWithGoogle:async()=>{},logout(){}});',
  "/auth/auth.ts": 'export const isTauri=()=>true; export const getSession=()=>null; export const AUTH_CHANGE_EVENT="auth";',
  "/hooks/useAccountProfile.ts": 'export const useAccountProfile=()=>({name:"Test Person",picture:""});',
  "/lib/accountPreferences.ts": 'let prefs={silenceTimeout:1500};export const PREFERENCES_CHANGED_EVENT="preferences";export const getAccountPreferences=()=>prefs;export const saveAccountPreferences=value=>{prefs={...prefs,...value};};',
  "/components/dashboard/ProfileEditor.tsx": 'import React from "react";export const ProfileEditor=()=>React.createElement("div",{"data-test-feature":"profile"},"Edit profile");',
};
for (const [file, name] of [["ScheduleNotificationSettings", "ScheduleNotificationSettings"], ["OverlayShortcutSettings", "OverlayShortcutSettings"], ["StartupSettings", "StartupSettings"], ["AppUpdateSettings", "AppUpdateSettings"]]) mocks[`/components/dashboard/${file}.tsx`] = `import React from "react";export const ${name}=()=>React.createElement("div",{"data-test-feature":"${name}"},"${name}");`;
mocks["/android/AndroidAssistantSetup.tsx"] = 'import React from "react";export const AndroidAssistantSetup=()=>React.createElement("div",{"data-test-feature":"AndroidAssistantSetup"},"Android setup");';
mocks["/components/reliability/AccountPanel.tsx"] = 'import React from "react";export const AccountPanel=()=>React.createElement("div",{"data-test-feature":"AccountPanel"},"Cloud sync, usage and account management");';
const server = await createServer({ mode:"development", cacheDir:"node_modules/.vite-calm-ui", optimizeDeps:{noDiscovery:true,entries:[],include:[]}, server:{middlewareMode:true,hmr:false,ws:false}, appType:"custom", plugins:[{name:"alfred-calm-ui-fixtures",enforce:"pre",resolveId(id){const key=Object.keys(mocks).find(key=>id.replace(/\.tsx?$/, "").endsWith(key.replace(/\.tsx?$/, ""))||id.replace(/\.tsx?$/, "").endsWith(key.slice(key.lastIndexOf("/")).replace(/\.tsx?$/, "")));if(key)return "\0calm:"+key;},load(id){if(id.startsWith("\0calm:"))return mocks[id.slice(6)];}}] });
const { createRoot } = await import("react-dom/client");
const root = createRoot(document.body.appendChild(document.createElement("div")));
const render = async (Component: Parameters<typeof createElement>[0], props: object = {}) => act(async () => { root.render(createElement(Component,props)); });
const click = async (selector: string) => act(async () => { const button=document.querySelector<HTMLButtonElement>(selector);assert.ok(button,selector);button.click(); });
try {
  const { SettingsView } = await server.ssrLoadModule("/src/components/dashboard/SettingsView.tsx");
  await render(SettingsView);
  assert.equal(document.querySelectorAll("[data-settings-screen]").length,6);
  assert.equal(document.querySelectorAll("[data-test-feature]").length,0,"Settings opens a category menu, not hidden or collapsed forms");
  for (const [screen,selector] of [["account","[data-test-feature=profile]"],["voice","#voice-silence-timeout"],["reminders","[data-test-feature=ScheduleNotificationSettings]"],["desktop","[data-test-feature=OverlayShortcutSettings]"],["storage","[data-test-feature=AccountPanel]"],["about","[data-test-feature=AppUpdateSettings]"]]) {
    await click(`[data-settings-screen="${screen}"]`);
    assert.ok(document.querySelector(selector),screen+" opens its existing controls");
    assert.equal(document.querySelector(".settings-screen-menu"),null);
    assert.equal(document.activeElement,document.querySelector(".settings-screen-header h3"),"Screen heading gets focus");
    const back=new dom.Event("alfred:back",{cancelable:true});await act(async()=>window.dispatchEvent(back));
    assert.equal(back.defaultPrevented,true,"Back stays within Settings");
    assert.ok(document.querySelector(".settings-screen-menu"));
    assert.equal(document.activeElement,document.querySelector(`[data-settings-screen="${screen}"]`),"Back restores menu focus");
  }
  await click('[data-settings-screen="voice"]');
  const pause=document.querySelector<HTMLSelectElement>("#voice-silence-timeout")!;
  await act(async()=>{pause.value="2500";pause.dispatchEvent(new dom.Event("change",{bubbles:true}));});
  assert.match(document.body.textContent!,/Voice pause saved/);
  await click('[aria-label="Back to Settings"]');
  Object.defineProperty(navigator,"userAgent",{configurable:true,value:"Android"});
  await render(SettingsView,{key:"android"});
  assert.ok(document.querySelector('[data-settings-screen="android"]'));
  assert.equal(document.querySelector('[data-settings-screen="desktop"]'),null);
  await click('[data-settings-screen="android"]');assert.ok(document.querySelector('[data-test-feature="AndroidAssistantSetup"]'));

  const { DesktopNav } = await server.ssrLoadModule("/src/components/DesktopNav.tsx");
  let destination="";
  await render(DesktopNav,{active:"home",onNavigate:(value:string)=>{destination=value;}});
  assert.equal(document.querySelector('[aria-label="Workspace"]'),null);
  assert.equal(document.querySelectorAll('button[aria-label="Settings"]').length,1,"Settings has one desktop entry point");
  assert.equal(document.querySelector('.desktop-app-links [aria-label="Settings"]'),null);
  assert.ok(document.querySelector('.desktop-profile button[aria-label="Settings"]'));
  assert.doesNotMatch(document.querySelector('.desktop-profile')!.textContent!,/Personal workspace/);
  for(const name of ["Today","Schedule","Tasks","Notes","Assistant","Settings"]) {await click(`button[aria-label="${name}"]`);assert.ok(destination);}
  assert.equal(destination,"settings");
  await render(DesktopNav,{active:"settings",onNavigate:(value:string)=>{destination=value;}});
  assert.equal(document.querySelector('.desktop-settings-button')!.getAttribute("aria-current"),"page");

  const { UpcomingView } = await server.ssrLoadModule("/src/components/dashboard/UpcomingView.tsx");
  let fail=true;
  const long="A very long title that should remain readable when the Android cards stack, including several project details and action items";
  let added="";
  const upcoming={mobileLayout:false,scheduleItems:[{time:"23:59",topic:long,date:"2026-11-30"}],priorityTasks:[{_id:"one",task:long,priority:"high"}],onAddNote:()=>{added="note";},onAddTask:()=>{added="task";},onAddSchedule:()=>{added="schedule";},onOpenFocusSession:()=>{added="focus";}};
  await render(UpcomingView,upcoming);
  assert.equal(document.querySelector('[aria-label="Quick add"]'),null,"Desktop exposes direct actions");
  assert.equal(document.querySelectorAll('.overview-desktop-actions button').length,4);
  for (const [label, action] of [["New note","note"],["New schedule","schedule"],["New task","task"],["Open focus session","focus"]]) {
    await click(`.overview-desktop-actions [aria-label="${label}"]`);
    assert.equal(added,action,"Desktop actions open the matching feature directly");
  }
  upcoming.mobileLayout=true;
  await render(UpcomingView,upcoming);
  assert.equal(document.querySelector(".upcoming-schedule-card-topic")!.textContent,long);
  assert.equal(document.querySelector(".upcoming-task-text")!.textContent,long);
  assert.equal(document.querySelector("#upcoming-quick-note"),null,"Dashboard uses quick actions instead of the capture pill");
  for(const [index,action] of ["note","schedule","task","focus"].entries()) {
    await click('[aria-label="Quick add"]');
    assert.equal(document.querySelector('[aria-label="Quick add"]')!.getAttribute("aria-expanded"),"true");
    assert.equal(document.activeElement,document.querySelector('.overview-quick-actions button'));
    assert.ok([...document.querySelectorAll('.overview-quick-actions button')].every(button=>button.getAttribute('aria-label') && !button.textContent?.trim()),'Android actions are accessible icon-only controls');
    await act(async()=>document.querySelectorAll<HTMLButtonElement>('.overview-quick-actions button')[index].click());
    assert.equal(added,action);assert.equal(document.querySelector('[aria-label="Quick add"]')!.getAttribute("aria-expanded"),"false");
  }
  await click('[aria-label="Quick add"]');
  await act(async()=>window.dispatchEvent(new dom.KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true})));
  assert.equal(document.activeElement,document.querySelector('[aria-label="Quick add"]'));
  assert.equal(document.querySelector('[aria-label="Quick add"]')!.getAttribute("aria-expanded"),"false");
  await click('[aria-label="Quick add"]');
  const back=new dom.Event('alfred:back',{cancelable:true});await act(async()=>window.dispatchEvent(back));
  assert.equal(back.defaultPrevented,true);assert.equal(document.querySelector('[aria-label="Quick add"]')!.getAttribute("aria-expanded"),"false");
  await click('[aria-label="Quick add"]');
  await act(async()=>document.body.dispatchEvent(new dom.PointerEvent('pointerdown',{bubbles:true})));
  assert.equal(document.querySelector('[aria-label="Quick add"]')!.getAttribute("aria-expanded"),"false");

  // Today displays the three most urgent tasks, while preserving checked rows.
  const todayTasks = Array.from({length:8},(_,i)=>({_id:`task-${i}`,task:`Task ${i}`,priority:["normal","low","high","urgent","medium","low","normal","urgent"][i],completed:i===7}));
  const todayEvents = Array.from({length:7},(_,i)=>({_id:`event-${i}`,time:`${String(i+10).padStart(2,"0")}:00`,topic:`Event ${i}`,date:"2026-12-11"}));
  const todayNotes = Array.from({length:4},(_,i)=>({_id:`note-${i}`,title:`Note ${i}`,content:"<p>A real saved note.</p>"}));
  let completedTask=""; let openedNote=""; let openedEvent="";
  const todayProps={...upcoming,mobileLayout:false,scheduleItems:todayEvents,priorityTasks:todayTasks,recentNotes:todayNotes,currentMinutes:600,
    onOpenSchedule:(item:{_id:string})=>{openedEvent=item._id;},onToggleTaskComplete:(id:string)=>{completedTask=id;},onOpenNote:(note:{_id:string})=>{openedNote=note._id;}};
  await render(UpcomingView,todayProps);
  assert.match(document.querySelector('.today-next-up')!.textContent!,/Next up at 10:00Event 0Starting now/);
  await render(UpcomingView,{...todayProps,scheduleItems:todayEvents.map((item,i)=>i<2 ? {...item,endTime:`${String(i+11).padStart(2,'0')}:00`} : item)});
  assert.match(document.querySelector('.today-next-up time')!.textContent!,/10:00 – 11:00 AM/);
  assert.equal(document.querySelector('.today-event-row .today-event-end')!.textContent,'Ends12:00');
  assert.equal(document.querySelectorAll('.today-event-end').length,1,'Events without an end time have no end label');
  await render(UpcomingView,todayProps);
  await click('.today-next-up'); assert.equal(openedEvent,'event-0');
  await click('.today-event-row'); assert.equal(openedEvent,'event-1');
  assert.equal(document.querySelectorAll('.today-event-row').length,6,'Later today includes every remaining event');
  assert.equal(document.querySelectorAll('.today-task-row').length,3,'Only the three most urgent tasks are shown');
  assert.match(document.querySelector('.today-tasks')!.textContent!,/7 open/);
  assert.deepEqual([...document.querySelectorAll('.today-task-row .upcoming-task-text')].map(el=>el.textContent),['Task 3','Task 7','Task 2'],'Urgent tasks precede high, medium, low and normal');
  assert.equal(document.querySelector('.today-tasks h3')!.textContent,'To do');
  assert.ok(document.querySelector('.today-task-row.is-completed input:checked'),'Completed task stays checked and styled');
  await render(UpcomingView,{...todayProps,priorityTasks:todayTasks.map(task=>({...task,completed:true}))});
  assert.equal(document.querySelectorAll('.today-task-row.is-completed').length,3,'Completing tasks keeps the same three rows visible');
  assert.match(document.querySelector('.today-tasks')!.textContent!,/0 open/);
  await click('[aria-label="Reopen task: Task 2"]');assert.equal(completedTask,'task-2');
  await render(UpcomingView,todayProps);
  await click('[aria-label="Complete task: Task 2"]');assert.equal(completedTask,'task-2');
  assert.equal(document.querySelectorAll('.today-note-card').length,3);
  await click('[aria-label="Open note: Note 0"]');assert.equal(openedNote,'note-0');
  assert.equal(document.querySelector('.today-notes .overview-inline-action'),null,'Recent notes has no redundant All notes action');
  assert.equal(document.querySelector('.today-notes h3')!.textContent,'Recent notes');
  await click('.today-tasks-expand');
  assert.equal(document.querySelectorAll('.today-task-row').length,todayTasks.length,'Expanded dashboard exposes every task');
  assert.equal(document.querySelector('.today-tasks-expand')!.getAttribute('aria-expanded'),'true');
  assert.ok(document.querySelector('.today-tasks.is-expanded'));
  await click('.today-tasks-expand');
  assert.equal(document.querySelectorAll('.today-task-row').length,3,'Collapse restores three tasks');
  for(const mobileLayout of [false,true]) {
    await render(UpcomingView,{...todayProps,mobileLayout,priorityTasks:[todayTasks[0],todayTasks[1]]});
    assert.ok(document.querySelector('[aria-label="Complete task: Task 0"]'),'Normal priority tasks remain eligible');
    assert.equal(document.querySelectorAll('.today-task-row').length,2,'Short lists show every task');
    await render(UpcomingView,{...todayProps,mobileLayout,scheduleItems:[]});
    assert.match(document.body.textContent!,/Nothing scheduled todayYour time is free. Pick a task below./);
    assert.ok(document.querySelector('.today-tasks-anchor.is-full-width'));
    await render(UpcomingView,{...todayProps,mobileLayout,priorityTasks:[]});
    assert.match(document.querySelector('.today-tasks-done')!.textContent!,/All tasks doneAdd one with the new task button./);
    await render(UpcomingView,{...todayProps,mobileLayout,priorityTasks:[],scheduleItems:[]});
    assert.match(document.body.textContent!,/A clear dayNothing scheduled and no open tasks./);
    await render(UpcomingView,{...todayProps,mobileLayout,recentNotes:[],scheduleItems:todayEvents.slice(0,1)});
    assert.equal(document.querySelector('.today-later'),null);
    assert.equal(document.querySelector('.today-notes'),null);
    await render(UpcomingView,{...todayProps,mobileLayout,recentNotes:[],scheduleItems:[],priorityTasks:[]});
    assert.equal(document.querySelectorAll('.overview-empty-card').length,3);
    assert.equal(document.querySelectorAll('.overview-action-dock button').length,1);
    assert.ok(document.querySelector('[aria-label="Open focus session"]'));
  }

  const { DashboardHeader } = await server.ssrLoadModule('/src/components/dashboard/DashboardHeader.tsx');
  for(const name of ['Shashwat Singh','asdasdasdasdasdad','A'.repeat(180),'  asdasdasdasdasdad Singh','']) {
    await render(DashboardHeader,{activeView:'home',homeName:name,onRefresh(){}});
    const greeting=document.querySelector('.dashboard-greeting')!;
    assert.ok(greeting.textContent!.endsWith(name.trim().split(/\s+/)[0]||'there'));
    assert.equal(greeting.getAttribute('title'),greeting.textContent,'Full greeting remains available when visually clamped');
    assert.ok(document.querySelector('.dashboard-title-actions .alfred-sync-button'),'Refresh stays in its own fixed action group');
    assert.equal(document.querySelector('.overview-subtitle'),null);
  }
  const { QuickCapture } = await server.ssrLoadModule("/src/components/dashboard/QuickCapture.tsx");
  fail=true;
  await render(QuickCapture, { onSave: async () => { if(fail)throw Error("Unavailable"); } });
  const capture=document.querySelector<HTMLInputElement>('.workspace-quick-capture input')!;
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype,"value")!.set!.call(capture,"Keep this note draft");capture.dispatchEvent(new dom.Event("input",{bubbles:true}));});
  await act(async()=>document.querySelector("form")!.dispatchEvent(new dom.Event("submit",{bubbles:true,cancelable:true})));
  assert.equal(capture.value,"Keep this note draft","Notes capture preserves its draft after a failed save");
  fail=false;
  await act(async()=>document.querySelector("form")!.dispatchEvent(new dom.Event("submit",{bubbles:true,cancelable:true})));
  assert.equal(capture.value,"");
  const { default: Chat } = await server.ssrLoadModule("/src/components/Chat.tsx");
  const { AndroidAppHeader } = await server.ssrLoadModule("/src/components/AndroidAppHeader.tsx");
  let homeVisits=0;
  function SharedAssistant() {
    const [target,setTarget]=useState<HTMLDivElement|null>(null);
    return createElement(Fragment,null,createElement(AndroidAppHeader,{assistantActive:true,onGoHome:()=>{homeVisits++;},onAssistantHeaderMount:setTarget}),createElement(Chat,{androidHeaderTarget:target}));
  }
  await render(SharedAssistant);
  await click('.android-header-home');
  assert.equal(homeVisits,1,"Centered Android brand opens the Dashboard");
  assert.ok(document.querySelector('.chat-start-logo .alfred-bow-loader.is-static'),"Initial screen reuses the loader bow without the loading animation");
  assert.equal(document.querySelector('.chat-start-waveform'),null);
  assert.equal(document.querySelector('.chat-voice-hero-target'),null,"Voice control stays available on the initial screen");
  assert.deepEqual(Array.from(document.querySelectorAll('.chat-actions-group .chat-action-btn')).map(button=>button.getAttribute('aria-label')),['Voice Mode','New chat'],"Voice precedes new chat in the header");
  for (const button of document.querySelectorAll('.chat-top-header .chat-action-btn')) {
    assert.equal(button.hasAttribute('title'),false,"Header actions do not create a second native tooltip");
  }
  const draft=document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Ask Alfred"]')!;
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.HTMLTextAreaElement.prototype,"value")!.set!.call(draft,"Keep this question");draft.dispatchEvent(new dom.Event("input",{bubbles:true}));});
  await click('.chat-bow-toggle');
  assert.equal(chatHarness.turns,1,"Clicking the initial bow starts hands-free recording");
  assert.ok(document.querySelector(".chat-voice-start-screen"));
  const bow=()=>document.querySelector<HTMLButtonElement>('.chat-bow-toggle')!;
  assert.ok(bow().classList.contains('state-listening'));
  assert.ok(bow().querySelector('.alfred-bow-loader.is-static'),"Voice states keep the same bow");
  assert.equal(bow().getAttribute('aria-pressed'),'true');
  await click('[aria-label="Mute microphone"]');
  assert.ok(bow().classList.contains('muted'),"Muted voice has a distinct bow color");
  await act(async()=>chatHarness.level?.(1));
  assert.ok(bow().classList.contains('muted'),"Audio events do not override muted color");
  assert.equal(document.querySelector("textarea"),null,"Voice mode has no typing field");
  assert.ok(document.querySelector(".assistant-live-wave"),"Voice controls include a reactive waveform");
  assert.equal(document.querySelectorAll(".chat-voice-mode-action-btn").length,1);
  assert.equal(document.querySelector('button[aria-label="Exit Voice Mode"]'),null);
  await click(".chat-bow-toggle");
  assert.equal(document.querySelector(".chat-voice-start-screen"),null);
  assert.equal(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Ask Alfred"]')!.value,"Keep this question");
  assert.ok(chatHarness.cancels>0,"Exiting voice mode stops capture");
  assert.equal(document.querySelector(".chat-bow-toggle")?.getAttribute("aria-pressed"),"false","Clicking the initial bow stops voice and resets its color");
  await act(async()=>document.querySelector("form")!.dispatchEvent(new dom.Event("submit",{bubbles:true,cancelable:true})));
  assert.ok(document.querySelector(".Chat.has-active-conversation"));
  assert.equal(document.querySelector(".chat-bow-toggle"),null,"The interactive bow only appears on the initial screen");
  assert.ok(document.querySelector('.chat-top-header button[aria-label="New chat"]'));
  assert.ok(document.querySelector('.chat-top-header button[aria-label="Voice Mode"]'),"Android retains both toolbar actions while a reply is pending");
  await act(async()=>chatHarness.reply?.({message:{content:"Fixture reply"}}));
  await click('button[aria-label="Voice Mode"]');
  assert.equal(chatHarness.turns,2);
  assert.ok(document.querySelector('.chat-top-header button[aria-label="New chat"]'));
  assert.ok(document.querySelector('.chat-top-header button[aria-label="Stop Voice Mode"]'),"Toolbar remains available during an active voice conversation");
  assert.ok(document.querySelector('.chat-top-header .chat-voice-mode-action-btn .voice-waveform'),"The toggle itself displays live voice status");
  assert.equal(document.querySelector('.chat-voice-status'),null,"No duplicate header indicator");
  assert.equal(document.querySelector('.chat-body-content .chat-voice-status'),null,"Voice status cannot add a row above the messages");
  const headerWave=()=>document.querySelector('.chat-top-header .voice-waveform')!;
  await act(async()=>chatHarness.level?.(0));
  const headerRest=headerWave().querySelector('line')!.getAttribute('y1');
  await act(async()=>chatHarness.level?.(0.15));
  const quietSpeech=Number(headerWave().querySelector('line')!.getAttribute('y1'));
  await act(async()=>chatHarness.level?.(0.9));
  assert.ok(Number(headerWave().querySelector('line')!.getAttribute('y1'))<quietSpeech,'Louder microphone input increases header waveform amplitude');
  await act(async()=>chatHarness.level?.(0));
  assert.equal(headerWave().querySelector('line')!.getAttribute('y1'),headerRest,'Silence returns header bars to rest');
  await click('[aria-label="Mute microphone"]');
  assert.ok(document.querySelector('.chat-top-header .lucide-mic-off'),'Muted header uses the microphone-off icon');
  assert.equal(document.querySelector('.chat-top-header .voice-waveform'),null,'Muted header has no listening animation');
  await act(async()=>chatHarness.level?.(1));
  assert.equal(document.querySelector('.chat-top-header .voice-waveform'),null,'Microphone levels cannot activate the muted status');
  await click('[aria-label="Unmute microphone"]');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,300));});
  for (const platform of ['Android','Windows NT 10.0']) {
    Object.defineProperty(navigator,'userAgent',{configurable:true,value:platform});
    for(let turn=0;turn<2;turn++) {
      const turns=chatHarness.turns;
      await act(async()=>chatHarness.resolve?.({audio:new Blob(['capture'],{type:'audio/wav'}),durationMs:700}));
      assert.ok(document.querySelector('.state-thinking'),'Reply waits in Thinking');
      chatHarness.delayReady=true;
      await act(async()=>chatHarness.reply?.({message:{content:'Continuous reply '+turn}}));
      await act(async()=>{await new Promise(resolve=>setTimeout(resolve,450));});
      assert.equal(chatHarness.turns,turns+1,'Each reply automatically requests the next recording on '+platform);
      assert.ok(document.querySelector('.state-starting'),'Microphone startup does not falsely show Listening');
      await act(async()=>chatHarness.ready?.());
      assert.ok(document.querySelector('.state-listening .voice-waveform[data-active="true"]'),'Listening appears after capture is ready');
    }
  }
  chatHarness.delayReady=false;
  const beforeManualReply=chatHarness.turns;
  await click('button[aria-label="Send voice message"]');
  assert.equal(chatHarness.manualSends,1,'Manual Send finalizes one recording');
  assert.equal(document.querySelector<HTMLButtonElement>('[aria-label="Send voice message"]')!.disabled,true,'Send is disabled while preparing or thinking');
  await act(async()=>chatHarness.reply?.({message:{content:'Manual voice reply'}}));
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,450));});
  assert.equal(chatHarness.turns,beforeManualReply+1,'Capture resumes after manual Send without leaving voice mode');
  assert.equal(document.querySelector('textarea'),null);
  await click('button[aria-label="Switch to typing mode"]');
  assert.ok(document.querySelector('textarea[aria-label="Ask Alfred"]'),'Keyboard switch restores the typing composer');
  assert.equal(document.activeElement,document.querySelector('textarea'),'Switching to typing focuses the draft');
  await click('button[aria-label="Switch to voice mode"]');
  await act(async()=>chatHarness.reject?.(new Error('Microphone unavailable')));
  assert.ok(document.querySelector('.chat-voice-mode-action-btn.state-error'),'Error state stays on the same control');
  await click('button[aria-label="Stop Voice Mode"]');
  assert.equal(document.querySelector('.chat-voice-mode-action-btn')!.getAttribute('aria-pressed'),'false','The error state toggles off rather than silently starting another session');
  await click('button[aria-label="Voice Mode"]');
  await act(async()=>chatHarness.resolve?.({audio:new Blob(['capture'],{type:'audio/wav'}),durationMs:700}));
  assert.ok(document.querySelector('.chat-voice-mode-action-btn.state-thinking'));
  assert.equal(document.querySelector<HTMLButtonElement>('.chat-voice-mode-action-btn')!.disabled,false,'Thinking never disables the stop action');
  await click('button[aria-label="Stop Voice Mode"]');
  await act(async()=>chatHarness.reply?.({message:{content:'Reply after stopping voice'}}));
  assert.equal(document.querySelector('.chat-voice-mode-action-btn')!.getAttribute('aria-pressed'),'false','A late reply cannot reactivate voice mode');
  await click('button[aria-label="New chat"]');
  assert.equal(document.querySelector(".Chat.has-active-conversation"),null);
  assert.ok(document.querySelector('button[aria-label="Voice Mode"]'));

  console.log("PASS: Settings, dashboard quick actions and dismissal, long greetings, notes capture retry, and Android conversation actions.");
} finally {
  await act(async()=>root.unmount());await server.close();await dom.happyDOM.abort();Reflect.deleteProperty(globalThis,"__calmChatHarness");
  for(const [name,descriptor] of previous) {if(descriptor)Object.defineProperty(globalThis,name,descriptor);else Reflect.deleteProperty(globalThis,name);}
}
