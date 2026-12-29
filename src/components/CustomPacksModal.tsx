import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { CategoryPack } from '../game/types';

interface CustomPacksModalProps {
  isOpen: boolean;
  customPacks: CategoryPack[];
  onClose: () => void;
  onSavePacks: (packs: CategoryPack[]) => void;
  onSelectPack: (pack: CategoryPack) => void;
}

export function CustomPacksModal({
  isOpen,
  customPacks,
  onClose,
  onSavePacks,
  onSelectPack,
}: CustomPacksModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoriesText, setCategoriesText] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const startNew = () => {
    setEditingId('__new__');
    setName('');
    setDescription('');
    setCategoriesText('');
    setError(null);
  };

  const startEdit = (pack: CategoryPack) => {
    setEditingId(pack.id);
    setName(pack.name);
    setDescription(pack.description);
    setCategoriesText(pack.categories.join('\n'));
    setError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setError(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const categories = categoriesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (!trimmedName) {
      setError('Give your category list a name.');
      return;
    }
    if (categories.length === 0) {
      setError('Add at least one category (one per line).');
      return;
    }

    const id =
      editingId && editingId !== '__new__'
        ? editingId
        : `custom_${Date.now().toString(36)}`;

    const nextPack: CategoryPack = {
      id,
      name: trimmedName.slice(0, 48),
      description:
        description.trim().slice(0, 120) || 'Custom saved category list.',
      categories,
      isCustom: true,
    };

    const nextList =
      editingId && editingId !== '__new__'
        ? customPacks.map((p) => (p.id === id ? nextPack : p))
        : [nextPack, ...customPacks];

    onSavePacks(nextList);
    onSelectPack(nextPack);
    setEditingId(null);
    setError(null);
  };

  const handleDelete = (packId: string) => {
    const nextList = customPacks.filter((p) => p.id !== packId);
    onSavePacks(nextList);
    if (editingId === packId) {
      setEditingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#18181B]/45 dark:bg-black/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-lists-title"
    >
      <div className="bg-white dark:bg-[#1A1D24] w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border border-[#E4E0D8] dark:border-[#2E3340] max-h-[90vh] flex flex-col overflow-hidden animate-fade-lift">
        <div className="px-5 py-4 border-b border-[#E4E0D8] dark:border-[#2E3340] flex items-center justify-between gap-4">
          <div>
            <h2
              id="custom-lists-title"
              className="font-display text-xl font-bold text-[#18181B] dark:text-[#F4F4F6]"
            >
              Custom Category Lists
            </h2>
            <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] mt-0.5">
              Saved in this browser for future game nights.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom lists"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#57534E] dark:text-[#A1A6B3] hover:bg-[#F7F5F0] dark:hover:bg-[#232730] hover:text-[#18181B] dark:hover:text-[#F4F4F6] transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {editingId ? (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label
                  htmlFor="pack-name"
                  className="block text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] mb-1.5"
                >
                  List Name
                </label>
                <input
                  id="pack-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Family Reunion Favorites"
                  maxLength={48}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none text-sm text-[#18181B] dark:text-[#F4F4F6] placeholder:text-[#78716C] dark:placeholder:text-[#6B7280]"
                />
              </div>

              <div>
                <label
                  htmlFor="pack-description"
                  className="block text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] mb-1.5"
                >
                  Short Note <span className="text-[#57534E] dark:text-[#A1A6B3] font-normal">(optional)</span>
                </label>
                <input
                  id="pack-description"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Inside jokes, travel memories, kid-friendly prompts"
                  maxLength={120}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none text-sm text-[#18181B] dark:text-[#F4F4F6] placeholder:text-[#78716C] dark:placeholder:text-[#6B7280]"
                />
              </div>

              <div>
                <label
                  htmlFor="pack-categories"
                  className="block text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] mb-1.5"
                >
                  Categories <span className="text-[#57534E] dark:text-[#A1A6B3] font-normal">(one per line)</span>
                </label>
                <textarea
                  id="pack-categories"
                  rows={8}
                  value={categoriesText}
                  onChange={(e) => setCategoriesText(e.target.value)}
                  placeholder={'Grandma’s favorite recipe\nPlaces we visited\nPets we have owned\nBest road trip snack'}
                  className="w-full px-3.5 py-3 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none text-sm text-[#18181B] dark:text-[#F4F4F6] placeholder:text-[#78716C] dark:placeholder:text-[#6B7280] leading-relaxed"
                />
              </div>

              {error && (
                <p className="text-sm text-[#B91C1C] dark:text-[#F87171] font-medium" role="alert">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={cancelEdit}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#232730] hover:bg-[#F7F5F0] dark:hover:bg-[#2B303B] text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-sm font-semibold text-white transition-colors whitespace-nowrap"
                >
                  Save & Use List
                </button>
              </div>
            </form>
          ) : (
            <>
              <button
                type="button"
                onClick={startNew}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-dashed border-[#1D4ED8]/50 dark:border-[#3B82F6]/60 bg-[#1D4ED8]/5 dark:bg-[#3B82F6]/10 hover:bg-[#1D4ED8]/10 dark:hover:bg-[#3B82F6]/20 text-[#1D4ED8] dark:text-[#93C5FD] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Create New Category List</span>
              </button>

              {customPacks.length === 0 ? (
                <div className="text-center py-8 px-4">
                  <p className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]">
                    No custom lists saved yet
                  </p>
                  <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] mt-1">
                    Build a custom pack for birthdays, holidays, or inside jokes.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#E4E0D8] dark:divide-[#2E3340] border border-[#E4E0D8] dark:border-[#2E3340] rounded-xl overflow-hidden">
                  {customPacks.map((pack) => (
                    <li
                      key={pack.id}
                      className="p-4 bg-white dark:bg-[#1A1D24] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] truncate">
                          {pack.name}
                        </p>
                        <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] mt-0.5 tabular-nums">
                          {pack.categories.length} categories · {pack.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPack(pack);
                            onClose();
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F7F5F0] dark:bg-[#232730] hover:bg-[#EFECE6] dark:hover:bg-[#2B303B] text-xs font-semibold text-[#18181B] dark:text-[#F4F4F6] transition-colors whitespace-nowrap"
                        >
                          Use
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(pack)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#1A1D24] hover:bg-[#F7F5F0] dark:hover:bg-[#232730] text-xs font-semibold text-[#18181B] dark:text-[#F4F4F6] transition-colors whitespace-nowrap"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(pack.id)}
                          aria-label={`Delete ${pack.name}`}
                          className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#57534E] dark:text-[#A1A6B3] hover:text-[#B91C1C] dark:hover:text-[#F87171] hover:bg-[#B91C1C]/8 dark:hover:bg-[#DC2626]/15 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
