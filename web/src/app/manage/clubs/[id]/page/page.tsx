"use client";

import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CalendarDays,
  ChevronDown,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Handshake,
  Image as ImageIcon,
  Info,
  Link2,
  Plus,
  Trash2,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import { getClubPage, saveClubPage, uploadImage, type BlockType, type PageBlock, type PageItem } from "@/lib/api/showcase";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { BLOCK_NAMES } from "@/components/club-page-blocks";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-10 w-full rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";

const KINDS: Array<{ type: BlockType; icon: LucideIcon; hint: string; once?: boolean; max?: number }> = [
  { type: "about", icon: Info, hint: "Your description and links from club settings", once: true },
  { type: "text", icon: FileText, hint: "A heading and a few paragraphs" },
  { type: "stats", icon: BarChart3, hint: "Big numbers: members, events, wins", max: 6 },
  { type: "events", icon: CalendarDays, hint: "Your upcoming events, kept up to date", once: true },
  { type: "achievements", icon: Trophy, hint: "What your people have won", once: true },
  { type: "team", icon: Users, hint: "Your leads and core team, with positions", once: true },
  { type: "gallery", icon: ImageIcon, hint: "Photos you upload", max: 24 },
  { type: "sponsors", icon: Handshake, hint: "Names and logos of your sponsors", max: 30 },
  { type: "links", icon: Link2, hint: "Your website, socials, repositories", max: 20 },
];
const kind = (t: BlockType) => KINDS.find((k) => k.type === t)!;

const newId = (type: BlockType) => `${type}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Building the club's page: add blocks, drag them into order, fill them in,
 * hide what isn't ready. Nothing changes for visitors until it's saved.
 */
export default function ClubPageEditor() {
  const { state } = useAuth();
  const router = useRouter();
  const { id: clubId } = useParams<{ id: string }>();
  const { toast } = useToast();
  const [blocks, setBlocks] = useState<PageBlock[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getClubPage(clubId)
      .then((page) => {
        if (!page.can_edit) router.replace(`/clubs/${clubId}`);
        else setBlocks(page.blocks);
      })
      .catch(() => router.replace("/clubs"));
  }, [state.status, clubId, router]);

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!blocks) {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  function change(next: PageBlock[]) {
    setBlocks(next);
    setDirty(true);
  }
  const update = (id: string, patch: Partial<PageBlock>) => change(blocks!.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= blocks!.length || from === to) return;
    const next = [...blocks!];
    const [b] = next.splice(from, 1);
    next.splice(to, 0, b);
    change(next);
  };

  function add(type: BlockType) {
    const block: PageBlock = { id: newId(type), type, ...(kind(type).max ? { items: [] } : {}) };
    change([...blocks!, block]);
    setOpen(block.id);
    setAdding(false);
  }

  function remove(b: PageBlock) {
    if (!confirm(`Remove the ${b.title || BLOCK_NAMES[b.type]} block?`)) return;
    change(blocks!.filter((x) => x.id !== b.id));
  }

  function onDragOver(e: DragEvent, overId: string) {
    e.preventDefault();
    if (!dragging || dragging === overId) return;
    move(
      blocks!.findIndex((b) => b.id === dragging),
      blocks!.findIndex((b) => b.id === overId),
    );
  }

  async function save() {
    setSaving(true);
    try {
      const page = await saveClubPage(clubId, blocks!);
      setBlocks(page.blocks);
      setDirty(false);
      toast("Page saved.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  const used = new Set(blocks.map((b) => b.type));

  return (
    <main className="flex-1 pb-28">
      <div className="bg-navy px-5 pt-7 pb-6">
        <div className="mx-auto max-w-2xl">
          <Link href={`/clubs/${clubId}`} className="text-xs text-white/50 hover:text-white/80">&larr; Club page</Link>
          <h1 className="mt-3 text-[22px] font-bold text-white">Your club page</h1>
          <p className="mt-1 text-sm text-white/60">
            Add blocks, drag them into order and fill them in. Everyone can see the page, even without signing in.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl space-y-3 px-5 py-6">
        {blocks.length === 0 && <p className={`${card} p-6 text-center text-sm text-text-secondary`}>The page is empty. Add a block to start.</p>}
        {blocks.map((b, i) => {
          const K = kind(b.type);
          const isOpen = open === b.id;
          return (
            <div
              key={b.id}
              onDragOver={(e) => onDragOver(e, b.id)}
              onDrop={(e) => e.preventDefault()}
              className={`${card} overflow-hidden transition ${dragging === b.id ? "opacity-50 ring-2 ring-primary" : ""}`}
            >
              <div className="flex items-center gap-2 px-3 py-2.5">
                <span
                  draggable
                  onDragStart={(e) => {
                    setDragging(b.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => setDragging(null)}
                  className="cursor-grab text-text-secondary active:cursor-grabbing"
                  aria-hidden
                  title="Drag to move"
                >
                  <GripVertical size={18} />
                </span>
                <K.icon size={16} className="shrink-0 text-primary" aria-hidden />
                <button type="button" onClick={() => setOpen(isOpen ? null : b.id)} aria-expanded={isOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <span className={`truncate text-sm font-medium ${b.hidden ? "text-text-secondary line-through" : "text-text-primary"}`}>
                    {b.title || BLOCK_NAMES[b.type]}
                  </span>
                  {b.title && <span className="shrink-0 text-xs text-text-secondary">{BLOCK_NAMES[b.type]}</span>}
                  <ChevronDown size={14} className={`ml-auto shrink-0 text-text-secondary transition ${isOpen ? "rotate-180" : ""}`} />
                </button>
                <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp size={15} /></IconButton>
                <IconButton label="Move down" disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)}><ArrowDown size={15} /></IconButton>
                <IconButton label={b.hidden ? "Show on the page" : "Hide from the page"} onClick={() => update(b.id, { hidden: !b.hidden || undefined })}>
                  {b.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                </IconButton>
                <IconButton label="Remove" onClick={() => remove(b)}><Trash2 size={15} /></IconButton>
              </div>
              {isOpen && (
                <div className="space-y-3 border-t border-divider px-4 py-4">
                  <label className="block text-xs text-text-secondary">
                    Heading
                    <input value={b.title ?? ""} onChange={(e) => update(b.id, { title: e.target.value })} placeholder={BLOCK_NAMES[b.type]} maxLength={80} className={`${field} mt-1`} />
                  </label>
                  <BlockFields block={b} clubId={clubId} onChange={(patch) => update(b.id, patch)} />
                </div>
              )}
            </div>
          );
        })}

        {adding ? (
          <div className={`${card} p-3`}>
            <p className="px-1 pb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary">Add a block</p>
            <div className="grid gap-1 sm:grid-cols-2">
              {KINDS.map((k) => (
                <button
                  key={k.type}
                  type="button"
                  disabled={k.once && used.has(k.type)}
                  onClick={() => add(k.type)}
                  className="flex items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-primary/5 disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <k.icon size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                  <span>
                    <span className="block text-sm font-medium text-text-primary">{BLOCK_NAMES[k.type]}</span>
                    <span className="block text-xs text-text-secondary">{k.once && used.has(k.type) ? "Already on the page" : k.hint}</span>
                  </span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setAdding(false)} className="mt-2 px-1 text-xs text-text-secondary">Cancel</button>
          </div>
        ) : (
          blocks.length < 20 && (
            <button type="button" onClick={() => setAdding(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-divider py-4 text-sm font-semibold text-primary transition hover:border-primary">
              <Plus size={16} /> Add a block
            </button>
          )
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 border-t border-divider bg-surface-card px-5 py-3">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <p className="flex-1 text-xs text-text-secondary">{dirty ? "You have unsaved changes." : "All changes saved."}</p>
          <Link href={`/clubs/${clubId}`} className="rounded-xl border border-divider px-4 py-2.5 text-sm font-semibold text-text-primary">
            View page
          </Link>
          <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </main>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className="rounded-md p-1 text-text-secondary transition hover:bg-primary/10 hover:text-primary disabled:opacity-30 disabled:hover:bg-transparent">
      {children}
    </button>
  );
}

/** The form for one block's contents. */
function BlockFields({ block, clubId, onChange }: { block: PageBlock; clubId: string; onChange: (patch: Partial<PageBlock>) => void }) {
  const items = block.items ?? [];
  const setItems = (next: PageItem[]) => onChange({ items: next });
  const setItem = (i: number, patch: Partial<PageItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const removeItem = (i: number) => setItems(items.filter((_, j) => j !== i));
  const max = kind(block.type).max ?? 0;
  const note = (text: ReactNode) => <p className="text-xs text-text-secondary">{text}</p>;

  switch (block.type) {
    case "about":
      return note(
        <>
          Shows your club&apos;s description and links. Change them in <Link href={`/manage/clubs/${clubId}/settings`} className="text-primary">club settings</Link> (leads).
        </>,
      );
    case "events":
      return note("Lists your upcoming events. It updates by itself.");
    case "team":
      return note("Shows your leads and core team with their positions. Change positions from the members page.");
    case "achievements":
      return note(
        <>
          Shows your club&apos;s achievements. <Link href={`/manage/clubs/${clubId}/achievements`} className="text-primary">Add or manage them</Link>.
        </>,
      );
    case "text":
      return (
        <label className="block text-xs text-text-secondary">
          Text
          <textarea value={block.body ?? ""} onChange={(e) => onChange({ body: e.target.value })} rows={6} maxLength={5000} className={`${field} mt-1 h-auto py-2`} />
        </label>
      );
    case "stats":
      return (
        <ItemList count={items.length} max={max} onAdd={() => setItems([...items, { value: "", label: "" }])} addLabel="Add a number">
          {items.map((s, i) => (
            <div key={i} className="flex gap-2">
              <input value={s.value ?? ""} onChange={(e) => setItem(i, { value: e.target.value })} placeholder="120+" maxLength={20} aria-label={`Number ${i + 1}`} className={`${field} w-24`} />
              <input value={s.label ?? ""} onChange={(e) => setItem(i, { label: e.target.value })} placeholder="Members" maxLength={100} aria-label={`Label ${i + 1}`} className={field} />
              <IconButton label="Remove" onClick={() => removeItem(i)}><Trash2 size={15} /></IconButton>
            </div>
          ))}
        </ItemList>
      );
    case "links":
      return (
        <ItemList count={items.length} max={max} onAdd={() => setItems([...items, { label: "", url: "" }])} addLabel="Add a link">
          {items.map((l, i) => (
            <div key={i} className="flex gap-2">
              <input value={l.label ?? ""} onChange={(e) => setItem(i, { label: e.target.value })} placeholder="Instagram" maxLength={100} aria-label={`Link ${i + 1} name`} className={`${field} w-36`} />
              <input value={l.url ?? ""} onChange={(e) => setItem(i, { url: e.target.value })} placeholder="https://" maxLength={500} aria-label={`Link ${i + 1} address`} className={field} />
              <IconButton label="Remove" onClick={() => removeItem(i)}><Trash2 size={15} /></IconButton>
            </div>
          ))}
        </ItemList>
      );
    case "sponsors":
      return (
        <ItemList count={items.length} max={max} onAdd={() => setItems([...items, { label: "" }])} addLabel="Add a sponsor">
          {items.map((s, i) => (
            <div key={i} className="flex items-center gap-2">
              <ImagePick url={s.image_url} label="Logo" onPicked={(url) => setItem(i, { image_url: url })} />
              <div className="flex-1 space-y-1.5">
                <input value={s.label ?? ""} onChange={(e) => setItem(i, { label: e.target.value })} placeholder="Sponsor name" maxLength={100} aria-label={`Sponsor ${i + 1} name`} className={field} />
                <input value={s.url ?? ""} onChange={(e) => setItem(i, { url: e.target.value })} placeholder="https:// (optional)" maxLength={500} aria-label={`Sponsor ${i + 1} website`} className={field} />
              </div>
              <IconButton label="Remove" onClick={() => removeItem(i)}><Trash2 size={15} /></IconButton>
            </div>
          ))}
        </ItemList>
      );
    case "gallery":
      return <GalleryFields items={items} max={max} onChange={setItems} />;
  }
}

function ItemList({ count, max, onAdd, addLabel, children }: { count: number; max: number; onAdd: () => void; addLabel: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      {children}
      {count < max && (
        <button type="button" onClick={onAdd} className="text-xs font-medium text-primary">
          + {addLabel}
        </button>
      )}
    </div>
  );
}

function GalleryFields({ items, max, onChange }: { items: PageItem[]; max: number; onChange: (items: PageItem[]) => void }) {
  const { toast } = useToast();
  const [uploading, setUploading] = useState(0);

  async function pick(files: FileList) {
    const room = max - items.length;
    const chosen = [...files].slice(0, room);
    if (files.length > room) toast(`Up to ${max} photos; added the first ${room}.`, "error");
    setUploading(chosen.length);
    const added: PageItem[] = [];
    for (const f of chosen) {
      try {
        added.push({ image_url: await uploadImage(f) });
      } catch (err) {
        toast(`${f.name}: ${extractErrorMessage(err)}`, "error");
      }
      setUploading((n) => n - 1);
    }
    onChange([...items, ...added]);
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {items.map((p, i) => (
          <div key={p.image_url ?? i} className="space-y-1">
            <div className="relative">
              <img src={p.image_url} alt="" className="aspect-square w-full rounded-lg object-cover" />
              <button
                type="button"
                onClick={() => onChange(items.filter((_, j) => j !== i))}
                aria-label={`Remove photo ${i + 1}`}
                className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
              >
                <Trash2 size={13} />
              </button>
            </div>
            <input
              value={p.label ?? ""}
              onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
              placeholder="Caption"
              maxLength={100}
              aria-label={`Caption for photo ${i + 1}`}
              className={`${field} h-8 text-xs`}
            />
          </div>
        ))}
      </div>
      {items.length < max && (
        <label className="inline-block cursor-pointer text-xs font-semibold text-primary">
          {uploading > 0 ? `Uploading ${uploading}…` : "+ Upload photos"}
          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => e.target.files?.length && void pick(e.target.files)} />
        </label>
      )}
    </div>
  );
}

function ImagePick({ url, label, onPicked }: { url?: string; label: string; onPicked: (url: string) => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function pick(file: File) {
    setBusy(true);
    try {
      onPicked(await uploadImage(file));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <label className="flex h-[84px] w-20 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-divider text-center text-[11px] text-text-secondary hover:border-primary">
      {url ? <img src={url} alt="" className="h-full w-full object-contain" /> : busy ? "Uploading…" : `+ ${label}`}
      <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])} />
    </label>
  );
}
