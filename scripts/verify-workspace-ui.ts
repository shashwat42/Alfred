import assert from "node:assert/strict";
import { act, createElement, Fragment, useState, type ReactNode } from "react";
import { Window } from "happy-dom";
import { createServer } from "vite";
import { indexedDB } from "fake-indexeddb";
import type { useTasks as TasksHook } from "../src/hooks/useTasks.ts";
import type { useSchedule as ScheduleHook } from "../src/hooks/useSchedule.ts";

const dom = new Window({ url: "http://localhost:5173/" });
const names = ["window", "document", "navigator", "localStorage", "indexedDB", "Event", "CustomEvent", "HTMLElement", "Element", "Node", "ResizeObserver", "IS_REACT_ACT_ENVIRONMENT"] as const;
const saved = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
const originalFetch = globalThis.fetch;
for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : name === "indexedDB" ? indexedDB : dom[name as keyof Window] });
Object.defineProperty(document, "queryCommandState", { value: () => false });
let copied = "";
Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { copied = text; } } });
const server = await createServer({ mode: "development", cacheDir: "node_modules/.vite-workspace-ui", optimizeDeps: { noDiscovery: true, entries: [], include: [] }, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
const { createRoot } = await import("react-dom/client");
document.body.innerHTML = '<div id="root"></div>'; const appRoot = createRoot(document.getElementById("root")!);
const { ConfirmationHost } = await server.ssrLoadModule("/src/components/dialogs/ConfirmationHost.tsx");
const root = {
  render: (node: ReactNode) => appRoot.render(createElement(Fragment, null, createElement(ConfirmationHost), node)),
  unmount: () => appRoot.unmount(),
};
const answerConfirmation = async (accept: boolean) => act(async () => {
  const dialog = document.querySelector<HTMLDialogElement>(".confirmation-dialog");
  assert.ok(dialog?.open, "A styled native confirmation opens before a destructive action");
  dialog.querySelector<HTMLButtonElement>(accept ? ".danger" : ".structured-dialog-actions button")!.click();
});
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
try {
  const { NotesView } = await server.ssrLoadModule("/src/components/dashboard/NotesView.tsx");
  const note = { _id: "one", title: "Test", content: "<p>Today I wanted</p><p>Hello</p><p>Third line</p><p>Hidden line</p>" };
  let left = 0, saves = 0, fail = true;
  const props = { notes: [note], activeNote: note, onSelectNote() {}, onDeleteNote: async () => true, onBackToList: () => { left++; }, onSaveNote: async (value: { content: string }) => { saves++; return fail ? null : { ...note, ...value }; } };
  await act(async () => root.render(createElement(NotesView, props))); await settle();
  const formatting = () => document.querySelector<HTMLElement>("#note-formatting")!;
  assert.equal(formatting().hidden, true);
  await act(async () => document.querySelector<HTMLButtonElement>(".note-format-toggle")!.click());
  assert.equal(formatting().hidden, false);
  assert.doesNotMatch(document.querySelector('.note-format-size-label')?.textContent || "", /Text size|Aa/);
  await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Copy content"]')!.click());
  assert.equal(copied, "Today I wanted\nHello\nThird line\nHidden line");
  assert.equal(document.querySelector('.note-format-sidebar [role="toolbar"]')!.getAttribute("aria-orientation"), "vertical");
  Object.defineProperty(formatting(), "clientHeight", { configurable: true, value: 220 });
  await act(async () => window.dispatchEvent(new Event("resize")));
  assert.equal(formatting().querySelectorAll("[data-format-action]").length, 2, "A short toolbar reserves space for overflow");
  await act(async () => document.querySelector<HTMLButtonElement>(".note-format-more")!.click());
  assert.equal(document.querySelectorAll("#note-format-overflow [data-format-action]").length, 9, "Remaining icons are available in the three-dot popover");
  await act(async () => document.querySelector<HTMLButtonElement>('#note-format-overflow [data-format-action="font-size"]')!.click());
  assert.equal(document.querySelectorAll("#note-font-sizes button").length, 7);
  assert.equal(document.querySelector("#note-format-overflow"), null);
  await act(async () => document.querySelector("#note-font-sizes button")!.dispatchEvent(new dom.KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  assert.equal(formatting().hidden, false, "Escape closes the font popover before the sidebar");
  await act(async () => document.querySelector<HTMLButtonElement>(".note-format-more")!.click());
  await act(async () => document.querySelector("#note-format-overflow button")!.dispatchEvent(new dom.KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  assert.equal(document.querySelector("#note-format-overflow"), null); assert.equal(formatting().hidden, false);
  Object.defineProperty(formatting(), "clientHeight", { configurable: true, value: 900 });
  await act(async () => window.dispatchEvent(new Event("resize")));
  assert.equal(formatting().querySelectorAll("[data-format-action]").length, 11);
  assert.equal(document.querySelector(".note-format-more"), null, "Tall toolbars show all icons in one column");
  assert.equal(formatting().tagName, "ASIDE", "Formatting is a sidebar beside the canvas");
  assert.equal(formatting().parentElement, document.querySelector(".note-editor-workspace"));
  await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Close formatting sidebar"]')!.click());
  assert.equal(formatting().hidden, true);
  assert.equal(document.activeElement, document.querySelector(".note-format-toggle"));
  await act(async () => document.querySelector<HTMLButtonElement>(".note-format-toggle")!.click());
  await act(async () => document.querySelector(".note-format-sidebar button")!.dispatchEvent(new dom.KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  assert.equal(formatting().hidden, true, "Escape closes the sidebar");
  await act(async () => document.querySelector<HTMLButtonElement>(".note-format-toggle")!.click());
  await act(async () => document.querySelector<HTMLButtonElement>(".note-format-toggle")!.click());
  assert.equal(formatting().hidden, true, "Header toggle closes the sidebar");
  const editor = document.querySelector<HTMLElement>(".note-editor-rich-canvas")!;
  await act(async () => { editor.innerHTML = "<p>Unsaved edit</p>"; editor.dispatchEvent(new dom.Event("input", { bubbles: true })); });
  await act(async () => window.dispatchEvent(new Event("alfred:back", { cancelable: true }))); await settle();
  assert.equal(saves, 1); assert.equal(left, 0, "A failed save keeps the editor open");
  fail = false;
  await act(async () => window.dispatchEvent(new Event("alfred:back", { cancelable: true }))); await settle();
  assert.equal(left, 1, "Back waits for a successful save");
  await act(async () => root.render(createElement(NotesView, { ...props, activeNote: null }))); await settle();
  const lines = [...document.querySelectorAll(".note-rich-preview p")].map(line => line.textContent);
  assert.deepEqual(lines, ["Today I wanted", "Hello", "Third line", "Hidden line"], "Gallery previews retain enough lines to fill the restored cards");
  const { sanitizedNotePreview } = await server.ssrLoadModule("/src/lib/notePreview.ts");
  const rich = document.createElement("div");
  rich.innerHTML = sanitizedNotePreview('<p><strong>Bold</strong> <em>Italic</em> <u>Underline</u></p><ul><li>List</li></ul><font size="5" color="#ff8589">Legacy style</font><span style="font-size:24px;color:rgb(1, 2, 3)">Sized</span><script>bad()</script><style>body{display:none}</style><img src=x onerror="bad()"><a href="javascript:bad()" onclick="bad()">Link</a>');
  assert.ok(rich.querySelector("strong,em,u,ul li"));
  assert.equal(rich.querySelector("font")!.style.fontSize,"24px");
  assert.equal(rich.querySelector("span[style]")!.style.fontSize,"24px");
  assert.equal(rich.querySelector("script,style,img,[onclick],[onerror],[href]"),null,"Note previews cannot execute scripts or load stored media/URLs");
  assert.equal(sanitizedNotePreview("First\nSecond"),"First\nSecond","Plain note line breaks remain intact");
  let blankSaves = 0, blankLeaves = 0;
  for (const blank of ["", "<div><br></div>", "<p>&nbsp; &#8203;</p>"]) {
    await act(async () => root.render(createElement(NotesView,{...props, activeNote:{_id:"",title:"Quick note",content:blank}, onSaveNote:async()=>{blankSaves++;return note;},onBackToList:()=>{blankLeaves++;}})));
    await act(async () => window.dispatchEvent(new Event("alfred:back",{cancelable:true})));
    await act(async () => root.render(createElement(NotesView,{...props,activeNote:null})));
  }
  assert.equal(blankSaves,0,"Default Quick note title and blank editor HTML never persist a new note");
  assert.equal(blankLeaves,3,"Blank quick notes can always be closed");
  let raceSaves=0, raceDeletes=0;
  await act(async()=>root.render(createElement(NotesView,{...props,activeNote:note,onSaveNote:async(value:{content:string})=>{raceSaves++;return {...note,...value};},onDeleteNote:async()=>{raceDeletes++;return false;}})));
  const raceEditor=document.querySelector<HTMLElement>(".note-editor-rich-canvas")!;
  await act(async()=>{raceEditor.innerHTML="<p>A pending change</p>";raceEditor.dispatchEvent(new dom.Event("input",{bubbles:true}));});
  await act(async()=>document.querySelector<HTMLButtonElement>('.delete-icon-btn')!.click());
  await act(async()=>new Promise(resolve=>setTimeout(resolve,850)));
  assert.equal(raceSaves,0,"Autosave pauses for an open deletion confirmation");
  await answerConfirmation(false);
  await act(async()=>new Promise(resolve=>setTimeout(resolve,850)));
  assert.equal(raceSaves,1,"Keeping the note resumes the pending autosave");
  await act(async()=>document.querySelector<HTMLButtonElement>('.delete-icon-btn')!.click());
  await answerConfirmation(true);
  assert.equal(raceDeletes,1);
  assert.equal(document.querySelector('.note-editor-rich-canvas')!.textContent,"A pending change","Failed deletion preserves editor content");
  let bulkDeleteCalls = 0, allowDelete = false;
  await act(async () => root.render(createElement(NotesView, { ...props, activeNote: null,
    notes: [{ ...note, updatedAt: "2026-12-09T12:00:00Z" }, { ...note, _id: "previous-year", updatedAt: "2025-12-09T12:00:00Z" }],
    onDeleteNote: async () => { bulkDeleteCalls++; return allowDelete; },
  })));
  assert.equal(document.querySelectorAll(".notes-month-group").length, 2, "December notes from different years remain separate groups");
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Select notes"]')!.click());
  await act(async () => document.querySelector<HTMLElement>(".note-card-item")!.click());
  await act(async () => document.querySelector<HTMLButtonElement>(".notes-selection-toolbar button")!.click());
  await answerConfirmation(false);
  assert.equal(bulkDeleteCalls,0,"Cancel keeps the selected note");
  await act(async () => document.querySelector<HTMLButtonElement>(".notes-selection-toolbar button")!.click());
  await answerConfirmation(true);
  assert.equal(bulkDeleteCalls, 1);
  assert.match(document.querySelector(".notes-gallery-title")!.textContent!, /1 selected/, "A failed deletion retains the selection for retry");
  allowDelete = true;
  await act(async () => document.querySelector<HTMLButtonElement>(".notes-selection-toolbar button")!.click());
  await answerConfirmation(true);
  assert.equal(bulkDeleteCalls, 2); assert.equal(document.querySelector(".notes-selection-toolbar"), null);
  const { Onboarding } = await server.ssrLoadModule("/src/components/reliability/OnboardingTour.tsx");
  let destination = "", completed = 0;
  const navigate = (event: Event) => { destination = (event as CustomEvent<string>).detail; };
  window.addEventListener("alfred:tour-navigate", navigate);
  await act(async () => root.render(createElement(Onboarding, { complete: async () => { completed++; }, legal() {} })));
  await act(async () => [...document.querySelectorAll("button")].find(button => button.textContent === "Skip tour")!.click());
  assert.equal(completed, 1); assert.equal(destination, "home");
  window.removeEventListener("alfred:tour-navigate", navigate);
  const { ConnectionStatus, AssistantConnectionNotice } = await server.ssrLoadModule("/src/components/reliability/ConnectionStatus.tsx");
  Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
  globalThis.fetch = async () => new Response(null, { status: 503 });
  await act(async () => root.render(createElement("div", null, createElement("input", { defaultValue: "Preserved draft" }), createElement(ConnectionStatus),createElement(AssistantConnectionNotice)))); await settle();
  assert.equal(document.querySelector("dialog[open]"),null,"Offline status never covers the workspace");
  assert.match(document.querySelector('.assistant-connection-notice')!.textContent!,/Assistant is offline/);
  assert.equal(document.querySelector("input")!.value,"Preserved draft");
  Object.defineProperty(navigator,"onLine",{configurable:true,value:true});
  globalThis.fetch=async()=>Response.json({status:'ok'});
  await act(async()=>document.querySelector<HTMLButtonElement>('.assistant-connection-notice button')!.click());await settle();
  assert.equal(document.querySelector('.assistant-connection-notice'),null);
  assert.equal(document.querySelector("input")!.value,"Preserved draft");
  const { NotFound } = await server.ssrLoadModule("/src/components/reliability/States.tsx");
  await act(async () => root.render(createElement(NotFound))); assert.match(document.body.textContent!, /404/);
  const { UpcomingView } = await server.ssrLoadModule("/src/components/dashboard/UpcomingView.tsx");
  const deletedHomeTasks: string[] = [];
  let completedHomeTasks = 0;
  await act(async () => root.render(createElement(UpcomingView, {
    priorityTasks: [{ _id: "double-tap", task: "Clear this task" }],
    onDeleteTask: (id: string) => deletedHomeTasks.push(id),
    onToggleTaskComplete: () => { completedHomeTasks++; },
  })));
  const homeTask = document.querySelector<HTMLElement>(".today-task-row")!;
  const touchTap = async (x = 10, endX = x) => {
    await act(async () => {
      homeTask.dispatchEvent(new dom.PointerEvent("pointerdown", { bubbles: true, pointerType: "touch", clientX: x, clientY: 10 }));
      homeTask.dispatchEvent(new dom.PointerEvent("pointerup", { bubbles: true, pointerType: "touch", clientX: endX, clientY: 10 }));
    });
  };
  await touchTap(); assert.equal(deletedHomeTasks.length, 0, "A single tap preserves the task");
  await touchTap(); assert.deepEqual(deletedHomeTasks, ["double-tap"], "Double tap permanently deletes the task");
  assert.equal(completedHomeTasks, 0, "Double tap never toggles completion");
  await act(async () => homeTask.dispatchEvent(new dom.MouseEvent("dblclick", { bubbles: true })));
  assert.equal(deletedHomeTasks.length, 1, "Synthetic double-click after touch does not delete twice");
  await act(async () => homeTask.dispatchEvent(new dom.PointerEvent("pointercancel", { bubbles: true })));
  await touchTap(10, 80); await touchTap();
  assert.equal(deletedHomeTasks.length, 1, "Scrolling cannot count as a tap");
  await act(async () => document.querySelector<HTMLInputElement>(".today-task-row input")!.click());
  assert.equal(completedHomeTasks, 1, "Checkbox completion still works independently");
  await act(async () => root.render(createElement(UpcomingView)));
  assert.equal(document.querySelectorAll(".overview-empty-card").length, 3, "Completely empty overview offers all three starting points");
  assert.doesNotMatch(document.body.textContent!, /Your day|All clear/);
  assert.match(document.body.textContent!, /No notes/);
  assert.equal(document.querySelector("#upcoming-quick-note"), null, "Quick capture pill is replaced");
  let focusStarts=0;
  await act(async () => root.render(createElement(UpcomingView, { onOpenFocusSession:()=>{focusStarts++;} })));
  await act(async()=>document.querySelector<HTMLButtonElement>('[aria-label="Open focus session"]')!.click());
  assert.equal(focusStarts,1);assert.equal(document.querySelector('[aria-label="Quick add"]'),null);
  for (const props of [
    {},
    { scheduleItems: [{ time: "08:00", topic: "Earlier event", date: "2026-12-04" }], currentMinutes: 600 },
  ]) {
    await act(async () => root.render(createElement(UpcomingView, props)));
    assert.equal(document.querySelectorAll(".overview-empty-card").length,3,"No visible upcoming items shows the starting cards even with past events");
    assert.equal(document.querySelector('.overview-day-heading'),null);
  }
  const upcomingEvent = { time: "23:59", topic: "Upcoming event", date: "2026-12-04" };
  const priorityTask = { _id: "priority", task: "Priority task", priority: "high" };
  for (const [scheduleItems, priorityTasks, recentNotes, expectedSections] of [
    [[upcomingEvent], [], [], ["Next up"]],
    [[], [priorityTask], [], ["To do"]],
    [[], [], [note], ["Recent notes"]],
    [[upcomingEvent], [priorityTask], [], ["Next up", "To do"]],
    [[upcomingEvent], [], [note], ["Next up", "Recent notes"]],
    [[], [priorityTask], [note], ["To do", "Recent notes"]],
    [[upcomingEvent], [priorityTask], [note], ["Next up", "To do", "Recent notes"]],
    [[upcomingEvent], Array.from({length:5},(_,i)=>({...priorityTask,_id:`task-${i}`})), [note,{...note,_id:"two"},{...note,_id:"three"}], ["Next up", "To do", "Recent notes"]],
  ] as const) {
    await act(async () => root.render(createElement(UpcomingView, { scheduleItems, priorityTasks, recentNotes })));
    assert.deepEqual([...document.querySelectorAll(".today-next-up,.today-tasks,.today-notes")].map(section => section.classList.contains("today-next-up") ? "Next up" : section.getAttribute("aria-label")), expectedSections);
    assert.equal(document.querySelectorAll('.overview-empty-card').length,0);
    assert.equal(document.querySelectorAll('.today-next-up,.today-event-row').length,scheduleItems.length);
    assert.equal(document.querySelectorAll('.today-task-row').length,Math.min(3,priorityTasks.length));
    assert.equal(document.querySelectorAll('.today-note-card').length,Math.min(3,recentNotes.length));
    assert.ok(document.querySelector(`.section-count-${expectedSections.length}`),'Section count controls the centered layout');
  }
  for (const props of [
    {},
    { priorityTasks: [{ _id: "normal", task: "Normal task", priority: "normal" }] },
    { priorityTasks: [{ _id: "done", task: "Done", priority: "high", completed: true }] },
    { scheduleItems: [{ time: "08:00", topic: "Earlier event", date: "2026-10-20" }], currentMinutes: 600 },
  ]) {
    await act(async () => root.render(createElement(UpcomingView, props)));
    assert.equal(document.querySelectorAll(".empty-text-art").length, 0, "Content outside dashboard filters suppresses artwork");
  }
  await act(async () => root.render(createElement(UpcomingView, { recentNotes: [note], scheduleItems: [{ time: "23:59", topic: "Late event", date: "2026-10-20" }], priorityTasks: [{ _id: "task", task: "Priority task", priority: "high" }] })));
  assert.equal(document.querySelectorAll(".empty-text-art").length, 0);
  assert.match(document.body.textContent!, /Late event/); assert.match(document.body.textContent!, /Priority task/);
  const { MobileBottomNav } = await server.ssrLoadModule("/src/components/MobileBottomNav.tsx");
  let selected = "";
  await act(async () => root.render(createElement(MobileBottomNav, { activeDestination: "workspace", onNavigate: (value: string) => { selected = value; } })));
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  assert.deepEqual(tabs.map(tab => tab.getAttribute("aria-label")), ["Assistant", "Dashboard", "Workspace", "Settings"]);
  assert.equal(tabs[2].getAttribute("aria-selected"), "true");
  assert.ok(document.querySelector(".mobile-navigation-shell.is-icons-only"));
  assert.equal(document.querySelector(".mobile-nav-collapse"), null, "Mobile navigation has no collapse control");
  assert.equal(document.querySelector(".mobile-nav-label"), null, "Mobile navigation shows icons with accessible destination names");
  for (const [index, destination] of ["assistant", "dashboard", "workspace", "settings"].entries()) {
    await act(async () => tabs[index].click()); assert.equal(selected, destination);
  }
  const { WorkspaceView } = await server.ssrLoadModule("/src/components/dashboard/WorkspaceView.tsx");
  await act(async () => root.render(createElement(WorkspaceView, { onNavigate: (value: string) => { selected = value; } })));
  const sections = [...document.querySelectorAll<HTMLButtonElement>(".workspace-hub-card")];
  assert.equal(sections.length, 3);
  for (const [index, destination] of ["schedule", "tasks", "notes"].entries()) {
    await act(async () => sections[index].click()); assert.equal(selected, destination);
  }
  const { DashboardNav } = await server.ssrLoadModule("/src/components/dashboard/DashboardNav.tsx");
  await act(async () => root.render(createElement(DashboardNav, { activeView: "schedule", handleViewChange: (value: string) => { selected = value; } })));
  await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Home"]')!.click());
  assert.equal(selected, "home");
  const { AndroidAppHeader } = await server.ssrLoadModule("/src/components/AndroidAppHeader.tsx");
  let homeVisits = 0;
  const headerProps = { assistantActive: false, onGoHome: () => { homeVisits++; } };
  await act(async () => root.render(createElement(AndroidAppHeader, headerProps)));
  await act(async () => document.querySelector<HTMLButtonElement>(".android-header-home")!.click());
  assert.equal(homeVisits, 1);
  await act(async () => root.render(createElement(AndroidAppHeader, { ...headerProps, assistantActive: true })));
  assert.equal(document.querySelectorAll(".android-app-header .android-header-home").length,1,"Assistant retains the same shared brand header");
  assert.equal(document.querySelector<HTMLElement>("#android-assistant-header")!.hidden,false,"Assistant controls have a slot in the shared header");
  const { VoiceModeButton } = await server.ssrLoadModule("/src/components/Chat.tsx");
  let toggles = 0;
  const voice = { voiceModeState: "listening", modelLoadingText: "Preparing microphone", voiceModeAudioLevel: .5, isMuted: false, disabled: true, onToggle() { toggles++; } };
  for (const [props, label] of [[voice,"Listening"],[{ ...voice,isMuted:true },"Microphone muted · Voice mode on"],[{ ...voice,voiceModeState:"thinking" },"Alfred is thinking"],[{ ...voice,voiceModeState:"starting" },"Initializing"],[{ ...voice,voiceModeState:"transcribing" },"Preparing audio"],[{ ...voice,voiceModeState:"error" },"Voice paused"]] as const) {
    await act(async () => root.render(createElement(VoiceModeButton, props)));
    assert.match(document.querySelector(".chat-voice-button-status")!.textContent!, new RegExp(label));
    const button = document.querySelector<HTMLButtonElement>(".chat-voice-mode-action-btn")!;
    assert.equal(document.querySelectorAll('button').length,1,"Status and toggle remain one button in every state");
    assert.equal(button.disabled,false,"Active voice mode can always be stopped, including while thinking or starting");
    assert.equal(button.getAttribute('aria-pressed'),'true');
    await act(async () => button.click());
  }
  assert.equal(toggles,6);
  await act(async () => root.render(createElement(AndroidAppHeader, headerProps)));

  assert.equal(document.querySelector(".chat-voice-header-indicator"), null, "Dashboard header does not show assistant state");
  assert.ok(document.querySelector(".android-header-home"), "Dashboard retains the centered home control");
  await act(async () => root.render(createElement("div")));
  const previousBridge = window.AlfredAndroid;
  let viewportRequests = 0;
  window.AlfredAndroid = { onmessage: null, postMessage(raw: string) {
    const request = JSON.parse(raw);
    assert.equal(request.type, "viewport"); viewportRequests++;
    this.onmessage?.({ data: JSON.stringify({ id: request.id, updated: true }) });
  } };
  try {
    await act(async () => root.render(createElement(AndroidAppHeader, headerProps)));
    assert.equal(viewportRequests, 1, "Header requests native insets after the document mounts");
  } finally { window.AlfredAndroid = previousBridge; }
  const { RefreshButton } = await server.ssrLoadModule("/src/components/RefreshButton.tsx");
  const originalAgent = Object.getOwnPropertyDescriptor(navigator, "userAgent");
  try {
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Android" });
    await act(async () => root.render(createElement(RefreshButton)));
    assert.ok(document.querySelector(".mobile-account-refresh.alfred-sync-button"), "Android Assistant keeps the shared sync control");
    const { DashboardHeader } = await server.ssrLoadModule("/src/components/dashboard/DashboardHeader.tsx");
    await act(async () => root.render(createElement(DashboardHeader, { activeView: "home", handleViewChange() {}, onRefresh() {} })));
    assert.equal(document.querySelector('button[aria-label="Settings"]'), null, "Android settings live in the navbar");
    assert.ok(document.querySelector(".dashboard-refresh-btn"));
    assert.equal(document.querySelector(".dashboard-menu-toggle"), null, "Android has no burger menu");
    assert.equal(document.querySelector(".desktop-dashboard-navigation"), null, "Android uses its existing navbar");
    assert.equal(document.querySelector(".dashboard-refresh-btn")!.closest(".dashboard-title-row"), document.querySelector(".dashboard-section-title")!.parentElement, "Android sync aligns directly with the title");
    for (const view of ["home", "workspace", "settings"]) {
      await act(async () => root.render(createElement(DashboardHeader, { activeView: view, handleViewChange() {}, onRefresh() {} })));
      assert.equal(document.querySelector(".dashboard-back-btn"), null, "Navbar destinations do not need back buttons");
    }
    await act(async () => root.render(createElement(DashboardHeader, { activeView: "notes", handleViewChange() {}, onRefresh() {} })));
    assert.ok(document.querySelector(".dashboard-back-btn"), "Nested workspace pages retain back navigation");
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Windows NT 10.0" });
    for (const userAgent of ["Android", "Windows NT 10.0"]) {
      Object.defineProperty(navigator, "userAgent", { configurable: true, value: userAgent });
      for (const activeView of ["home", "workspace", "schedule", "tasks", "notes", "settings"]) {
        let refreshes=0, additions=0;
        await act(async () => root.render(createElement(DashboardHeader, { activeView, handleViewChange() {}, onAddNote(){additions++;}, onAddTask(){additions++;}, onAddSchedule(){additions++;}, onRefresh(){refreshes++;}, scheduleSelectedDate:new Date("2026-12-04T12:00:00"), activeTasks:[] })));
        assert.equal(document.querySelectorAll(".dashboard-refresh-btn").length,1,"Each page has one sync button");
        assert.equal(document.querySelector('.overview-subtitle'),null,'Dashboard headers omit taglines on every platform and view');
        const sync=document.querySelector<HTMLButtonElement>(".dashboard-title-actions .dashboard-refresh-btn")!;
        assert.ok(sync,`${userAgent} ${activeView} uses the shared title action position`);
        await act(async () => sync.click());
        assert.equal(refreshes,1,"Title sync preserves refresh behavior");
        const row=document.querySelector('.dashboard-title-row')!;
        const actions=document.querySelector('.dashboard-title-actions')!;
        assert.equal(actions.querySelector('.header-actions-list')!.lastElementChild,sync,'Resync is always the rightmost header action');
        const childPage=['schedule','tasks','notes'].includes(activeView);
        const showBack=userAgent === 'Android' && childPage;
        assert.equal(Boolean(row.querySelector('.dashboard-back-btn')),showBack,'Only Android child pages expose section Back navigation');
        if(showBack) assert.ok(row.firstElementChild?.classList.contains('dashboard-back-btn'),'Back precedes the title');
        if(childPage) {
          const add=actions.querySelector<HTMLButtonElement>('.section-header-add')!;
          assert.ok(add,'Every editable page keeps Add in the primary header row');
          await act(async()=>add.click());
          assert.equal(additions,1,'Header Add preserves the page action');
        }

      }
    }
    let clearedScope="";
    function ScheduleHeaderControls() {
      const [timeline,setTimeline]=useState(false);
      return createElement(DashboardHeader,{activeView:"schedule",handleViewChange(){},onRefresh(){},showScheduleTimeline:timeline,onToggleScheduleTimeline:()=>setTimeline(value=>!value),scheduleSelectedDate:new Date("2026-12-16T12:00:00"),scheduleDate:"2026-12-16",todayDateStr:"2026-12-16",activeTasks:[],hasScheduleForDate:true,onClearScheduleDay(){clearedScope="day";},onClearScheduleAll(){clearedScope="all";}});
    }
    await act(async()=>root.render(createElement(ScheduleHeaderControls)));
    assert.equal(document.querySelectorAll('.dashboard-title-actions .section-header-clear').length,1,'Schedule has one clear control beside Add');
    assert.ok(document.querySelector('.section-header-add + .section-header-clear'),'Clear follows Add in the same action row');
    assert.equal(document.querySelector('#schedule-calendar-tab')?.getAttribute('aria-selected'),'true');
    await act(async()=>document.querySelector<HTMLButtonElement>('#schedule-timeline-tab')!.click());
    assert.equal(document.querySelector('#schedule-timeline-tab')?.getAttribute('aria-selected'),'true');
    await act(async()=>document.querySelector<HTMLButtonElement>('#schedule-calendar-tab')!.click());
    assert.equal(document.querySelector('#schedule-calendar-tab')?.getAttribute('aria-selected'),'true','Segments select their view rather than blindly toggling');
    await act(async()=>document.querySelector<HTMLButtonElement>('[aria-label="Clear schedule"]')!.click());
    assert.ok(document.querySelector('dialog[open]'),'One schedule clear button opens scope choices');
    assert.equal(clearedScope,'','Opening clear choices does not clear anything');
    await act(async()=>document.querySelector<HTMLButtonElement>('.schedule-clear-options button')!.click());
    assert.equal(clearedScope,'day');
    assert.equal(document.querySelector('dialog[open]'),null,'Choosing a scope closes the chooser before confirmation');
    await act(async()=>document.querySelector<HTMLButtonElement>('[aria-label="Clear schedule"]')!.click());
    await act(async()=>document.querySelectorAll<HTMLButtonElement>('.schedule-clear-options button')[1]!.click());
    assert.equal(clearedScope,'all','All dates retains its own confirmation callback');
    const { HeaderActions } = await server.ssrLoadModule('/src/components/dashboard/HeaderActions.tsx');
    const originalBounds=Object.getOwnPropertyDescriptor(dom.HTMLElement.prototype,'getBoundingClientRect');
    let headerWidth=280, menuActions=0;
    Object.defineProperty(dom.HTMLElement.prototype,'getBoundingClientRect',{configurable:true,value:function(this: HTMLElement){
      const width=this.classList.contains('dashboard-title-row')?headerWidth:this.classList.contains('header-actions-list')?148:44;
      return new dom.DOMRect(0,0,width,44);
    }});
    function HeaderActionsFixture({count=3}:{count?:number}) {
      return createElement('div',{className:'dashboard-title-row'},createElement('button',null,'Back'),createElement('h2',{className:'dashboard-section-title'},'Schedule'),createElement(HeaderActions,null,...Array.from({length:count},(_,index)=>createElement('button',{key:index,onClick(){menuActions++;}},['Add','Clear','Refresh'][index]))));
    }
    try {
      await act(async()=>root.render(createElement(HeaderActionsFixture)));
      const more=()=>document.querySelector<HTMLButtonElement>('[aria-label="More page actions"]')!;
      assert.ok(more(),'A narrow header replaces its action row with a disclosure');
      assert.ok(document.querySelector('.header-actions-list')!.hasAttribute('inert'),'Closed actions are not keyboard targets');
      await act(async()=>more().click());
      assert.equal(more().getAttribute('aria-expanded'),'true');
      assert.equal(document.activeElement,document.querySelector('.header-actions-list button'),'Opening focuses the first available action');
      const back=new dom.Event('alfred:back',{cancelable:true});
      await act(async()=>window.dispatchEvent(back));
      assert.equal(back.defaultPrevented,true,'Android Back closes actions before navigating');
      assert.equal(more().getAttribute('aria-expanded'),'false');
      assert.equal(document.activeElement,more());
      await act(async()=>more().click());
      await act(async()=>document.querySelector<HTMLButtonElement>('.header-actions-list button')!.click());
      assert.equal(menuActions,1,'Collapsed actions retain their callbacks');
      assert.equal(more().getAttribute('aria-expanded'),'false','Choosing an action closes the stack');
      await act(async()=>more().click());
      await act(async()=>window.dispatchEvent(new dom.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
      assert.equal(more().getAttribute('aria-expanded'),'false','Escape dismisses the stack');
      headerWidth=800;
      await act(async()=>window.dispatchEvent(new dom.Event('resize')));
      assert.equal(more(),null,'Widening restores inline actions');
      assert.equal(document.querySelector('.header-actions-list')!.hasAttribute('inert'),false);
      headerWidth=280;
      await act(async()=>root.render(createElement(HeaderActionsFixture,{count:2})));
      assert.ok(more(),'The same disclosure handles other pages with two actions');
      await act(async()=>root.render(createElement(HeaderActionsFixture,{count:1})));
      assert.equal(more(),null,'A single refresh action stays directly available');
      await act(async()=>root.render(createElement(RefreshButton)));
    } finally {
      if(originalBounds)Object.defineProperty(dom.HTMLElement.prototype,'getBoundingClientRect',originalBounds);
      else delete (dom.HTMLElement.prototype as unknown as Record<string,unknown>).getBoundingClientRect;
    }
    await act(async () => root.render(createElement(RefreshButton)));
    assert.ok(document.querySelector(".mobile-account-refresh"), "PC refresh remains available");
  } finally {
    if (originalAgent) Object.defineProperty(navigator, "userAgent", originalAgent); else Reflect.deleteProperty(navigator, "userAgent");
  }
  const { useTasks } = await server.ssrLoadModule("/src/hooks/useTasks.ts");
  const { apiFetch } = await server.ssrLoadModule("/src/lib/api.ts");
  const accountId = "111111111111111111111111";
  const session = { token: "isolated-ui-token", account: { id: accountId, type: "user" } };
  localStorage.setItem("alfred_session", JSON.stringify(session));
  const { useSchedule } = await server.ssrLoadModule("/src/hooks/useSchedule.ts");
  let schedule!: ReturnType<typeof ScheduleHook>;
  function ScheduleHarness() { schedule = useSchedule(accountId, "2026-10-20"); return null; }
  const event = (await (await apiFetch("/api/schedule", { method: "POST", body: JSON.stringify({ schedule: { topic: "Original event", date: "2026-10-20", time: "10:00" } }) })).json()).schedule;
  await act(async () => root.render(createElement(ScheduleHarness))); await settle();
  await act(async () => schedule.setScheduleSelectedDate(new Date("2026-10-20T12:00:00"))); await settle();
  await act(async () => schedule.handleEditSchedule(event));
  assert.equal(schedule.newScheduleTopic, "Original event"); assert.equal(schedule.newScheduleTime, "10:00");
  await act(async () => { schedule.setNewScheduleDate("2026-10-21"); schedule.setNewScheduleTime("11:30"); schedule.setNewScheduleTopic("Edited event"); schedule.setNewScheduleEndTime("12:30"); schedule.setNewScheduleDescription("Bring the project notes."); });
  await act(async () => schedule.handleAddSchedule({ preventDefault() {} } as Parameters<typeof schedule.handleAddSchedule>[0]));
  assert.equal(schedule.todaySchedule.length, 0); assert.equal(schedule.timelineSchedule.length, 0, "Moving an event removes it from its old date");
  assert.equal(schedule.hasSchedules, true, "Schedules outside today still count as workspace content");
  const moved = await (await apiFetch("/api/schedule?date=2026-10-21")).json();
  assert.equal(moved[0].endTime, "12:30"); assert.equal(moved[0].description, "Bring the project notes.");
  assert.equal(moved.length, 1); assert.equal(moved[0]._id, event._id); assert.equal(moved[0].topic, "Edited event"); assert.equal(moved[0].time, "11:30");
  await act(async () => schedule.setScheduleSelectedDate(new Date("2026-10-21T12:00:00"))); await settle();
  assert.equal(schedule.timelineSchedule[0]._id, event._id, "Moving an event invalidates the destination date cache");
  await act(async () => schedule.handleStartNewSchedule());
  assert.equal(schedule.editingSchedule, null); assert.equal(schedule.newScheduleTopic, ""); assert.equal(schedule.newScheduleDate, "2026-10-21");
  const { ScheduleTimelineView } = await server.ssrLoadModule("/src/components/dashboard/ScheduleTimelineView.tsx");
  await act(async () => root.render(createElement(ScheduleTimelineView, { presentation: "list", activeTimelineSchedule: [], scheduleDate: "2026-10-20", todayDateStr: "2026-10-20", currentMinutes: 600, currentHourRef: { current: null }, handleDeleteSchedule() {} })));
  assert.match(document.body.textContent!, /No upcoming events. Your day has room./);
  assert.equal(document.querySelector(".timeline-grid"), null, "Reference list and timeline are distinct presentations");

  await act(async () => root.render(createElement(ScheduleTimelineView, { activeTimelineSchedule: [], scheduleDate: "2026-10-20", todayDateStr: "2026-10-20", currentMinutes: 600, currentHourRef: { current: null }, handleDeleteSchedule() {}, showEmptyArt: true })));
  assert.equal(document.querySelector('.timeline-now-label')!.textContent, "10:00", "Compact clock fits the mobile axis at two-digit hours");
  assert.equal(document.querySelector('.timeline-now-label')!.getAttribute('aria-label'), "Current time: 10:00 AM");
  assert.equal(document.querySelectorAll('.timeline-hour-row').length, 24, "An empty day still shows the complete timeline");
  assert.equal(document.querySelector('.timeline-empty-hint, .empty-text-art'), null, "No empty-state block pushes the timeline down");
  let editedEvent = "";
  await act(async () => root.render(createElement(ScheduleTimelineView, { activeTimelineSchedule: moved, scheduleDate: "2026-10-21", todayDateStr: "2026-10-20", currentMinutes: 600, currentHourRef: { current: null }, handleDeleteSchedule() {}, onEditSchedule: (item: { _id: string }) => { editedEvent = item._id; } })));
  await act(async () => document.querySelector<HTMLButtonElement>(".timeline-event-card")!.click());
  assert.match(document.querySelector(".schedule-event-details")!.textContent!, /Edited event/);
  await act(async () => document.querySelector<HTMLButtonElement>(".event-details-actions button")!.click());
  assert.equal(editedEvent, event._id);
  const { ScheduleCalendarView } = await server.ssrLoadModule("/src/components/dashboard/ScheduleCalendarView.tsx");
  let selectedDate = new Date(2026, 11, 9, 12);
  const calendarItems = [{ _id: "calendar-one", date: "2026-12-09", time: "10:30", endTime: "11:30", topic: "Calendar review" }, { _id: "calendar-two", date: "2026-12-10", time: "09:00", topic: "Next day" }];
  const renderCalendar = () => root.render(createElement(ScheduleCalendarView, { selectedDate, today: "2026-12-09", items: calendarItems, onSelectDate: (date: Date) => { selectedDate = date; renderCalendar(); }, onEditSchedule: (item: { _id: string }) => { editedEvent = item._id; }, onDeleteSchedule() {} }));
  await act(async () => renderCalendar());
  assert.equal(document.querySelectorAll(".schedule-month-day").length, 35);
  assert.equal(document.querySelectorAll(".schedule-event-dot.has-events").length, 2);
  assert.equal(document.querySelector('.schedule-month-day[aria-current="date"]')?.getAttribute("aria-pressed"), "true");
  assert.match(document.querySelector(".schedule-selected-agenda")!.textContent!, /Calendar review/);
  assert.equal(document.querySelector(".schedule-reference-row > time")!.textContent, "10:30");
  assert.equal(document.querySelector(".schedule-event-end")!.textContent, "Ends11:30");
  await act(async () => document.querySelector<HTMLButtonElement>('.schedule-month-day[aria-label*="December 10"]')!.click());
  assert.match(document.querySelector(".schedule-selected-agenda")!.textContent!, /Next day/);
  assert.equal(document.querySelector(".schedule-event-end"), null, "No end label is invented for events without an end time");
  assert.doesNotMatch(document.querySelector(".schedule-selected-agenda")!.textContent!, /Calendar review/);
  await act(async () => document.querySelector<HTMLButtonElement>(".schedule-reference-row")!.click());
  assert.match(document.querySelector(".schedule-event-details")!.textContent!, /Next day/);
  assert.equal(document.querySelectorAll(".event-details-actions button").length, 2, "Calendar cards share the Edit and Delete popup");
  await act(async () => document.querySelector<HTMLButtonElement>(".event-details-actions button")!.click());
  assert.equal(editedEvent, "calendar-two", "Calendar popup edits the selected day's event");
  selectedDate = new Date(2027, 0, 31, 12); await act(async () => renderCalendar());
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Next month"]')!.click());
  assert.equal(selectedDate.getMonth(), 1); assert.equal(selectedDate.getDate(), 28, "Month changes clamp to February rather than skipping it");
  selectedDate = new Date(2028, 1, 29, 12); await act(async () => renderCalendar());
  assert.ok(document.querySelector('.schedule-month-day[aria-pressed="true"]')?.textContent?.includes("29"), "Leap day remains selectable");
  selectedDate = new Date(2026, 11, 9, 12); await act(async () => renderCalendar());
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Next month"]')!.click());
  assert.equal(selectedDate.getFullYear(), 2027); assert.equal(selectedDate.getMonth(), 0);
  const task = await (await apiFetch("/api/tasks", { method: "POST", body: JSON.stringify({ task: "Original task", priority: "high" }) })).json();
  await apiFetch(`/api/tasks/${task._id}/complete`, { method: "PATCH", body: JSON.stringify({ completed: true }) });
  let tasks!: ReturnType<typeof TasksHook>;
  function TaskHarness() { tasks = useTasks(accountId); return null; }
  await act(async () => root.render(createElement(TaskHarness))); await settle();
  await act(async () => tasks.handleEditTask(task));
  assert.equal(tasks.newTask, "Original task"); assert.equal(tasks.newTaskPriority, "high");
  await act(async () => { tasks.setNewTask("Edited task"); tasks.setNewTaskPriority("urgent"); });
  await act(async () => tasks.handleAddTask({ preventDefault() {} } as Parameters<typeof tasks.handleAddTask>[0]));
  const persisted = await (await apiFetch("/api/tasks")).json();
  assert.equal(persisted.length, 1, "Editing updates the task without creating a duplicate");
  assert.equal(persisted[0]._id, task._id); assert.equal(persisted[0].task, "Edited task"); assert.equal(persisted[0].priority, "urgent");
  assert.equal(persisted[0].completed, true, "Editing preserves completion status");
  await act(async () => tasks.handleStartNewTask());
  assert.equal(tasks.editingTaskId, null); assert.equal(tasks.newTask, ""); assert.equal(tasks.newTaskPriority, "normal");
  await act(async()=>{void tasks.handleClearAllTasks();});
  await answerConfirmation(false);
  assert.equal((await (await apiFetch("/api/tasks")).json()).length,1,"Cancel keeps all tasks");
  await act(async()=>{void tasks.handleClearAllTasks();});
  localStorage.setItem("alfred_session",JSON.stringify({...session,account:{...session.account,id:"another-local-account"}}));
  await answerConfirmation(true);
  localStorage.setItem("alfred_session",JSON.stringify(session));
  assert.equal((await (await apiFetch("/api/tasks")).json()).length,1,"Switching accounts while confirming cannot clear either workspace");
  const { TodoView } = await server.ssrLoadModule("/src/components/dashboard/TodoView.tsx");
  let editedId = "";
  await act(async () => root.render(createElement(TodoView, { visibleTasks: persisted, taskPage: 0, taskPageCount: 1, setTaskPage() {}, handleToggleTaskComplete() {}, handleDeleteTask() {}, onEditTask: (item: { _id: string }) => { editedId = item._id; } })));
  await act(async () => document.querySelector<HTMLButtonElement>(".task-edit-btn")!.click());
  assert.equal(editedId, task._id);
  let editedNote = "";
  await act(async () => root.render(createElement(NotesView, { ...props, activeNote: null, onSelectNote: (item: { _id: string }) => { editedNote = item._id; } })));
  await act(async () => document.querySelector<HTMLButtonElement>(".note-card-edit-btn")!.click());
  assert.equal(editedNote, note._id);
  const search = document.querySelector<HTMLInputElement>('input[aria-label="Search notes"]')!;
  assert.ok(search, "Notes search is available without opening an extra control");
  await act(async () => { Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype, "value")!.set!.call(search, "unmatched phrase"); search.dispatchEvent(new dom.Event("input", { bubbles: true })); });
  assert.equal(document.querySelector(".note-card-item"), null);
  assert.match(document.body.textContent!, /No notes match your search/);
  await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]')!.click());
  assert.ok(document.querySelector(".note-card-item"), "Clearing search restores the existing notes");

  // Completed tasks remain on Today; remove this task to exercise a truly empty workspace.
  await apiFetch(`/api/tasks/${task._id}`, { method: 'DELETE' });
  const { default: Dashboard } = await server.ssrLoadModule("/src/components/Dashboard.tsx");
  const { AuthContext } = await server.ssrLoadModule("/src/auth/authContext.ts");
  let focusDestination = "home";
  const renderDashboard = (view: string) => root.render(createElement(AuthContext.Provider, { value: { session } }, createElement(Dashboard, { currentView: view, onViewChange: (next: string) => { focusDestination = next; } })));
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Windows NT 10.0" });
  await apiFetch('/api/schedule',{method:'POST',body:JSON.stringify({schedule:{topic:'Future event',date:'2099-12-31',time:'10:00'}})});
  await act(async () => renderDashboard("home")); await settle();
  assert.equal(document.querySelectorAll('.overview-empty-card').length,3,'Schedules on past and future dates do not suppress empty dashboard cards');
  assert.equal(document.querySelector('.overview-empty-card button'),null,'The whole card is the action, with no nested control');
  assert.equal(document.querySelector('.overview-empty-card .lucide-plus'),null,'Empty cards have no separate plus icon');
  for(const label of ['Add an event','Add a task']) {
    await act(async()=>document.querySelector<HTMLButtonElement>(`.overview-empty-card[aria-label="${label}"]`)!.click());
    assert.ok(document.querySelector('.task-dialog'),'Clicking the card opens its add form');
    await act(async()=>document.querySelector<HTMLButtonElement>('[aria-label="Close dialog"]')!.click());
  }
  assert.equal(document.querySelector(".overview-focus-row"),null,"Focus prompt is replaced by the action menu");
  await act(async()=>document.querySelector<HTMLButtonElement>('.overview-empty-card[aria-label="Write a note"]')!.click());
  assert.equal(focusDestination,'home','Quick capture stays over Today');
  assert.ok(document.querySelector('dialog.capture-drawer[open]'),'Quick note opens a native side form');
  const editField=async(selector:string,value:string)=>act(async()=>{
    const field=document.querySelector<HTMLInputElement|HTMLTextAreaElement>(selector)!;
    assert.ok(field,selector);
    const proto=field.tagName==='TEXTAREA'?dom.HTMLTextAreaElement.prototype:dom.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(field,value);
    field.dispatchEvent(new dom.Event('input',{bubbles:true}));
  });
  const captureTab=async(label:string)=>act(async()=>{
    const tab=[...document.querySelectorAll<HTMLButtonElement>('.capture-type-tabs button')].find(button=>button.textContent===label)!;
    assert.ok(tab);tab.click();
  });
  await editField('dialog input[data-dialog-autofocus]','My renamed quick note');
  await editField('dialog textarea','Captured from the dashboard');
  await captureTab('Task');
  await editField('dialog textarea','Keep the task draft');
  await captureTab('Schedule');
  await editField('dialog input[data-dialog-autofocus]','Keep the event draft');
  await captureTab('Note');
  assert.equal(document.querySelector<HTMLInputElement>('dialog input[data-dialog-autofocus]')!.value,'My renamed quick note','Tab changes retain note title');
  assert.equal(document.querySelector<HTMLTextAreaElement>('dialog textarea')!.value,'Captured from the dashboard','Tab changes retain note content');
  await captureTab('Task');
  assert.equal(document.querySelector<HTMLTextAreaElement>('dialog textarea')!.value,'Keep the task draft','Tab changes retain task content');
  await captureTab('Schedule');
  assert.equal(document.querySelector<HTMLInputElement>('dialog input[data-dialog-autofocus]')!.value,'Keep the event draft','Tab changes retain event content');
  await captureTab('Note');
  await act(async()=>document.querySelector('dialog form')!.dispatchEvent(new dom.Event('submit',{bubbles:true,cancelable:true})));await settle();
  assert.equal(document.querySelector('dialog.capture-drawer'),null,'Successful save closes quick capture');
  const quickNotes=await(await apiFetch('/api/notes')).json();
  assert.ok(quickNotes.some((item:{title:string;content:string})=>item.title==='My renamed quick note'&&item.content.includes('Captured from the dashboard')),'Quick-note saves through the normal persistence flow');
  await act(async()=>renderDashboard('home'));await settle();
  assert.equal(document.querySelector(".dashboard-date-banner"), null, "The day/date pill is removed");
  await act(async () => renderDashboard("workspace")); await settle();
  assert.equal(document.querySelector(".workspace-hub-focus"), null, "Desktop does not duplicate Focus Session in Workspace");
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Android" });
  await act(async () => renderDashboard("home")); await settle();
  await act(async()=>document.querySelector<HTMLButtonElement>('[aria-label="Quick add"]')!.click());
  await act(async()=>document.querySelector<HTMLButtonElement>('.overview-quick-actions button[title="Focus session"]')!.click());
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,400));});
  assert.ok(document.querySelector('.is-focus-mode'),'Android home opens Focus Session');
  assert.equal(document.querySelector('[aria-label="Pause focus session"]'),null,'Opening focus does not start the timer');
  assert.ok(document.querySelector('[aria-label="Start focus session"]'),'User starts focus manually');
  await act(async()=>document.querySelector<HTMLButtonElement>('[aria-label="Start focus session"]')!.click());
  assert.ok(document.querySelector('[aria-label="Pause focus session"]'),'Explicit start runs the timer');
  assert.equal(document.querySelector('.focus-dashboard-pill-btn')!.textContent,'Dashboard');
  await act(async()=>document.querySelector<HTMLButtonElement>('.focus-dashboard-pill-btn')!.click());
  assert.ok(document.querySelector('.overview-dashboard'),'Focus opened from home returns to the dashboard');
  await act(async () => renderDashboard("workspace")); await settle();
  assert.ok(document.querySelector(".workspace-hub-focus"), "Android Workspace has Focus Session");
  await act(async () => document.querySelector<HTMLButtonElement>(".workspace-hub-focus")!.click());
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
  assert.ok(document.querySelector(".is-focus-mode"), "Workspace opens Focus Session");
  assert.equal(document.querySelector(".dashboard-date-banner"), null, "Focus Session has no day/date pill");
  assert.equal(document.querySelector(".focus-dashboard-pill-btn")!.textContent, "Workspace");
  await act(async () => document.querySelector<HTMLButtonElement>(".focus-dashboard-pill-btn")!.click());
  assert.equal(document.querySelector('.dashboard-section-title')!.textContent,'Workspace', "Focus opened from Workspace returns there");
  assert.equal(document.querySelector(".is-focus-mode"), null);
  const { default: App } = await server.ssrLoadModule("/src/App.tsx");
  const animations: unknown[] = [];
  Object.defineProperty(dom.HTMLElement.prototype, "animate", { configurable: true, value: (_frames: unknown, options: unknown) => { animations.push(options); return { cancel() {} }; } });
  await act(async () => root.render(createElement(AuthContext.Provider, { value: { session, loading: false, error: null, retry() {} } }, createElement(App)))); await settle();
  const brand = document.querySelector(".android-header-home");
  const click = async (selector: string) => { await act(async () => { const button = document.querySelector<HTMLElement>(selector); assert.ok(button, selector); button.click(); }); await settle(); };
  const back = async () => { await act(async () => window.dispatchEvent(new Event("alfred:back", { cancelable: true }))); await settle(); };
  for (const label of ["Dashboard", "Workspace", "Settings", "Assistant"]) {
    await click(`.mobile-bottom-nav [aria-label="${label}"]`);
    const rootBack = new Event("alfred:back", { cancelable: true });
    await act(async () => window.dispatchEvent(rootBack));
    assert.equal(rootBack.defaultPrevented, false, "Every root delegates to Android double-Back exit");
    assert.equal(document.querySelector(".android-header-home"), brand, "The shared logo node survives every tab switch");
    assert.equal(document.querySelectorAll(".android-header-home").length, 1);
    const assistantActive=label === "Assistant";
    const chat=document.querySelector<HTMLElement>(".Main > .Chat")!;
    const dashboard=document.querySelector<HTMLElement>(".Main > .Dashboard")!;
    assert.equal(chat.hidden,!assistantActive,"Inactive Assistant is removed from layout immediately");
    assert.equal(chat.hasAttribute("inert"),!assistantActive,"Inactive Assistant cannot retain focus or receive clicks");
    assert.equal(dashboard.hidden,assistantActive,"Exactly one screen is visible");
    assert.equal(dashboard.hasAttribute("inert"),assistantActive);
    assert.equal(document.querySelector<HTMLElement>("#android-assistant-header")!.hidden,!assistantActive,"Portaled Assistant controls disappear with their page");
  }
  assert.ok(animations.length >= 4);
  assert.ok(animations.every(options => JSON.stringify(options) === JSON.stringify(animations[0])), "All tab transitions use identical motion");
  assert.ok(document.querySelector("#android-assistant-header .chat-top-header"), "Assistant actions use the persistent header");
  assert.equal(document.querySelector(".Main > .Chat .chat-top-header"), null);
  const preservedChat=document.querySelector(".Main > .Chat");
  const assistantDraft=document.querySelector<HTMLTextAreaElement>(".Main > .Chat textarea")!;
  await act(async()=>{const setter=Object.getOwnPropertyDescriptor(dom.HTMLTextAreaElement.prototype,"value")!.set!;setter.call(assistantDraft,"Draft survives navigation");assistantDraft.dispatchEvent(new dom.Event("input",{bubbles:true}));});
  for(const label of ["Dashboard","Assistant","Settings","Assistant","Workspace","Assistant"]){await click(`.mobile-bottom-nav [aria-label="${label}"]`);assert.equal(document.querySelector(".Main > .Chat"),preservedChat,"Tab changes preserve the mounted conversation");}
  assert.equal(document.querySelector<HTMLTextAreaElement>(".Main > .Chat textarea")!.value,"Draft survives navigation","Switching screens preserves the unsent message");

  await back();
  assert.equal(document.querySelector('.mobile-bottom-nav [aria-selected="true"]')?.getAttribute("aria-label"), "Assistant", "Back at a root does not replay visited tabs");
  await click('.mobile-bottom-nav [aria-label="Workspace"]');
  await click('.workspace-hub-schedule');
  assert.ok(document.querySelector(".schedule-calendar-layout"), "Schedule defaults to the real calendar");
  await back(); assert.match(document.querySelector(".dashboard-section-title")!.textContent!, /Workspace/);
  await click('.workspace-hub-notes');
  await click('.note-card-item');
  assert.ok(document.querySelector(".note-editor-rich-canvas"));
  await back(); assert.ok(document.querySelector(".notes-cards-grid"), "Workspace note returns to its gallery");
  await back(); assert.match(document.querySelector(".dashboard-section-title")!.textContent!, /Workspace/);
  await click('.mobile-bottom-nav [aria-label="Dashboard"]');
  await click('.today-note-card');
  assert.ok(document.querySelector(".note-editor-rich-canvas"));
  await back(); assert.ok(document.querySelector(".overview-dashboard"), "A dashboard note returns directly to Dashboard");
  assert.equal(document.querySelector(".note-editor-rich-canvas"), null);
  await click('.mobile-bottom-nav [aria-label="Workspace"]');
  await click('.workspace-hub-notes');
  await click('[aria-label="Select notes"]');
  await click('.note-card-item');
  assert.match(document.querySelector('.notes-gallery-title')!.textContent!, /1 selected/);
  await back(); assert.ok(document.querySelector('.notes-cards-grid'), "Back exits selection before leaving the gallery");
  assert.equal(document.querySelector('.notes-selection-toolbar'), null);
  const { deleteLocalWorkspace } = await server.ssrLoadModule("/src/lib/localWorkspace.ts");
  await deleteLocalWorkspace(accountId);
  console.log("PASS: Calendar dates, month boundaries and leap days; note gallery grouping and selection retry; shared Android header and tab motion; parent Back navigation; existing workspace editing and focus flows.");
} finally {
  await act(async () => root.unmount()); await server.close(); await dom.happyDOM.abort();
  globalThis.fetch = originalFetch;
  for (const [name, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name); }
}
