import React, { useState, useEffect } from 'react';
import { Plus, Search, Edit, Trash2, Layers, Tag, X, Filter, Loader2, AlertCircle } from 'lucide-react';
import { useData } from '../../../context/DataContext';
import { useToast } from '../../../context/ToastContext';
import { UniformCategory } from '../../../types';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { validateSearchQuery } from '../../../utils/validation';

export const UniformCategoryView: React.FC<{tabs?: React.ReactNode}> = ({ tabs }) => {
  const { uniformCategories = [], addUniformCategory, updateUniformCategory, deleteUniformCategory, fetchUniformData } = useData();
  const { addToast } = useToast();

  useEffect(() => {
    if (fetchUniformData) {
      fetchUniformData();
    }
  }, []);

  const [query, setQuery] = useState('');
  const [searchError, setSearchError] = useState<string | undefined>(undefined);
  const [filterCategory, setFilterCategory] = useState('All');

  const handleSearchChange = (value: string) => {
    setQuery(value);
    setCurrentPage(1);
    const check = validateSearchQuery(value, 60);
    setSearchError(check.isValid ? undefined : check.error);
  };
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<UniformCategory | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<UniformCategory | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [form, setForm] = useState<Partial<UniformCategory>>({
    name: '',
    description: ''
  });

  const filtered = (uniformCategories || []).filter(c => {
    if (!c) return false;
    const catName = (c.name || (c as any).categoryName || '').toLowerCase().trim();
    const isPkg = catName.includes('package') || catName.includes('kit') || (catName.includes('base') && (catName.includes('boys') || catName.includes('girls')));
    if (isPkg) return false;
    const catDesc = (c.description || '').toLowerCase();
    const q = (query || '').toLowerCase().trim();
    const matchQuery = !q || catName.includes(q) || catDesc.includes(q);

    const fLower = (filterCategory || '').toLowerCase().trim();
    const matchCategory = !filterCategory || filterCategory === 'All' || fLower === '' || catName === fLower || catName.includes(fLower);
    return matchQuery && matchCategory;
  });

  const paginated = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const handleOpenAdd = () => {
    setEditingCategory(null);
    setForm({ name: '', description: '' });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (c: UniformCategory) => {
    setEditingCategory(c);
    setForm({
      ...c,
      name: c.name || (c as any).categoryName || '',
      description: c.description || ''
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const catName = form.name?.trim() || (form as any).categoryName?.trim();
    if (!catName) {
      addToast('error', 'Validation Error', 'Category name is required.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingCategory) {
        await updateUniformCategory(editingCategory.id, { ...form, name: catName, categoryName: catName });
        addToast('success', 'Category Updated', `Updated uniform category ${catName}`);
      } else {
        await addUniformCategory({ ...form, name: catName, categoryName: catName } as Omit<UniformCategory, 'id'>);
        addToast('success', 'Category Added', `Added uniform category ${catName}`);
      }
      setIsModalOpen(false);
    } catch (err: any) {
      addToast('error', 'Error', err?.message || 'Failed to save uniform category');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="w-6 h-6 text-sky-600" /> Uniform Categories
          </h2>
        </div>
        <button
          onClick={handleOpenAdd}
          className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-lg shadow-sky-500/20 flex items-center gap-1.5 transition-all"
        >
          <Plus className="w-4 h-4" /> Add Uniform Category
        </button>
      </div>

      {tabs}

      <div className="glass-card p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-3 shadow-sm">
        <div className="flex flex-col w-full sm:w-72">
          <div className="relative w-full">
            <Search
              className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                searchError ? 'text-rose-500' : 'text-slate-400'
              }`}
            />
            <input
              type="text"
              data-skip-global-validation="true"
              data-search-input="true"
              maxLength={65}
              placeholder="Search by category name..."
              value={query}
              onChange={e => handleSearchChange(e.target.value)}
              onBlur={() => {
                const check = validateSearchQuery(query, 60);
                setSearchError(check.isValid ? undefined : check.error);
              }}
              aria-invalid={Boolean(searchError)}
              className={`w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white outline-none focus:ring-2 transition-all font-medium ${
                searchError
                  ? 'border-rose-500 dark:border-rose-500 focus:border-rose-500 focus:ring-rose-500/25'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-sky-500/20 focus:border-sky-500'
              }`}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => handleSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {searchError && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{searchError}</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* <span className="text-xs font-semibold text-slate-500 flex items-center gap-1"><Filter className="w-3.5 h-3.5" /> Filters:</span> */}
          <select
            value={filterCategory}
            onChange={e => setFilterCategory(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer focus:ring-2 focus:ring-sky-500/20"
          >
            <option value="">Select Category</option>
            <option value="All">All Categories</option>
            {Array.from(new Set((uniformCategories || [])
              .map(c => c.name || (c as any).categoryName)
              .filter(cat => {
                if (!cat) return false;
                const lower = cat.toLowerCase().trim();
                return !(lower.includes('package') || lower.includes('kit') || (lower.includes('base') && (lower.includes('boys') || lower.includes('girls'))));
              })
            )).map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="glass-card rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-center text-xs text-slate-700 dark:text-slate-300">
            <thead className="bg-slate-50/80 dark:bg-slate-800/80 uppercase font-extrabold text-[10px] tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3.5 px-4 text-center">Category Name</th>
                <th className="py-3.5 px-4 text-center">Description</th>
                <th className="py-3.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-slate-400">No uniform categories found matching the selected filter.</td>
                </tr>
              ) : (
                paginated.map(c => (
                  <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="py-3.5 px-4 text-center font-bold text-slate-900 dark:text-white">{c.name || (c as any).categoryName || 'Unnamed Category'}</td>
                    <td className="py-3.5 px-4 text-center text-slate-500">{c.description || 'N/A'}</td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button onClick={() => handleOpenEdit(c)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sky-600 transition-all cursor-pointer" title="Edit Category"><Edit className="w-3.5 h-3.5" /></button>
                        <button onClick={() => setDeletingCategory(c)} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 transition-all cursor-pointer" title="Delete Category"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Card Footer with Neat Integrated Pagination */}
        {filtered.length > 0 && (
          <div className="px-5 py-3.5 bg-slate-50/70 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800">
            <Pagination
              currentPage={currentPage}
              totalItems={filtered.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={(n) => { setItemsPerPage(n); setCurrentPage(1); }}
              itemsPerPageOptions={[10, 25, 50, 100]}
              label="categories"
              className="border-t-0 pt-0 pb-0"
            />
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="glass-card w-full max-w-md p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Add Uniform Category</h3>
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Category Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input
                  type="text"
                  required
                  value={form.name || ''}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Description</label>
                <textarea
                  value={form.description || ''}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border h-20 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button type="button" onClick={() => setIsModalOpen(false)} disabled={isSaving} className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={isSaving} className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all inline-flex items-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed">
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                    </>
                  ) : (
                    'Save'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!deletingCategory}
        title="Remove Category"
        message={`Are you sure you want to delete ${deletingCategory?.name || (deletingCategory as any)?.categoryName || 'this category'}? This will invalidate linked sizes.`}
        onConfirm={async () => {
          if (deletingCategory) {
            try {
              await deleteUniformCategory(deletingCategory.id);
              addToast('success', 'Category Removed', `Deleted category ${deletingCategory.name}`);
              setDeletingCategory(null);
            } catch (err: any) {
              addToast('error', 'Delete Failed', err?.message || 'Failed to remove uniform category');
            }
          }
        }}
        onCancel={() => setDeletingCategory(null)}
      />
    </div>
  );
};
export default UniformCategoryView;
