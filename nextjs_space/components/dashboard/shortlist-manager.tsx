'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bookmark,
  Building2,
  Check,
  Copy,
  Edit,
  ExternalLink,
  GripVertical,
  Loader2,
  Plus,
  PlusCircle,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  ShortlistItemInput,
  slugifyClientName,
  validateShortlistSlug,
} from '@/lib/shortlists';

interface MicrositeOption {
  id: string;
  slug: string;
  status: string;
  projectName: string;
  builderName: string;
  location: string;
  city: string;
  priceRangeMin: string;
  priceRangeMax: string;
  thumbnailUrl: string;
}

interface ShortlistRecord {
  id: string;
  slug: string;
  clientName: string;
  introNote: string;
  items: ShortlistItemInput[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export default function ShortlistManager() {
  const [shortlists, setShortlists] = useState<ShortlistRecord[]>([]);
  const [microsites, setMicrosites] = useState<MicrositeOption[]>([]);
  const [blockedBuilderSlugs, setBlockedBuilderSlugs] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [listSearch, setListSearch] = useState('');

  // Form / editor mode
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [introNote, setIntroNote] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [selectedItems, setSelectedItems] = useState<ShortlistItemInput[]>([]);
  const [pickerSearch, setPickerSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<ShortlistRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchShortlists = async () => {
    try {
      const res = await fetch('/api/shortlists');
      const data = await res.json();
      if (!res.ok) {
        toast.error(data?.error ?? 'Failed to load shortlists');
        return;
      }
      setShortlists(data?.shortlists ?? []);
      setMicrosites(data?.microsites ?? []);
      setBlockedBuilderSlugs(data?.blockedBuilderSlugs ?? []);
    } catch {
      toast.error('Failed to load shortlists');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShortlists();
  }, []);

  const micrositeById = useMemo(
    () => new Map(microsites.map((m) => [m.id, m])),
    [microsites]
  );

  const filteredShortlists = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return shortlists;
    return shortlists.filter(
      (s) =>
        s.clientName.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q)
    );
  }, [shortlists, listSearch]);

  const filteredPickerMicrosites = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return microsites;
    return microsites.filter(
      (m) =>
        m.projectName.toLowerCase().includes(q) ||
        m.builderName.toLowerCase().includes(q) ||
        m.location.toLowerCase().includes(q) ||
        m.city.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q)
    );
  }, [microsites, pickerSearch]);

  const selectedIdsSet = useMemo(
    () => new Set(selectedItems.map((i) => i.microsite_id)),
    [selectedItems]
  );

  const slugCheck = useMemo(() => {
    if (!slug.trim()) return { valid: false, error: 'URL slug is required' };
    const baseValidation = validateShortlistSlug(slug, blockedBuilderSlugs);
    if (!baseValidation.valid) return baseValidation;
    const duplicate = shortlists.find(
      (s) => s.slug === baseValidation.normalized && s.id !== editingId
    );
    if (duplicate) {
      return {
        valid: false,
        normalized: baseValidation.normalized,
        error: `Slug "${baseValidation.normalized}" is already used by ${duplicate.clientName}`,
      };
    }
    return baseValidation;
  }, [slug, blockedBuilderSlugs, shortlists, editingId]);

  const openCreateForm = () => {
    setEditingId(null);
    setClientName('');
    setSlug('');
    setSlugManuallyEdited(false);
    setIntroNote('');
    setIsActive(true);
    setSelectedItems([]);
    setPickerSearch('');
    setMode('form');
  };

  const openEditForm = (record: ShortlistRecord) => {
    setEditingId(record.id);
    setClientName(record.clientName);
    setSlug(record.slug);
    setSlugManuallyEdited(true);
    setIntroNote(record.introNote ?? '');
    setIsActive(record.isActive);
    const sorted = Array.isArray(record.items)
      ? [...record.items]
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          .map((item, idx) => ({
            microsite_id: item.microsite_id,
            advisor_note: item.advisor_note ?? '',
            sort_order: idx,
          }))
      : [];
    setSelectedItems(sorted);
    setPickerSearch('');
    setMode('form');
  };

  const handleClientNameChange = (value: string) => {
    setClientName(value);
    if (!slugManuallyEdited) {
      setSlug(slugifyClientName(value));
    }
  };

  const handleSlugChange = (value: string) => {
    setSlugManuallyEdited(true);
    setSlug(value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-{2,}/g, '-'));
  };

  const toggleMicrositeSelection = (micrositeId: string) => {
    if (selectedIdsSet.has(micrositeId)) {
      setSelectedItems((prev) =>
        prev
          .filter((item) => item.microsite_id !== micrositeId)
          .map((item, idx) => ({ ...item, sort_order: idx }))
      );
    } else {
      setSelectedItems((prev) => [
        ...prev,
        {
          microsite_id: micrositeId,
          advisor_note: '',
          sort_order: prev.length,
        },
      ]);
    }
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= selectedItems.length) return;
    setSelectedItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((item, idx) => ({ ...item, sort_order: idx }));
    });
  };

  const handleDropOnItem = (dropIndex: number) => {
    if (draggedIndex === null || draggedIndex === dropIndex) {
      setDraggedIndex(null);
      return;
    }
    setSelectedItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(draggedIndex, 1);
      next.splice(dropIndex, 0, moved);
      return next.map((item, idx) => ({ ...item, sort_order: idx }));
    });
    setDraggedIndex(null);
  };

  const updateAdvisorNote = (index: number, note: string) => {
    setSelectedItems((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, advisor_note: note } : item
      )
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      toast.error('Client Name is required');
      return;
    }
    if (!slugCheck.valid) {
      toast.error(slugCheck.error || 'Invalid URL slug');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        client_name: clientName.trim(),
        slug: slug.trim().toLowerCase().replace(/^-+|-+$/g, ''),
        intro_note: introNote.trim(),
        is_active: isActive,
        items: selectedItems.map((item, idx) => ({
          microsite_id: item.microsite_id,
          advisor_note: item.advisor_note.trim(),
          sort_order: idx,
        })),
      };

      const url = editingId ? `/api/shortlists/${editingId}` : '/api/shortlists';
      const method = editingId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data?.error ?? 'Failed to save shortlist');
        return;
      }

      toast.success(editingId ? 'Shortlist updated' : 'Shortlist created');
      await fetchShortlists();
      setMode('list');
    } catch {
      toast.error('Failed to save shortlist');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (record: ShortlistRecord, nextActive: boolean) => {
    setShortlists((prev) =>
      prev.map((s) => (s.id === record.id ? { ...s, isActive: nextActive } : s))
    );
    try {
      const res = await fetch(`/api/shortlists/${record.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (!res.ok) {
        throw new Error('Failed');
      }
      toast.success(
        nextActive
          ? `${record.clientName} shortlist activated`
          : `${record.clientName} shortlist paused`
      );
    } catch {
      setShortlists((prev) =>
        prev.map((s) =>
          s.id === record.id ? { ...s, isActive: record.isActive } : s
        )
      );
      toast.error('Failed to update shortlist status');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/shortlists/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        toast.error(data?.error ?? 'Failed to delete shortlist');
        return;
      }
      setShortlists((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      toast.success('Shortlist deleted');
      setDeleteTarget(null);
    } catch {
      toast.error('Failed to delete shortlist');
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyLink = (record: ShortlistRecord) => {
    const shareUrl = `https://11estates.com/${record.slug}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedId(record.id);
    toast.success(`Copied ${shareUrl}`);
    setTimeout(() => {
      setCopiedId((current) => (current === record.id ? null : current));
    }, 1800);
  };

  if (mode === 'form') {
    return (
      <div className="max-w-5xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => setMode('list')}
              className="inline-flex items-center gap-1.5 text-xs text-white/50 hover:text-white mb-2 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Shortlists
            </button>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              {editingId ? 'Edit Client Shortlist' : 'Create Client Shortlist'}
            </h1>
            <p className="text-white/50 text-sm mt-1">
              Curate microsites and optional advisor notes for a personalized buyer link
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-6">
          {/* Client & URL Details */}
          <div className="bg-[#141414] border border-white/10 rounded-xl p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium uppercase tracking-wider text-white/60">
                  Client Name <span className="text-[#c8a45e]">*</span>
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => handleClientNameChange(e.target.value)}
                  placeholder="e.g. Mark Zuckerberg"
                  required
                  className="w-full px-3.5 py-2.5 bg-[#0a0a0a] border border-white/10 rounded-lg text-sm text-white placeholder:text-white/25 focus:ring-2 focus:ring-[#c8a45e]/40 focus:border-[#c8a45e]/60 outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium uppercase tracking-wider text-white/60">
                  URL Slug <span className="text-[#c8a45e]">*</span>
                </label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  placeholder="e.g. mark-zuckerberg"
                  required
                  className={`w-full px-3.5 py-2.5 bg-[#0a0a0a] border rounded-lg text-sm font-mono text-white placeholder:text-white/25 focus:ring-2 outline-none ${
                    slug && !slugCheck.valid
                      ? 'border-red-500/60 focus:ring-red-500/30'
                      : 'border-white/10 focus:ring-[#c8a45e]/40 focus:border-[#c8a45e]/60'
                  }`}
                />
                {slug && !slugCheck.valid ? (
                  <p className="text-xs text-red-400">{slugCheck.error}</p>
                ) : (
                  <p className="text-xs text-white/40 font-mono">
                    Share link:{' '}
                    <span className="text-[#c8a45e]">
                      https://11estates.com/{slug || 'client-slug'}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium uppercase tracking-wider text-white/60">
                Intro Note <span className="text-white/30 font-normal">(Optional)</span>
              </label>
              <textarea
                rows={3}
                value={introNote}
                onChange={(e) => setIntroNote(e.target.value)}
                placeholder="Short personalized note shown at the top of the client's shortlist..."
                className="w-full px-3.5 py-2.5 bg-[#0a0a0a] border border-white/10 rounded-lg text-sm text-white placeholder:text-white/25 focus:ring-2 focus:ring-[#c8a45e]/40 focus:border-[#c8a45e]/60 outline-none resize-y"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <div>
                <p className="text-sm font-medium text-white">Active Shortlist</p>
                <p className="text-xs text-white/40">
                  Inactive shortlists return 404 on the public API
                </p>
              </div>
              <Switch checked={isActive} onCheckedChange={setIsActive} />
            </div>
          </div>

          {/* Searchable Multi-Select Picker + Ordered Selected Properties */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: Microsites Picker */}
            <div className="bg-[#141414] border border-white/10 rounded-xl p-5 flex flex-col space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Add Properties
                  </h2>
                  <p className="text-xs text-white/40">
                    Search and select from {microsites.length} microsites
                  </p>
                </div>
                <Badge variant="outline" className="border-white/15 text-white/70">
                  {selectedItems.length} selected
                </Badge>
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search project, builder, or location..."
                  className="w-full pl-9 pr-3 py-2 bg-[#0a0a0a] border border-white/10 rounded-lg text-sm text-white placeholder:text-white/30 focus:ring-2 focus:ring-[#c8a45e]/40 outline-none"
                />
              </div>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {filteredPickerMicrosites.length === 0 ? (
                  <p className="text-sm text-white/40 text-center py-8">
                    No matching microsites found.
                  </p>
                ) : (
                  filteredPickerMicrosites.map((m) => {
                    const isSelected = selectedIdsSet.has(m.id);
                    return (
                      <div
                        key={m.id}
                        onClick={() => toggleMicrositeSelection(m.id)}
                        className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border cursor-pointer transition ${
                          isSelected
                            ? 'bg-[#c8a45e]/10 border-[#c8a45e]/40'
                            : 'bg-[#0a0a0a] border-white/5 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {m.thumbnailUrl ? (
                            <Image
                              src={m.thumbnailUrl}
                              alt={m.projectName}
                              width={40}
                              height={40}
                              className="w-10 h-10 object-cover rounded-md border border-white/10 flex-shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-md bg-white/5 border border-white/10 flex items-center justify-center flex-shrink-0">
                              <Building2 className="w-4 h-4 text-[#c8a45e]/70" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {m.projectName}
                            </p>
                            <p className="text-xs text-white/45 truncate">
                              {m.builderName}
                              {m.location ? ` · ${m.location}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${
                              m.status === 'PUBLISHED'
                                ? 'border-emerald-500/30 text-emerald-400'
                                : 'border-amber-500/30 text-amber-300'
                            }`}
                          >
                            {m.status === 'PUBLISHED' ? 'Live' : 'Draft'}
                          </Badge>
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium ${
                              isSelected
                                ? 'bg-[#c8a45e] text-black'
                                : 'bg-white/10 text-white/80'
                            }`}
                          >
                            {isSelected ? (
                              <>
                                <Check className="w-3 h-3" /> Added
                              </>
                            ) : (
                              <>
                                <Plus className="w-3 h-3" /> Add
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Selected Order & Advisor Notes */}
            <div className="bg-[#141414] border border-white/10 rounded-xl p-5 flex flex-col space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Shortlisted Order & Advisor Notes
                </h2>
                <p className="text-xs text-white/40">
                  Reorder properties with arrows or drag-and-drop and add optional 1-line notes
                </p>
              </div>

              {selectedItems.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 border border-dashed border-white/10 rounded-lg text-center px-4">
                  <Bookmark className="w-8 h-8 text-white/20 mb-2" />
                  <p className="text-sm text-white/50">No properties selected yet</p>
                  <p className="text-xs text-white/30 mt-1">
                    Click properties on the left to add them to this shortlist
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[470px] overflow-y-auto pr-1">
                  {selectedItems.map((item, idx) => {
                    const m = micrositeById.get(item.microsite_id);
                    return (
                      <div
                        key={item.microsite_id}
                        draggable
                        onDragStart={() => setDraggedIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleDropOnItem(idx)}
                        onDragEnd={() => setDraggedIndex(null)}
                        className={`p-3.5 rounded-lg bg-[#0a0a0a] border space-y-2.5 transition ${
                          draggedIndex === idx
                            ? 'border-[#c8a45e] opacity-60'
                            : 'border-white/10'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <GripVertical className="w-4 h-4 text-white/25 cursor-grab flex-shrink-0" />
                            <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-[#c8a45e]/15 text-[#c8a45e] font-semibold">
                              #{idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">
                                {m?.projectName ?? 'Unavailable Microsite'}
                              </p>
                              <p className="text-xs text-white/45 truncate">
                                {m?.builderName ?? item.microsite_id}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveItem(idx, -1)}
                              title="Move up"
                              className="p-1.5 rounded bg-white/5 text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-25 disabled:cursor-not-allowed transition"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === selectedItems.length - 1}
                              onClick={() => moveItem(idx, 1)}
                              title="Move down"
                              className="p-1.5 rounded bg-white/5 text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-25 disabled:cursor-not-allowed transition"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleMicrositeSelection(item.microsite_id)}
                              title="Remove"
                              className="p-1.5 rounded bg-white/5 text-white/50 hover:text-red-400 hover:bg-red-500/10 transition"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={item.advisor_note}
                          onChange={(e) => updateAdvisorNote(idx, e.target.value)}
                          placeholder="Optional 1-line Advisor Note..."
                          className="w-full px-3 py-1.5 bg-[#141414] border border-white/10 rounded text-xs text-white placeholder:text-white/30 focus:ring-1 focus:ring-[#c8a45e]/50 outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="px-4 py-2.5 rounded-lg border border-white/10 text-sm text-white/70 hover:text-white hover:bg-white/5 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !slugCheck.valid || !clientName.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#c8a45e] text-black rounded-lg text-sm font-semibold hover:bg-[#d4b06a] disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {editingId ? 'Save Changes' : 'Save Shortlist'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Client Shortlists
          </h1>
          <p className="text-white/50 text-sm mt-1">
            Curate property shortlists and copy clean share links for buyers
          </p>
        </div>
        <button
          onClick={openCreateForm}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#c8a45e] text-black rounded-lg text-sm font-semibold hover:bg-[#d4b06a] transition shadow-sm self-start sm:self-auto"
        >
          <PlusCircle className="w-4 h-4" /> Create Shortlist
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
        <input
          type="text"
          value={listSearch}
          onChange={(e) => setListSearch(e.target.value)}
          placeholder="Search by client name or slug..."
          className="w-full pl-10 pr-4 py-2.5 bg-[#141414] border border-white/10 rounded-lg text-sm text-white placeholder:text-white/30 focus:ring-2 focus:ring-[#c8a45e]/50 outline-none"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-[#c8a45e]" />
        </div>
      ) : filteredShortlists.length === 0 ? (
        <div className="text-center py-20 bg-[#141414] border border-white/10 rounded-xl">
          <Bookmark className="w-12 h-12 text-white/20 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-white/70">
            {listSearch ? 'No matching shortlists' : 'No client shortlists yet'}
          </h3>
          <p className="text-white/40 text-sm mt-1 mb-5">
            {listSearch
              ? 'Try another search query'
              : 'Create your first curated property shortlist for a buyer'}
          </p>
          {!listSearch && (
            <button
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#c8a45e] text-black rounded-lg text-sm font-semibold hover:bg-[#d4b06a] transition"
            >
              <PlusCircle className="w-4 h-4" /> Create Shortlist
            </button>
          )}
        </div>
      ) : (
        <div className="bg-[#141414] border border-white/10 rounded-xl overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="border-white/10 bg-white/5 hover:bg-white/5">
                <TableHead className="py-3 px-4 text-xs font-semibold text-white/50 uppercase tracking-wider">
                  Client Name
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-white/50 uppercase tracking-wider">
                  Slug
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-white/50 uppercase tracking-wider">
                  Properties
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-white/50 uppercase tracking-wider">
                  Active
                </TableHead>
                <TableHead className="py-3 px-4 text-xs font-semibold text-white/50 uppercase tracking-wider">
                  Share Link
                </TableHead>
                <TableHead className="py-3 px-4 text-right text-xs font-semibold text-white/50 uppercase tracking-wider">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredShortlists.map((record) => {
                const count = Array.isArray(record.items) ? record.items.length : 0;
                const shareUrl = `https://11estates.com/${record.slug}`;
                const isCopied = copiedId === record.id;

                return (
                  <TableRow
                    key={record.id}
                    className="border-b border-white/5 hover:bg-white/5 transition-colors"
                  >
                    <TableCell className="py-3 px-4">
                      <p className="font-semibold text-white">{record.clientName}</p>
                      {record.introNote && (
                        <p className="text-xs text-white/40 max-w-xs truncate mt-0.5">
                          {record.introNote}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="py-3 px-4">
                      <span className="font-mono text-xs text-[#c8a45e] bg-[#c8a45e]/10 px-2 py-1 rounded">
                        /{record.slug}
                      </span>
                    </TableCell>
                    <TableCell className="py-3 px-4">
                      <Badge variant="outline" className="border-white/15 text-white/80">
                        {count} {count === 1 ? 'property' : 'properties'}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={record.isActive}
                          onCheckedChange={(checked) =>
                            handleToggleActive(record, checked)
                          }
                        />
                        <span
                          className={`text-xs ${
                            record.isActive ? 'text-emerald-400' : 'text-white/40'
                          }`}
                        >
                          {record.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyLink(record)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white/80 hover:text-white bg-white/5 hover:bg-white/10 rounded-md border border-white/10 transition"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> Copy Link
                            </>
                          )}
                        </button>
                        <a
                          href={shareUrl}
                          target="_blank"
                          rel="noreferrer"
                          title={shareUrl}
                          className="inline-flex items-center justify-center p-1.5 text-white/40 hover:text-[#c8a45e] bg-white/5 hover:bg-white/10 rounded-md border border-white/10 transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </TableCell>
                    <TableCell className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(record)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-white/75 hover:text-white bg-white/5 hover:bg-white/10 rounded-md border border-white/10 transition"
                        >
                          <Edit className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(record)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-red-400/80 hover:text-red-300 bg-red-500/5 hover:bg-red-500/15 rounded-md border border-red-500/20 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="bg-[#141414] border-white/10 text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Shortlist?</AlertDialogTitle>
            <AlertDialogDescription className="text-white/60">
              This will permanently remove the shortlist for{' '}
              <span className="text-white font-medium">{deleteTarget?.clientName}</span>{' '}
              (<span className="font-mono">/{deleteTarget?.slug}</span>).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-white/5 border-white/10 text-white hover:bg-white/10 hover:text-white">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              disabled={deleting}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleting ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
