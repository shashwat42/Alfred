import { ErrorNotice } from "../reliability/Notifications";
import { confirmAction } from "../../lib/confirmAction.ts";
import { NotePreview } from "./NotePreview.tsx";
import { isEmptyNoteDraft, notePlainText } from "../../lib/noteText.ts";
import { useState, useMemo, useEffect, useRef, useCallback, type ReactNode } from "react";
import {
    Copy,
    Type,
    ChevronLeft,
    Search,
    Plus,
    Minus,
    Trash2,
    Check,
    SquarePen,
    Bold,
    Italic,
    Underline,
    List,
    ListOrdered,
    Undo2,
    Redo2,
    X,
    MoreVertical,
    CircleCheck,
} from "lucide-react";
import type { NoteItem } from "../../types/notes.ts";

interface NotesViewProps {
    notes: NoteItem[];
    activeNote: NoteItem | null;
    onSelectNote: (note: NoteItem) => void;
    onSaveNote: (note: { id?: string; title?: string; content?: string }) => Promise<NoteItem | null>;
    onDeleteNote: (id: string) => Promise<boolean>;
    onBackToList: () => void;
    operationError?: string;
    hideCreateAction?: boolean;
}

const PRESET_FONT_SIZES = [12, 14, 15, 16, 18, 20, 24];

function sanitizeForPreview(htmlOrText: string): string[] {
    const plain = notePlainText(htmlOrText);
    return plain ? plain.split("\n").map(line => line.trim()).slice(0, 12) : [];
}

export function NotesView({
    notes,
    activeNote,
    onSelectNote,
    onSaveNote,
    onDeleteNote,
    onBackToList,
    hideCreateAction = false,
    operationError,
}: NotesViewProps) {
    const [searchQuery, setSearchQuery] = useState("");
    const [selectionMode, setSelectionMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [deletingSelection, setDeletingSelection] = useState(false);
    const toggleSelection = (id: string) => setSelectedIds(previous => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });
    useEffect(() => {
        if (!selectionMode || activeNote) return;
        const back = (event: Event) => {
            if (event.defaultPrevented) return;
            event.preventDefault(); setSelectionMode(false); setSelectedIds(new Set());
        };
        const escape = (event: KeyboardEvent) => { if (event.key === "Escape") back(event); };
        window.addEventListener("alfred:back", back, true);
        window.addEventListener("keydown", escape);
        return () => { window.removeEventListener("alfred:back", back, true); window.removeEventListener("keydown", escape); };
    }, [selectionMode, activeNote]);

    // Editor local state
    const [editId, setEditId] = useState<string | undefined>(activeNote?._id);
    const [title, setTitle] = useState(activeNote?.title ?? "");
    const [content, setContent] = useState(activeNote?.content ?? "");
    const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "unsaved">("saved");
    const [currentFontSize, setCurrentFontSize] = useState<number>(15);
    const [formatOpen, setFormatOpen] = useState(false);
    const [formatMoreOpen, setFormatMoreOpen] = useState(false);
    const [visibleFormatCount, setVisibleFormatCount] = useState(11);
    const formatSidebarRef = useRef<HTMLElement | null>(null);
    const formatMoreRef = useRef<HTMLButtonElement | null>(null);
    const formatToggleRef = useRef<HTMLButtonElement | null>(null);
    const closeFormatting = () => {
        setFormatOpen(false);
        setFormatMoreOpen(false);
        setIsFontSizeMenuOpen(false);
        formatToggleRef.current?.focus();
    };
    const [copyFeedback, setCopyFeedback] = useState("");
    const selectedRange = useRef<Range | null>(null);
    const [isFontSizeMenuOpen, setIsFontSizeMenuOpen] = useState(false);

    // Track active formatting states (bold, italic, underline, list)
    const [activeFormats, setActiveFormats] = useState({
        bold: false,
        italic: false,
        underline: false,
        bullet: false,
        numbered: false,
    });

    const editorRef = useRef<HTMLDivElement | null>(null);
    const isDeletingRef = useRef(false);
    const savingRef = useRef(false);
    const [saveRevision, setSaveRevision] = useState(0);
    const editorSessionRef = useRef(0);
    const latestEditRef = useRef({ title, content });
    useEffect(() => { latestEditRef.current = { title, content }; }, [title, content]);

    // Keep track of the last persisted values to avoid false "unsaved" flags on still notes
    const lastSavedRef = useRef<{ id?: string; title: string; content: string }>({
        id: activeNote?._id,
        title: activeNote?.title ?? "",
        content: activeNote?.content ?? "",
    });

    const isEditorOpen = Boolean(activeNote);

    useEffect(() => {
        const sidebar = formatSidebarRef.current;
        if (!formatOpen || !isEditorOpen || !sidebar) return;
        const measure = (height: number) => {
            if (height <= 0) return;
            // Reserve the close control and, when needed, the overflow control.
            const slots = Math.max(1, Math.floor((height - 64) / 48));
            setVisibleFormatCount(slots >= 11 ? 11 : slots - 1);
        };
        const resize = () => measure(sidebar.clientHeight);
        resize();
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(entries => measure(entries[0].contentRect.height));
        observer?.observe(sidebar);
        window.addEventListener("resize", resize);
        return () => { observer?.disconnect(); window.removeEventListener("resize", resize); };
    }, [formatOpen, isEditorOpen]);

    useEffect(() => {
        if (!formatMoreOpen && !isFontSizeMenuOpen) return;
        const outside = (event: PointerEvent) => {
            if (event.target instanceof Element && event.target.closest(".note-format-sidebar, .note-format-popover")) return;
            setFormatMoreOpen(false);
            setIsFontSizeMenuOpen(false);
        };
        document.addEventListener("pointerdown", outside);
        return () => document.removeEventListener("pointerdown", outside);
    }, [formatMoreOpen, isFontSizeMenuOpen]);

    useEffect(() => {
        window.dispatchEvent(new CustomEvent("alfred:note-open", { detail: isEditorOpen }));
        return () => { window.dispatchEvent(new CustomEvent("alfred:note-open", { detail: false })); };
    }, [isEditorOpen]);
    const rememberSelection = () => {
        const selection = window.getSelection();
        if (selection?.rangeCount && editorRef.current?.contains(selection.anchorNode)) selectedRange.current = selection.getRangeAt(0).cloneRange();
    };
    const restoreSelection = () => {
        const selection = window.getSelection();
        if (selectedRange.current && selection && editorRef.current?.contains(selectedRange.current.startContainer)) {
            selection.removeAllRanges(); selection.addRange(selectedRange.current);
        }
    };
    // Check active formatting at cursor position
    const checkActiveFormats = useCallback(() => {
        try {
            setActiveFormats({
                bold: document.queryCommandState("bold"),
                italic: document.queryCommandState("italic"),
                underline: document.queryCommandState("underline"),
                bullet: document.queryCommandState("insertUnorderedList"),
                numbered: document.queryCommandState("insertOrderedList"),
            });

            // Detect font size at current cursor selection
            const selection = window.getSelection();
            if (selection && selection.rangeCount > 0) {
                const node = selection.anchorNode;
                const element =
                    node?.nodeType === Node.ELEMENT_NODE
                        ? (node as HTMLElement)
                        : node?.parentElement;
                if (element) {
                    const computed = window.getComputedStyle(element).fontSize;
                    const parsed = parseInt(computed, 10);
                    if (!isNaN(parsed) && parsed >= 10 && parsed <= 40) {
                        setCurrentFontSize(parsed);
                    }
                }
            }
        } catch {
            // Ignore queryCommandState errors if not focused
        }
    }, []);

    // Synchronize local state with activeNote during render when activeNote changes
    const [prevActiveNote, setPrevActiveNote] = useState<NoteItem | null>(activeNote);
    if (activeNote?._id !== prevActiveNote?._id || Boolean(activeNote) !== Boolean(prevActiveNote)) {
        setPrevActiveNote(activeNote);
        setEditId(activeNote?._id);
        setTitle(activeNote?.title || "");
        setContent(activeNote?.content || "");
        setSaveStatus("saved");
    }

    // Keep DOM and lastSavedRef in sync when activeNote changes
    useEffect(() => {
        editorSessionRef.current++;
        lastSavedRef.current = {
            id: prevActiveNote?._id,
            title: prevActiveNote?.title || "",
            content: prevActiveNote?.content || "",
        };
        if (editorRef.current) {
            const noteContent = prevActiveNote?.content || "";
            if (editorRef.current.innerHTML !== noteContent) {
                editorRef.current.innerHTML = noteContent;
            }
        }
    }, [prevActiveNote]);

    // Debounced auto-save when user edits
    const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => {
        if (!isEditorOpen || isDeletingRef.current || savingRef.current) return;

        const isChanged =
            title.trim() !== lastSavedRef.current.title ||
            content !== lastSavedRef.current.content;

        if (!isChanged) {
            return;
        }

        // Do not auto-save completely empty draft note
        if (!editId && isEmptyNoteDraft(title, content)) {
            return;
        }

        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
        }

        saveTimeoutRef.current = setTimeout(async () => {
            if (isDeletingRef.current || savingRef.current) return;
            savingRef.current = true;
            const editorSession = editorSessionRef.current;
            setSaveStatus("saving");
            const result = await onSaveNote({
                id: editId,
                title: title.trim(),
                content,
            });
            savingRef.current = false;
            if (result || editorSession !== editorSessionRef.current) setSaveRevision(value => value + 1);
            if (editorSession !== editorSessionRef.current) return;
            if (result && !isDeletingRef.current) {
                if (!editId) {
                    setEditId(result._id);
                }
                lastSavedRef.current = {
                    id: result._id,
                    title: title.trim(),
                    content,
                };
                setSaveStatus(latestEditRef.current.title === title && latestEditRef.current.content === content ? "saved" : "unsaved");
            } else {
                setSaveStatus("unsaved");
            }
        }, 800);

        return () => {
            if (saveTimeoutRef.current) {
                clearTimeout(saveTimeoutRef.current);
            }
        };
    }, [title, content, editId, isEditorOpen, onSaveNote, saveRevision]);

    const handleEditorInput = () => {
        if (editorRef.current) {
            setContent(editorRef.current.innerHTML);
            setSaveStatus("unsaved");
            checkActiveFormats();
        }
    };

    // Rich text visual formatting
    const execCommand = (command: string, value: string | undefined = undefined) => {
        if (!editorRef.current) return;
        editorRef.current.focus();
        restoreSelection();
        document.execCommand(command, false, value);
        handleEditorInput();
        checkActiveFormats(); rememberSelection();
    };

    // Apply font size specifically to the active selection or current paragraph/line
    const applyFontSizeToSelection = (sizePx: number) => {
        setCurrentFontSize(sizePx);
        setIsFontSizeMenuOpen(false);
        if (!editorRef.current) return;
        editorRef.current.focus();
        restoreSelection();

        const selection = window.getSelection();
        if (!selection || !selection.rangeCount) return;
        const range = selection.getRangeAt(0);

        if (range.collapsed) {
            // Apply to enclosing block or paragraph
            let node: Node | null = range.startContainer;
            while (node && node !== editorRef.current && node.parentElement !== editorRef.current) {
                node = node.parentElement;
            }
            if (node && node instanceof HTMLElement) {
                node.style.fontSize = `${sizePx}px`;
                handleEditorInput();
                return;
            }
        }

        // Has selected text: wrap selection in styled span
        const span = document.createElement("span");
        span.style.fontSize = `${sizePx}px`;
        try {
            span.appendChild(range.extractContents());
            range.insertNode(span);
            selection.removeAllRanges();
            const newRange = document.createRange();
            newRange.selectNodeContents(span);
            selection.addRange(newRange);
            handleEditorInput();
        } catch {
            // Fallback: document font size
            document.execCommand("fontSize", false, "3");
        }
    };

    // List navigation: Enter and Backspace handling on empty list items
    const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key === "Enter") {
            const selection = window.getSelection();
            if (!selection || !selection.rangeCount) return;
            const anchor = selection.anchorNode;
            const li =
                anchor?.nodeType === Node.ELEMENT_NODE
                    ? (anchor as Element).closest("li")
                    : anchor?.parentElement?.closest("li");
            if (li) {
                const text = (li.textContent || "").trim();
                if (!text) {
                    // Enter on empty list item -> exit list cleanly
                    e.preventDefault();
                    document.execCommand("outdent", false);
                    handleEditorInput();
                }
            }
        } else if (e.key === "Backspace") {
            const selection = window.getSelection();
            if (!selection || !selection.rangeCount) return;
            const anchor = selection.anchorNode;
            const li =
                anchor?.nodeType === Node.ELEMENT_NODE
                    ? (anchor as Element).closest("li")
                    : anchor?.parentElement?.closest("li");
            if (li) {
                const text = (li.textContent || "").trim();
                if (!text) {
                    // Backspace on empty list item -> convert back to regular line at same position
                    e.preventDefault();
                    document.execCommand("outdent", false);
                    handleEditorInput();
                }
            }
        }
        setTimeout(checkActiveFormats, 10);
    };

    const handleManualSave = async () => {
        if (savingRef.current) return;
        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
        }

        if (!editId && isEmptyNoteDraft(title, content)) {
            setSaveStatus("saved");
            return;
        }

        savingRef.current = true;
        const editorSession = editorSessionRef.current;
        setSaveStatus("saving");
        const result = await onSaveNote({
            id: editId,
            title: title.trim(),
            content,
        });
        savingRef.current = false;
        if (result || editorSession !== editorSessionRef.current) setSaveRevision(value => value + 1);
        if (editorSession !== editorSessionRef.current) return;
        if (result) {
            if (!editId) {
                setEditId(result._id);
            }
            lastSavedRef.current = {
                id: result._id,
                title: title.trim(),
                content,
            };
            setSaveStatus(latestEditRef.current.title === title && latestEditRef.current.content === content ? "saved" : "unsaved");
        } else {
            setSaveStatus("unsaved");
        }
    };

    const leaveEditor = async (after?: () => void) => {
        if (savingRef.current) return;
        if (!editId && isEmptyNoteDraft(title, content)) {
            if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
            if (after) after(); else onBackToList();
            return;
        }
        await handleManualSave();
        const latest = latestEditRef.current, saved = lastSavedRef.current;
        if (latest.title.trim() === saved.title && latest.content === saved.content) { if (after) after(); else onBackToList(); }
    };
    const leaveRef = useRef(leaveEditor);
    useEffect(() => { leaveRef.current = leaveEditor; });
    useEffect(() => {
        if (!isEditorOpen) return;
        const back = (event: Event) => { if (document.querySelector("dialog[open]")) return; event.preventDefault(); void leaveRef.current(); };
        const navigate = (event: Event) => { event.preventDefault(); void leaveRef.current((event as CustomEvent<() => void>).detail); };
        window.addEventListener("alfred:back", back, true); window.addEventListener("alfred:before-navigate", navigate);
        return () => { window.removeEventListener("alfred:back", back, true); window.removeEventListener("alfred:before-navigate", navigate); };
    }, [isEditorOpen]);

    const handleDeleteCurrentNote = async () => {
        if (savingRef.current || isDeletingRef.current) return;
        // An async prompt must suspend autosave before it opens. A late save
        // must never recreate a note after its deletion has been accepted.
        isDeletingRef.current = true;
        if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        try {
            if (editId) {
                const confirmed = await confirmAction({ title: "Delete this note?", description: "This note will be permanently deleted. You can’t undo this.", item: title.trim() || "Untitled note", confirmLabel: "Delete note", cancelLabel: "Keep note" });
                if (!confirmed) return;
                if (!await onDeleteNote(editId)) return;
            }
            if (editorRef.current) editorRef.current.innerHTML = "";
            onBackToList();
        } finally {
            isDeletingRef.current = false;
            setSaveRevision(value => value + 1);
        }
    };

    const handleStartNewNote = () => {
        const draft: NoteItem = {
            _id: "",
            title: "",
            content: "",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };
        onSelectNote(draft);
    };

    // Filter valid notes (hide empty phantom notes)
    const validNotes = useMemo(() => {
        return notes.filter((n) => {
            if (!n._id) return false;
            const plainText = (n.content || "").replace(/<[^>]*>/g, "").trim();
            const cleanTitle = (n.title || "").trim();
            return plainText.length > 0 || cleanTitle.length > 0;
        });
    }, [notes]);

    const filteredNotes = useMemo(() => {
        if (!searchQuery.trim()) return validNotes;
        const q = searchQuery.toLowerCase();
        return validNotes.filter(
            (n) =>
                n.title?.toLowerCase().includes(q) ||
                n.content?.toLowerCase().includes(q)
        );
    }, [validNotes, searchQuery]);

    // Group notes by month
    const groupedNotes = useMemo(() => {
        const groups: { [key: string]: NoteItem[] } = {};
        const timestamp = (note: NoteItem) => new Date(note.updatedAt || note.createdAt || 0).getTime() || 0;
        for (const note of [...filteredNotes].sort((a, b) => timestamp(b) - timestamp(a))) {
            const dateStr = note.updatedAt || note.createdAt;
            const date = dateStr ? new Date(dateStr) : new Date(0);
            const monthLabel = dateStr && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "Recent";
            if (!groups[monthLabel]) {
                groups[monthLabel] = [];
            }
            groups[monthLabel].push(note);
        }
        return groups;
    }, [filteredNotes]);

    const formatCardDate = (dateStr?: string) => {
        if (!dateStr) return "";
        const date = new Date(dateStr);
        return date.toLocaleDateString("en-US", { day: "numeric", month: "short" });
    };

    // ----------------------------------------------------
    // Note Editor View (Visual WYSIWYG)
    // ----------------------------------------------------
    if (isEditorOpen) {
        const emptyDraft = !editId && isEmptyNoteDraft(title, content);
        const formattingActions: { id: string; label: string; icon: ReactNode; active?: boolean }[] = [
            { id: "copy", label: "Copy content", icon: <Copy size={17} /> },
            { id: "bold", label: "Bold", icon: <Bold size={17} />, active: activeFormats.bold },
            { id: "italic", label: "Italic", icon: <Italic size={17} />, active: activeFormats.italic },
            { id: "underline", label: "Underline", icon: <Underline size={17} />, active: activeFormats.underline },
            { id: "bullet", label: "Bullet List", icon: <List size={18} />, active: activeFormats.bullet },
            { id: "numbered", label: "Numbered List", icon: <ListOrdered size={18} />, active: activeFormats.numbered },
            { id: "smaller", label: "Decrease text size", icon: <Minus size={17} /> },
            { id: "font-size", label: "Pick font size for line / selection", icon: <span className="note-format-size-label">{currentFontSize}</span> },
            { id: "larger", label: "Increase text size", icon: <Plus size={17} /> },
            { id: "undo", label: "Undo", icon: <Undo2 size={17} /> },
            { id: "redo", label: "Redo", icon: <Redo2 size={17} /> },
        ];
        const handleFormatAction = (id: string) => {
            if (id === "copy") {
                if (!navigator.clipboard?.writeText) { setCopyFeedback("Copy is unavailable. Please select and copy the text."); return; }
                void navigator.clipboard.writeText(notePlainText(content)).then(() => setCopyFeedback("Copied content.")).catch(() => setCopyFeedback("Could not copy. Please select and copy the text."));
            } else if (id === "font-size") { setFormatMoreOpen(false); setIsFontSizeMenuOpen(open => !open); }
            else if (id === "smaller") applyFontSizeToSelection(Math.max(12, currentFontSize - 1));
            else if (id === "larger") applyFontSizeToSelection(Math.min(28, currentFontSize + 1));
            else execCommand(id === "bullet" ? "insertUnorderedList" : id === "numbered" ? "insertOrderedList" : id);
        };
        const formatActionButton = (action: typeof formattingActions[number]) => <button
            key={action.id} type="button" className={`note-format-btn ${action.active ? "is-active" : ""}`}
            data-format-action={action.id} title={action.label} aria-label={action.label} aria-pressed={action.active}
            aria-expanded={action.id === "font-size" ? isFontSizeMenuOpen : undefined}
            aria-controls={action.id === "font-size" ? "note-font-sizes" : undefined}
            onMouseDown={event => event.preventDefault()} onClick={() => handleFormatAction(action.id)}
        >{action.icon}</button>;
        return (
            <div key="note-editor" className="note-editor-wrapper" onKeyDown={(event) => {
                if (event.key === "Escape" && formatOpen) {
                    event.preventDefault();
                    if (formatMoreOpen || isFontSizeMenuOpen) {
                        event.stopPropagation();
                        setFormatMoreOpen(false);
                        setIsFontSizeMenuOpen(false);
                        (formatMoreRef.current ?? formatSidebarRef.current?.querySelector<HTMLButtonElement>("button"))?.focus();
                    } else closeFormatting();
                }
            }}>
                <ErrorNotice message={operationError} />
                {/* Editor Header */}
                <div className="note-editor-header">
                    <div className="note-editor-header-left">
                        <button
                            type="button"
                            className="section-header-button note-editor-icon-btn"
                            aria-label="Back to notes"
                            onClick={() => void leaveEditor()}
                            title="Back to notes"
                        >
                            <ChevronLeft size={24} />
                        </button>
                        <input
                            type="text"
                            className="note-editor-title-input"
                            aria-label="Note title"
                            placeholder="Title"
                            value={title}
                            onChange={(e) => {
                                setTitle(e.target.value);
                                setSaveStatus("unsaved");
                            }}
                        />
                    </div>

                    <div className="note-editor-header-right">
                        <button ref={formatToggleRef} type="button" className="note-format-toggle" aria-label="Toggle formatting sidebar" title="Formatting" aria-expanded={formatOpen} aria-controls="note-formatting" onPointerDown={rememberSelection} onClick={() => {
                            setFormatOpen(!formatOpen);
                            setFormatMoreOpen(false);
                            setIsFontSizeMenuOpen(false);
                        }}><Type size={18} /><span>Formatting</span></button>
                        {/* Prominent Save / Status Action Button */}
                        <button
                            type="button"
                            className={`note-save-action-btn status-${saveStatus}`}
                            onClick={handleManualSave}
                            disabled={emptyDraft || saveStatus !== "unsaved"}
                            title={emptyDraft ? "Empty drafts are not saved" : saveStatus === "saved" ? "All changes saved" : "Click to save"}
                        >
                            <Check size={16} />
                            <span>
                                {emptyDraft ? "Draft" : saveStatus === "saving"
                                    ? "Saving..."
                                    : saveStatus === "unsaved"
                                      ? "Save"
                                      : "Saved"}
                            </span>
                        </button>

                        <button
                            type="button"
                            className="note-editor-icon-btn delete-icon-btn"
                            disabled={saveStatus === "saving"}
                            aria-label="Delete note"
                            onClick={handleDeleteCurrentNote}
                            title="Delete note"
                        >
                            <Trash2 size={18} />
                        </button>
                    </div>
                </div>

                {/* Editor Visual Canvas */}
                <div className="note-editor-workspace">
                <div className="note-editor-body">
                    <div
                        ref={editorRef}
                        contentEditable
                        suppressContentEditableWarning
                        className="note-editor-rich-canvas"
                        role="textbox"
                        aria-label="Note content"
                        aria-multiline="true"
                        onInput={handleEditorInput}
                        onKeyDown={handleEditorKeyDown}
                        onKeyUp={() => { checkActiveFormats(); rememberSelection(); }}
                        onMouseUp={() => { checkActiveFormats(); rememberSelection(); }}
                        onTouchEnd={rememberSelection}
                        data-placeholder="Start typing your note here..."
                    />
                </div>

                <aside ref={formatSidebarRef} id="note-formatting" className="note-format-sidebar" aria-label="Formatting" hidden={!formatOpen} onPointerDownCapture={rememberSelection}>
                    <div className="note-format-sidebar-header">
                        <button type="button" className="note-editor-icon-btn" aria-label="Close formatting sidebar" title="Close formatting" onClick={closeFormatting}><X size={18} /></button>
                    </div>
                    <div className="note-format-tools" role="toolbar" aria-label="Formatting" aria-orientation="vertical">
                        {formattingActions.slice(0, visibleFormatCount).map(formatActionButton)}
                        {visibleFormatCount < formattingActions.length && <button ref={formatMoreRef} type="button" className="note-format-btn note-format-more" title="More formatting options" aria-label="More formatting options" aria-expanded={formatMoreOpen} aria-controls="note-format-overflow" onMouseDown={event => event.preventDefault()} onClick={() => { setFormatMoreOpen(open => !open); setIsFontSizeMenuOpen(false); }}><MoreVertical size={20} /></button>}
                    </div>
                </aside>
                {formatOpen && formatMoreOpen && visibleFormatCount < formattingActions.length && <div id="note-format-overflow" className="note-format-popover note-format-tools" role="toolbar" aria-label="More formatting options" aria-orientation="vertical" onPointerDownCapture={rememberSelection}>
                    {formattingActions.slice(visibleFormatCount).map(formatActionButton)}
                </div>}
                {formatOpen && isFontSizeMenuOpen && <div id="note-font-sizes" className="note-format-popover note-format-font-sizes" role="group" aria-label="Text size" onPointerDownCapture={rememberSelection}>
                    {PRESET_FONT_SIZES.map(size => <button key={size} type="button" className={
                        size === currentFontSize ? "note-size-option-btn active" : "note-size-option-btn"
                    } onMouseDown={event => event.preventDefault()} onClick={() => applyFontSizeToSelection(size)}>{size}px</button>)}
                </div>}
                </div>
                <p className="note-copy-feedback" role="status">{copyFeedback}</p>
            </div>
        );
    }

    // ----------------------------------------------------
    // Notes Card Gallery View
    // ----------------------------------------------------
    return (
        <div key="notes-gallery" className={`notes-gallery-wrapper ${selectionMode ? "is-selecting-notes" : ""}`}>
            {/* Gallery Top Action Bar */}
            <div className="notes-gallery-top-bar">
                <div className="notes-gallery-title-wrap">
                    <h3 className="notes-gallery-title" aria-live="polite">{selectionMode ? `${notes.filter(note => selectedIds.has(note._id)).length} selected` : "Your notes"}</h3>
                    <span className="notes-count-badge">{filteredNotes.length}</span>
                </div>

                <div className="notes-gallery-actions">
                    {selectionMode ? <>
                        <button type="button" className="notes-gallery-icon-btn notes-gallery-text-btn" disabled={deletingSelection || filteredNotes.length === 0} onClick={() => {
                            const allSelected = filteredNotes.every(note => selectedIds.has(note._id));
                            setSelectedIds(previous => { const next = new Set(previous); filteredNotes.forEach(note => { if (allSelected) next.delete(note._id); else next.add(note._id); }); return next; });
                        }}>{filteredNotes.length > 0 && filteredNotes.every(note => selectedIds.has(note._id)) ? "Deselect all" : "Select all"}</button>
                        <button type="button" className="notes-gallery-icon-btn notes-gallery-text-btn" disabled={deletingSelection} onClick={() => { setSelectionMode(false); setSelectedIds(new Set()); }}>Cancel</button>
                    </> : <>
                    <button type="button" className="notes-gallery-icon-btn" aria-label="Select notes" onClick={() => setSelectionMode(true)}><CircleCheck size={20} /></button>
                    {!hideCreateAction && <button
                        type="button"
                        className="notes-gallery-icon-btn highlight-add-btn"
                        onClick={handleStartNewNote}
                        title="Create New Note"
                    >
                        <Plus size={20} />
                        <span>New note</span>
                    </button>}
                    </>}
                </div>
            </div>

            <div className="notes-search-input-box calm-notes-search">
                <Search size={20} aria-hidden="true" />
                <input type="search" className="notes-search-input" aria-label="Search notes" placeholder="Search notes…" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} />
                {searchQuery && <button type="button" className="notes-search-clear" aria-label="Clear search" onClick={() => setSearchQuery("")}><X size={16} /></button>}
            </div>

            {/* Gallery Scroll Content with Month Sections */}
            <div className="notes-gallery-scroll-area">
                {Object.keys(groupedNotes).length === 0 ? (
                    <p className="workspace-empty">{searchQuery ? "No notes match your search." : "No notes yet. Capture your first idea."}</p>
                ) : (
                    Object.entries(groupedNotes).map(([month, monthNotes]) => (
                        <div key={month} className="notes-month-group">
                            <div className="notes-month-header">{month}</div>
                            <div className="notes-cards-grid">
                                {monthNotes.map((note) => {
                                    const displayTitle = note.title.trim() || "No title";
                                    const displayDate = formatCardDate(note.updatedAt || note.createdAt);

                                    return (
                                        <div
                                            key={note._id}
                                            className="note-card-item"
                                            role="button"
                                            tabIndex={0}
                                            aria-label={`${selectionMode ? "Select" : "Open note:"} ${displayTitle}`}
                                            aria-pressed={selectionMode ? selectedIds.has(note._id) : undefined}
                                            onKeyDown={(event) => {
                                                if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                                                    event.preventDefault();
                                                    if (selectionMode) toggleSelection(note._id); else onSelectNote(note);
                                                }
                                            }}
                                            onClick={() => { if (selectionMode) toggleSelection(note._id); else onSelectNote(note); }}
                                        >
                                            {/* Preview Card Box */}
                                            <div className="note-card-box" data-details={`${displayTitle}\n${sanitizeForPreview(note.content || "").join("\n")}`}>
                                                {selectionMode && <span className={`note-selection-circle ${selectedIds.has(note._id) ? "is-selected" : ""}`} aria-hidden="true">{selectedIds.has(note._id) && <Check size={17} />}</span>}
                                                <div className="note-card-content-preview">
                                                    {notePlainText(note.content) ? <NotePreview content={note.content} /> : <span className="note-preview-empty">Empty note</span>}
                                                </div>
                                                {!selectionMode && <button
                                                    type="button"
                                                    className="note-card-delete-quick-btn"
                                                    onClick={async (e) => {
                                                        e.stopPropagation();
                                                        if (await confirmAction({ title: "Delete this note?", description: "This note will be permanently deleted. You can’t undo this.", item: displayTitle, confirmLabel: "Delete note", cancelLabel: "Keep note" })) {
                                                            void onDeleteNote(note._id);
                                                        }
                                                    }}
                                                    title="Delete note"
                                                    aria-label={`Delete note: ${displayTitle}`}
                                                >
                                                    <Trash2 size={14} />
                                                </button>}
                                            </div>

                                            {/* Note Info Underneath Card */}
                                            <div className="note-card-footer">
                                                <h4 className="note-card-title" title={displayTitle}>
                                                    {displayTitle}
                                                </h4>
                                                <span className="note-card-date">{displayDate}</span>
                                                {!selectionMode && <button type="button" className="note-card-edit-btn" aria-label={`Edit note: ${displayTitle}`} title="Edit note" onClick={(event) => { event.stopPropagation(); onSelectNote(note); }}><SquarePen size={17} /></button>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))
                )}
            </div>
            {selectionMode && <div className="notes-selection-toolbar"><button type="button" className="notes-gallery-icon-btn notes-gallery-text-btn" disabled={deletingSelection || !notes.some(note => selectedIds.has(note._id))} onClick={async () => {
                const ids = notes.filter(note => selectedIds.has(note._id)).map(note => note._id);
                if (!await confirmAction({ title: `Delete ${ids.length} ${ids.length === 1 ? "note" : "notes"}?`, description: "Selected notes will be permanently deleted. You can’t undo this.", item: `${ids.length} selected ${ids.length === 1 ? "note" : "notes"}`, confirmLabel: "Delete selected", cancelLabel: "Keep notes" })) return;
                setDeletingSelection(true);
                try {
                    const remaining = new Set(ids);
                    for (const id of ids) if (await onDeleteNote(id)) remaining.delete(id);
                    setSelectedIds(remaining);
                    if (!remaining.size) setSelectionMode(false);
                } finally { setDeletingSelection(false); }
            }}><Trash2 size={20} />{deletingSelection ? "Deleting…" : "Delete selected"}</button></div>}
        </div>
    );
}
