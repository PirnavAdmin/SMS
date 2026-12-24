import React, { useState, useEffect, useRef } from 'react';
import {
  FileSpreadsheet, ArrowUpRight, ArrowDownLeft, Plus, Search, Filter, Calendar,
  Building2, CreditCard, Eye, RotateCcw, AlertTriangle, ShieldCheck, CheckCircle2,
  Printer, Download, FileText, IndianRupee, Layers, SlidersHorizontal, BookOpen, Clock,
  ChevronRight, ExternalLink, X, Paperclip, Lock, RefreshCw, PieChart, Sparkles, TrendingUp, Edit, Trash2, Loader2
} from 'lucide-react';
import { formatCurrency } from '../../../utils/currency';
import { formatDateForDisplay } from '../../../utils/dateValidation';
import { FinanceTransaction, FinancialAccount, FinancialCategory, FinancialBudget, TransactionType } from '../../../types';
import { useData } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { exportToExcel } from '../../../utils/excelExport';
import { validateSearchQuery } from '../../../utils/validation';
import { ValidatedSearchInput } from '../../common/ValidatedSearchInput';
import { Pagination } from '../../common/Pagination';
import { fetchFinanceTransactionsSummaryApi } from '../../../api/finance';

interface TransactionsMasterLedgerViewProps {
  filterType?: string;
  initialSubTab?: 'ledger' | 'categories-accounts' | 'budget';
}

export const TransactionsMasterLedgerView: React.FC<TransactionsMasterLedgerViewProps> = ({ filterType, initialSubTab }) => {
  const {
    financeTransactions, addFinanceTransaction, reverseFinanceTransaction, cancelFinanceTransaction,
    financialAccounts, addFinancialAccount, updateFinancialAccount, deleteFinancialAccount,
    financialCategories, addFinancialCategory, updateFinancialCategory, deleteFinancialCategory,
    financialBudgets, addFinancialBudget, updateFinancialBudget, deleteFinancialBudget,
    students, staff, fetchFinanceData
  } = useData();

  const { selectedAcademicYear, selectedBranch } = useAuth();
  const { addToast } = useToast();

  // Active Sub-Tab: 'ledger' | 'manual' | 'categories-accounts' | 'budget' | 'audit'
  const [activeSubTab, setActiveSubTab] = useState<'ledger' | 'categories-accounts' | 'budget'>(
    initialSubTab || 'ledger'
  );

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const hasAttemptedFinanceFetchRef = useRef(false);
  const [summaryStats, setSummaryStats] = useState<{
    totalInflow?: number;
    totalOutflow?: number;
    netBalance?: number;
    todayInflow?: number;
  } | null>(null);

  useEffect(() => {
    if (hasAttemptedFinanceFetchRef.current) return;
    if ((!financialAccounts || financialAccounts.length === 0 || !financialCategories || financialCategories.length === 0) && fetchFinanceData) {
      hasAttemptedFinanceFetchRef.current = true;
      fetchFinanceData().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let active = true;
    fetchFinanceTransactionsSummaryApi()
      .then((res) => {
        if (active && res && typeof res === 'object') {
          setSummaryStats(res);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [selectedBranch, selectedAcademicYear, financeTransactions.length]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRangeFilter, setDateRangeFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Income' | 'Expense'>(
    filterType === 'Expense' ? 'Expense' : filterType === 'Income' ? 'Income' : 'All'
  );

  useEffect(() => {
    if (filterType) {
      const newType = filterType === 'Expense' ? 'Expense' : filterType === 'Income' ? 'Income' : 'All';
      setTypeFilter(newType);
      setAppliedFilters(prev => ({ ...prev, typeFilter: newType }));
    }
  }, [filterType]);
  const [sourceModuleFilter, setSourceModuleFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [paymentModeFilter, setPaymentModeFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'>('date-desc');

  // Applied Filters State (Updated when user clicks "Apply Filters")
  const [appliedFilters, setAppliedFilters] = useState({
    searchQuery: '',
    typeFilter: 'All' as 'All' | 'Income' | 'Expense',
    sourceModuleFilter: 'All',
    categoryFilter: 'All',
    paymentModeFilter: 'All',
    statusFilter: 'All',
    sortBy: 'date-desc' as 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc',
  });
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  useEffect(() => {
    setCurrentPage(1);
  }, [appliedFilters]);

  const handleApplyFilters = () => {
    const check = validateSearchQuery(searchQuery, 30);
    if (!check.isValid) {
      addToast('warning', 'Invalid Search Query', check.error || 'Enter a valid search term.');
      return;
    }
    setAppliedFilters({
      searchQuery,
      typeFilter,
      sourceModuleFilter,
      categoryFilter,
      paymentModeFilter,
      statusFilter,
      sortBy,
    });
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setTypeFilter('All');
    setSourceModuleFilter('All');
    setCategoryFilter('All');
    setPaymentModeFilter('All');
    setStatusFilter('All');
    setSortBy('date-desc');
    setAppliedFilters({
      searchQuery: '',
      typeFilter: 'All',
      sourceModuleFilter: 'All',
      categoryFilter: 'All',
      paymentModeFilter: 'All',
      statusFilter: 'All',
      sortBy: 'date-desc',
    });
  };

  // Modals
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [selectedTxnForDetail, setSelectedTxnForDetail] = useState<FinanceTransaction | null>(null);
  const [txnToReverse, setTxnToReverse] = useState<FinanceTransaction | null>(null);
  const [reversalReason, setReversalReason] = useState('');

  // Category / Account Modals
  const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false);
  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<FinancialCategory | null>(null);
  const [editingAcc, setEditingAcc] = useState<FinancialAccount | null>(null);

  // Budget Modal State & Handlers
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<FinancialBudget | null>(null);
  const [isSavingBudget, setIsSavingBudget] = useState(false);
  const [budgetForm, setBudgetForm] = useState({
    categoryName: '',
    allocatedAmount: '',
    branch: '',
    academicYear: '',
  });

  const handleOpenAddBudget = () => {
    setEditingBudget(null);
    setBudgetForm({
      categoryName: '',
      allocatedAmount: '',
      branch: selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '',
      academicYear: selectedAcademicYear || '',
    });
    setIsBudgetModalOpen(true);
  };

  const handleOpenEditBudget = (budget: FinancialBudget) => {
    setEditingBudget(budget);
    setBudgetForm({
      categoryName: budget.categoryName,
      allocatedAmount: budget.allocatedAmount.toString(),
      branch: budget.branch,
      academicYear: budget.academicYear,
    });
    setIsBudgetModalOpen(true);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingBudget) return;
    const amount = parseFloat(budgetForm.allocatedAmount);
    if (isNaN(amount) || amount <= 0) {
      addToast('warning', 'Invalid Amount', 'Allocated budget must be greater than 0');
      return;
    }
    if (!budgetForm.categoryName.trim()) {
      addToast('warning', 'Required Field', 'Budget category is required');
      return;
    }

    setIsSavingBudget(true);
    try {
      if (editingBudget) {
        await updateFinancialBudget(editingBudget.id, amount, {
          categoryName: budgetForm.categoryName.trim(),
          branch: budgetForm.branch || (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || '',
          academicYear: budgetForm.academicYear || selectedAcademicYear || '',
        });
        addToast('success', 'Budget Updated', 'Budget allocation updated successfully.');
      } else {
        await addFinancialBudget({
          categoryName: budgetForm.categoryName.trim(),
          allocatedAmount: amount,
          branch: budgetForm.branch || (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || '',
          academicYear: budgetForm.academicYear || selectedAcademicYear || '',
          status: 'Active',
        });
        addToast('success', 'Budget Allocated', `Budget allocated for ${budgetForm.categoryName.trim()}`);
      }
      setIsBudgetModalOpen(false);
      setEditingBudget(null);
    } finally {
      setIsSavingBudget(false);
    }
  };

  const handleDeleteBudget = async (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete the budget allocation for "${name}"?`)) {
      await deleteFinancialBudget(id);
    }
  };

  const handleOpenAddCategory = () => {
    setEditingCat(null);
    setNewCatForm({ name: '', type: 'Income', sourceModule: 'Manual' });
    setIsAddCategoryOpen(true);
  };

  const handleOpenEditCategory = (cat: FinancialCategory) => {
    setEditingCat(cat);
    setNewCatForm({
      name: cat.name,
      type: cat.type,
      sourceModule: cat.sourceModule || 'Manual',
    });
    setIsAddCategoryOpen(true);
  };

  const handleOpenAddAccount = () => {
    setEditingAcc(null);
    setNewAccForm({
      accountName: '',
      accountType: 'Main Bank Account',
      accountNumber: '',
      bankName: '',
      branchName: '',
      currentBalance: '',
    });
    setIsAddAccountOpen(true);
  };

  const handleOpenEditAccount = (acc: FinancialAccount) => {
    setEditingAcc(acc);
    setNewAccForm({
      accountName: acc.accountName,
      accountType: acc.accountType,
      accountNumber: acc.accountNumber || '',
      bankName: acc.bankName || '',
      branchName: acc.branchName || '',
      currentBalance: String(acc.currentBalance ?? ''),
    });
    setIsAddAccountOpen(true);
  };

  // Manual Entry Form State
  const [manualForm, setManualForm] = useState({
    type: 'Income' as TransactionType,
    category: 'Donations & Grants',
    description: '',
    amount: '',
    paymentMode: 'Bank Transfer' as any,
    account: 'Main Bank Account' as any,
    date: new Date().toISOString().split('T')[0],
    branch: selectedBranch || '',
    academicYear: selectedAcademicYear || '',
    notes: '',
    attachmentName: ''
  });

  // New Category Form State
  const [newCatForm, setNewCatForm] = useState({
    name: '',
    type: 'Income' as TransactionType,
    sourceModule: 'Manual'
  });

  // New Account Form State
  const [newAccForm, setNewAccForm] = useState({
    accountName: '',
    accountType: 'Main Bank Account' as any,
    accountNumber: '',
    bankName: '',
    branchName: '',
    currentBalance: ''
  });

  // Unique deduplicated transactions
  const uniqueFinanceTransactions = React.useMemo(() => {
    const seenRefs = new Set<string>();
    const seenIds = new Set<string>();
    return (financeTransactions || []).filter((t) => {
      const ref = (t.referenceNumber || '').trim();
      const tid = (t.transactionId || t.id || '').trim();
      if (ref && seenRefs.has(ref)) return false;
      if (tid && seenIds.has(tid)) return false;
      if (ref) seenRefs.add(ref);
      if (tid) seenIds.add(tid);
      return true;
    });
  }, [financeTransactions]);

  // Summary Metrics Computation
  const filteredTxns = uniqueFinanceTransactions.filter(t => {
    // Search
    const matchesSearch =
      !appliedFilters.searchQuery ||
      (t.transactionId || '').toLowerCase().includes(appliedFilters.searchQuery.toLowerCase()) ||
      (t.description || '').toLowerCase().includes(appliedFilters.searchQuery.toLowerCase()) ||
      (t.referenceNumber || '').toLowerCase().includes(appliedFilters.searchQuery.toLowerCase()) ||
      (t.category || '').toLowerCase().includes(appliedFilters.searchQuery.toLowerCase()) ||
      (t.createdBy || '').toLowerCase().includes(appliedFilters.searchQuery.toLowerCase());

    // Type
    const matchesType = appliedFilters.typeFilter === 'All' || t.type === appliedFilters.typeFilter;

    // Module
    const mod = String(t.sourceModule || '');
    const matchesModule =
      appliedFilters.sourceModuleFilter === 'All' ||
      t.sourceModule === appliedFilters.sourceModuleFilter ||
      (appliedFilters.sourceModuleFilter === 'Student Fee Collection' && (mod === 'Fees' || mod === 'Fee Collection' || mod === 'Student Fee Collection')) ||
      ((appliedFilters.sourceModuleFilter === 'Manual' || appliedFilters.sourceModuleFilter === 'Manual Entries') && (mod === 'Manual' || mod === 'Manual Entries'));

    // Category
    const catF = appliedFilters.categoryFilter;
    const matchesCategory =
      catF === 'All' ||
      !t.category ||
      t.category === catF ||
      t.category.toLowerCase().trim() === catF.toLowerCase().trim() ||
      t.category.toLowerCase().includes(catF.toLowerCase()) ||
      catF.toLowerCase().includes(t.category.toLowerCase());

    // Payment Mode
    const modeF = appliedFilters.paymentModeFilter;
    const matchesMode =
      modeF === 'All' ||
      !t.paymentMode ||
      t.paymentMode.toLowerCase().trim() === modeF.toLowerCase().trim() ||
      t.paymentMode.toLowerCase().replace(/\s+/g, '') === modeF.toLowerCase().replace(/\s+/g, '');

    // Status
    const matchesStatus = appliedFilters.statusFilter === 'All' || t.status === appliedFilters.statusFilter;

    // Academic Year (Global Header filter)
    const matchesAcademicYear =
      !selectedAcademicYear ||
      selectedAcademicYear === 'All' ||
      selectedAcademicYear === 'All Years' ||
      !t.academicYear ||
      t.academicYear === selectedAcademicYear ||
      (t.academicYear.replace(/[^0-9]/g, '').slice(0, 4) === selectedAcademicYear.replace(/[^0-9]/g, '').slice(0, 4) &&
        selectedAcademicYear.replace(/[^0-9]/g, '').slice(0, 4).length === 4);

    return matchesSearch && matchesType && matchesModule && matchesCategory && matchesMode && matchesStatus && matchesAcademicYear;
  }).sort((a, b) => {
    if (appliedFilters.sortBy === 'date-desc') return new Date(b.date).getTime() - new Date(a.date).getTime();
    if (appliedFilters.sortBy === 'date-asc') return new Date(a.date).getTime() - new Date(b.date).getTime();
    if (appliedFilters.sortBy === 'amount-desc') return b.amount - a.amount;
    if (appliedFilters.sortBy === 'amount-asc') return a.amount - b.amount;
    return 0;
  });

  const paginatedTxns = React.useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTxns.slice(start, start + pageSize);
  }, [filteredTxns, currentPage, pageSize]);

  const filteredBudgets = (financialBudgets || []).filter(b => {
    const bBranch = (b.branch || '').trim().toLowerCase();
    const sBranch = (selectedBranch || '').trim().toLowerCase();
    const matchBranch = !selectedBranch || sBranch === 'all' || sBranch === 'all branches' ||
      !b.branch || bBranch === 'all' || bBranch === 'all branches' || bBranch === sBranch;

    const bYearClean = (b.academicYear || '').replace(/[^0-9]/g, '').slice(0, 4);
    const sYearClean = (selectedAcademicYear || '').replace(/[^0-9]/g, '').slice(0, 4);
    const matchAy = !selectedAcademicYear ||
      selectedAcademicYear === 'All' ||
      selectedAcademicYear === 'All Years' ||
      !b.academicYear ||
      b.academicYear.trim().toLowerCase() === selectedAcademicYear.trim().toLowerCase() ||
      (bYearClean.length === 4 && sYearClean.length === 4 && bYearClean === sYearClean);

    return matchBranch && matchAy;
  });

  const computedTotalIncome = uniqueFinanceTransactions
    .filter(t => t.type === 'Income' && t.status === 'Completed')
    .reduce((sum, t) => sum + t.amount, 0);

  const computedTotalExpenses = uniqueFinanceTransactions
    .filter(t => t.type === 'Expense' && t.status === 'Completed')
    .reduce((sum, t) => sum + t.amount, 0);

  const useServerSummary = Boolean(summaryStats && (uniqueFinanceTransactions.length === 0 || uniqueFinanceTransactions.length >= 100));
  const totalIncome = useServerSummary ? Number(summaryStats?.totalInflow ?? computedTotalIncome) : computedTotalIncome;
  const totalExpenses = useServerSummary ? Number(summaryStats?.totalOutflow ?? computedTotalExpenses) : computedTotalExpenses;

  const netBalance = useServerSummary && summaryStats?.netBalance !== undefined
    ? Number(summaryStats.netBalance)
    : totalIncome - totalExpenses;

  const todayStr = new Date().toISOString().split('T')[0];
  const computedTodayIncome = uniqueFinanceTransactions
    .filter(t => t.type === 'Income' && t.status === 'Completed' && t.date === todayStr)
    .reduce((sum, t) => sum + t.amount, 0);
  const todayIncome = useServerSummary && summaryStats?.todayInflow !== undefined
    ? Number(summaryStats.todayInflow)
    : computedTodayIncome;

  const todayExpenses = uniqueFinanceTransactions
    .filter(t => t.type === 'Expense' && t.status === 'Completed' && t.date === todayStr)
    .reduce((sum, t) => sum + t.amount, 0);

  const cashBalance = financialAccounts
    .filter(a => a.accountType === 'Cash' || a.accountType === 'Petty Cash Account')
    .reduce((sum, a) => sum + a.currentBalance, 0);

  const bankBalance = financialAccounts
    .filter(a => a.accountType !== 'Cash' && a.accountType !== 'Petty Cash Account')
    .reduce((sum, a) => sum + a.currentBalance, 0);

  // Handle Manual Entry Submit
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualForm.description || !manualForm.amount || isNaN(Number(manualForm.amount))) {
      addToast('warning', 'Validation Error', 'Please enter a valid description and amount.');
      return;
    }

    const amt = parseFloat(manualForm.amount);
    const newTxn = addFinanceTransaction({
      date: manualForm.date,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      type: manualForm.type,
      category: manualForm.category,
      sourceModule: 'Manual',
      referenceNumber: `MNL-${Date.now().toString().slice(-6)}`,
      description: manualForm.description,
      amount: amt,
      paymentMode: manualForm.paymentMode,
      account: manualForm.account,
      branch: manualForm.branch || selectedBranch || '',
      academicYear: selectedAcademicYear || manualForm.academicYear || '',
      status: 'Completed',
      createdBy: 'Finance Admin',
      approvedBy: 'Chief Accountant',
      notes: manualForm.notes,
      attachments: manualForm.attachmentName ? [manualForm.attachmentName] : []
    });

    addToast('success', 'Transaction Recorded', `Master Ledger entry ${newTxn.transactionId} created.`);
    setIsManualModalOpen(false);
    setManualForm({
      type: 'Income',
      category: 'Donations & Grants',
      description: '',
      amount: '',
      paymentMode: 'Bank Transfer',
      account: 'Main Bank Account',
      date: new Date().toISOString().split('T')[0],
      branch: selectedBranch || '',
      academicYear: selectedAcademicYear || '',
      notes: '',
      attachmentName: ''
    });
  };

  // Handle Reversal Submit
  const handleReversalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txnToReverse || !reversalReason.trim()) return;

    reverseFinanceTransaction(txnToReverse.transactionId, reversalReason, 'Finance Administrator');
    addToast('info', 'Transaction Reversed', `Transaction ${txnToReverse.transactionId} has been reversed.`);
    setTxnToReverse(null);
    setReversalReason('');
  };

  // Handle Add/Edit Category Submit
  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatForm.name.trim()) return;

    if (editingCat) {
      updateFinancialCategory(editingCat.id, {
        name: newCatForm.name.trim(),
        type: newCatForm.type,
        sourceModule: newCatForm.sourceModule,
      });
      addToast('success', 'Category Updated', `Category '${newCatForm.name}' updated.`);
    } else {
      addFinancialCategory({
        name: newCatForm.name.trim(),
        type: newCatForm.type,
        sourceModule: newCatForm.sourceModule,
        status: 'Active',
        isSystem: false
      });
      addToast('success', 'Category Created', `Category '${newCatForm.name}' added.`);
    }

    setIsAddCategoryOpen(false);
    setEditingCat(null);
    setNewCatForm({ name: '', type: 'Income', sourceModule: 'Manual' });
  };

  // Handle Add/Edit Account Submit
  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccForm.accountName.trim()) return;

    if (editingAcc) {
      updateFinancialAccount(editingAcc.id, {
        accountName: newAccForm.accountName.trim(),
        accountType: newAccForm.accountType,
        accountNumber: newAccForm.accountNumber,
        bankName: newAccForm.bankName,
        branchName: newAccForm.branchName,
        currentBalance: parseFloat(newAccForm.currentBalance) || 0,
      });
      addToast('success', 'Account Updated', `Financial Account '${newAccForm.accountName}' updated.`);
    } else {
      addFinancialAccount({
        accountName: newAccForm.accountName.trim(),
        accountType: newAccForm.accountType,
        accountNumber: newAccForm.accountNumber,
        bankName: newAccForm.bankName,
        branchName: newAccForm.branchName,
        currentBalance: parseFloat(newAccForm.currentBalance) || 0,
        currency: 'INR',
        status: 'Active'
      });
      addToast('success', 'Account Created', `Financial Account '${newAccForm.accountName}' created.`);
    }

    setIsAddAccountOpen(false);
    setEditingAcc(null);
    setNewAccForm({
      accountName: '',
      accountType: 'Main Bank Account',
      accountNumber: '',
      bankName: '',
      branchName: '',
      currentBalance: ''
    });
  };

  // Export functions
  const handleExportCSV = () => {
    if (!filteredTxns || filteredTxns.length === 0) {
      addToast('warning', 'No Records', 'No transactions match the current filters to export.');
      return;
    }
    const headers = ['Transaction ID', 'Date', 'Type', 'Category', 'Source Module', 'Ref No', 'Description', 'Amount', 'Payment Mode', 'Account', 'Branch', 'Status', 'Created By'];
    const rows = filteredTxns.map(t => [
      t.transactionId,
      t.date,
      t.type,
      t.category,
      t.sourceModule,
      t.referenceNumber,
      t.description,
      t.amount,
      t.paymentMode,
      t.account,
      t.branch,
      t.status,
      t.createdBy
    ]);
    try {
      exportToExcel([headers, ...rows], `Master_Finance_Ledger_${new Date().toISOString().split('T')[0]}`, 'Transactions');
      addToast('success', 'Export Complete', 'Exported Master Ledger to Excel (.xlsx) file with auto-fitted columns.');
    } catch (err: any) {
      console.error("Ledger export error:", err);
      addToast('error', 'Export Failed', err.message || 'Failed to export master ledger.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in pb-28">
      
      {/* Top Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-[var(--primary-color)]" />
            Transactions
          </h2>
          </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleExportCSV}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-2 transition-all border border-slate-200 dark:border-slate-700"
          >
            <Download className="w-4 h-4 text-emerald-600" /> Export Excel / CSV
          </button>

          <button
            onClick={() => setIsManualModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[var(--primary-color)] hover:opacity-90 text-white text-xs font-bold shadow-lg shadow-[var(--primary-color)]/20 flex items-center gap-2 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Manual Transaction
          </button>
        </div>
      </div>

      {/* SUMMARY KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Total Income */}
        <div className="glass-card p-3.5 sm:p-4 rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] shadow-sm hover:shadow-md space-y-2 min-w-0 overflow-hidden transition-all">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase text-[var(--primary-color)] tracking-wider">Total Income</span>
            <div className="p-2 rounded-xl text-[var(--primary-color)] bg-[var(--primary-color)]/10 dark:bg-[var(--primary-color)]/20 shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <p title={formatCurrency(totalIncome)} className="text-xl font-black text-slate-900 dark:text-white tabular-nums truncate">{formatCurrency(totalIncome)}</p>
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 min-w-0">
            <span className="truncate">Today: <strong className="text-emerald-600 tabular-nums">+{formatCurrency(todayIncome)}</strong></span>
            <span className="text-emerald-600 font-bold shrink-0">● Active Ledger</span>
          </div>
        </div>

        {/* Total Expenses */}
        <div className="glass-card p-3.5 sm:p-4 rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] shadow-sm hover:shadow-md space-y-2 min-w-0 overflow-hidden transition-all">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase text-[var(--primary-color)] tracking-wider">Total Expenses</span>
            <div className="p-2 rounded-xl text-[var(--primary-color)] bg-[var(--primary-color)]/10 dark:bg-[var(--primary-color)]/20 shrink-0">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>
          <p title={formatCurrency(totalExpenses)} className="text-xl font-black text-slate-900 dark:text-white tabular-nums truncate">{formatCurrency(totalExpenses)}</p>
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 min-w-0">
            <span className="truncate">Today: <strong className="text-rose-600 tabular-nums">-{formatCurrency(todayExpenses)}</strong></span>
            <span className="text-rose-600 font-bold shrink-0">● Verified Payroll/Bills</span>
          </div>
        </div>

        {/* Net Surplus / Balance */}
        <div className="glass-card p-3.5 sm:p-4 rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] shadow-sm hover:shadow-md space-y-2 min-w-0 overflow-hidden transition-all">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase text-[var(--primary-color)] tracking-wider">Net Financial Balance</span>
            <div className="p-2 rounded-xl text-[var(--primary-color)] bg-[var(--primary-color)]/10 dark:bg-[var(--primary-color)]/20 shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p title={formatCurrency(netBalance)} className={`text-xl font-black tabular-nums truncate ${netBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
            {formatCurrency(netBalance)}
          </p>
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>Overall Cash Flow</span>
            <span className="font-bold text-slate-700 dark:text-slate-300">{netBalance >= 0 ? 'Surplus' : 'Deficit'}</span>
          </div>
        </div>

        {/* Liquidity Accounts */}
        <div className="glass-card p-3.5 sm:p-4 rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/45 hover:border-[var(--primary-color)] shadow-sm hover:shadow-md space-y-2 min-w-0 overflow-hidden transition-all">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase text-[var(--primary-color)] tracking-wider">Liquidity Accounts</span>
            <div className="p-2 rounded-xl text-[var(--primary-color)] bg-[var(--primary-color)]/10 dark:bg-[var(--primary-color)]/20 shrink-0">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between gap-2 text-xs font-bold text-slate-900 dark:text-white min-w-0">
              <span className="text-slate-500 font-medium shrink-0">Bank Balance:</span>
              <span title={formatCurrency(bankBalance)} className="text-slate-700 dark:text-slate-300 tabular-nums truncate">{formatCurrency(bankBalance)}</span>
            </div>
            <div className="flex justify-between gap-2 text-xs font-bold text-slate-900 dark:text-white min-w-0">
              <span className="text-slate-500 font-medium shrink-0">Cash Vault:</span>
              <span title={formatCurrency(cashBalance)} className="text-slate-700 dark:text-slate-300 tabular-nums truncate">{formatCurrency(cashBalance)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* SUB-MODULE TABS */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/60 w-full max-w-xl border border-slate-200/40 dark:border-slate-800">
        <button
          onClick={() => setActiveSubTab('ledger')}
          className={`flex-1 min-w-fit py-2 px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === 'ledger'
              ? 'bg-white dark:bg-slate-950 text-[var(--primary-color)] shadow-sm'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" /> Master Ledger ({uniqueFinanceTransactions.length})
        </button>

        <button
          onClick={() => setActiveSubTab('categories-accounts')}
          className={`flex-1 min-w-fit py-2 px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === 'categories-accounts'
              ? 'bg-white dark:bg-slate-950 text-[var(--primary-color)] shadow-sm'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" /> Categories & Accounts
        </button>

        <button
          onClick={() => setActiveSubTab('budget')}
          className={`flex-1 min-w-fit py-2 px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === 'budget'
              ? 'bg-white dark:bg-slate-950 text-[var(--primary-color)] shadow-sm'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <PieChart className="w-3.5 h-3.5 shrink-0" /> Budget Integration
        </button>
      </div>

      {/* SUB-TAB 1: MASTER LEDGER TABLE & ADVANCED FILTERS */}
      {activeSubTab === 'ledger' && (
        <div className="space-y-4">
          
          {/* Filter Bar */}
          <div className="relative z-20 p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs items-start">
              
              {/* Search (Spans 2 columns for wide input view) */}
              <ValidatedSearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                maxLength={30}
                placeholder="Search Txn ID, Description, Ref No..."
                className="sm:col-span-2 lg:col-span-2"
                inputClassName="h-[38px] font-medium"
                ariaLabel="Search transactions by ID, description, or reference number"
              />

              {/* Type Filter */}
              <div>
                <select
                  value={typeFilter}
                  onChange={e => setTypeFilter(e.target.value as any)}
                  className="w-full h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none cursor-pointer"
                >
                  <option value="All">All Transaction Types</option>
                  <option value="Income">Income (+)</option>
                  <option value="Expense">Expense (-)</option>
                </select>
              </div>

              {/* Source Module Filter */}
              <div>
                <select
                  value={sourceModuleFilter}
                  onChange={e => setSourceModuleFilter(e.target.value)}
                  className="w-full h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none cursor-pointer"
                >
                  <option value="All">All School Sections</option>
                  <option value="Student Fee Collection">Student Fee Collection</option>
                  <option value="Admissions">Admissions</option>
                  <option value="Payroll">Payroll</option>
                  <option value="Hostel">Hostel</option>
                  <option value="Transport">Transport</option>
                  <option value="Library">Library</option>
                  <option value="Inventory">Inventory</option>
                  <option value="Manual">Manual Entries</option>
                </select>
              </div>

              {/* Row 1 Action: Apply Filters Button */}
              <div>
                <button
                  type="button"
                  onClick={handleApplyFilters}
                  className="w-full h-[38px] py-2 px-3 rounded-xl bg-[var(--primary-color)] hover:opacity-90 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-[var(--primary-color)]/20 transition-all cursor-pointer"
                >
                  <Filter className="w-3.5 h-3.5" /> Apply Filters
                </button>
              </div>

              {/* Category Filter */}
              <div>
                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  className="w-full h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none cursor-pointer"
                >
                  <option value="All">All Categories</option>
                  {financialCategories.map(c => (
                    <option key={c.id} value={c.name}>{c.name} ({c.type})</option>
                  ))}
                </select>
              </div>

              {/* Payment Mode */}
              <div>
                <select
                  value={paymentModeFilter}
                  onChange={e => setPaymentModeFilter(e.target.value)}
                  className="w-full h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none cursor-pointer"
                >
                  <option value="All">All Payment Modes</option>
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cheque">Cheque</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                  <option value="Online">Online</option>
                </select>
              </div>

              {/* Status Filter */}
              <div>
                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  className="w-full h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none cursor-pointer"
                >
                  <option value="All">All Statuses</option>
                  <option value="Completed">Completed</option>
                  <option value="Pending">Pending</option>
                  <option value="Approved">Approved</option>
                  <option value="Reversed">Reversed</option>
                </select>
              </div>

              {/* Sort By */}
              <div>
                <select
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as any)}
                  className="w-full h-[38px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none cursor-pointer"
                >
                  <option value="date-desc">Sort: Date (Newest First)</option>
                  <option value="date-asc">Sort: Date (Oldest First)</option>
                  <option value="amount-desc">Sort: Amount (High to Low)</option>
                  <option value="amount-asc">Sort: Amount (Low to High)</option>
                </select>
              </div>

              {/* Row 2 Action: Reset Filters Button */}
              <div>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="w-full h-[38px] py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Filters
                </button>
              </div>

            </div>
          </div>

          {/* Master Ledger Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 text-slate-500 font-bold uppercase text-[11px] tracking-wider">
                    <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Txn ID & Date</th>
                    <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Type & Category</th>
                    <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Source Module</th>
                    <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Reference No.</th>
                    <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Description</th>
                    <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Amount</th>
                    <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Mode & Account</th>
                    <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Status</th>
                    <th className="py-3 px-3 text-center align-middle whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTxns.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400 italic">
                        No financial transactions found matching the selected filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedTxns.map(txn => (
                      <tr key={txn.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors align-middle">
                        
                        {/* Txn ID & Date */}
                        <td className="py-3 px-3 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap text-center align-middle">
                          <span className="block text-[var(--primary-color)]">{txn.transactionId}</span>
                          <span className="text-[11px] text-slate-400 font-normal">{formatDateForDisplay(txn.date)} {txn.time || ''}</span>
                        </td>

                        {/* Type & Category */}
                        <td className="py-3 px-3 whitespace-nowrap text-center align-middle">
                          <div className="space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              txn.type === 'Income'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                            }`}>
                              {txn.type}
                            </span>
                            <p className="font-semibold text-slate-900 dark:text-white text-xs">{txn.category}</p>
                          </div>
                        </td>

                        {/* Source Module */}
                        <td className="py-3 px-3 whitespace-nowrap text-center align-middle">
                          <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px] inline-flex items-center gap-1 border">
                            {txn.sourceModule}
                          </span>
                        </td>

                        {/* Reference No */}
                        <td className="py-3 px-3 font-mono font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap text-center align-middle">
                          {txn.referenceNumber && String(txn.referenceNumber).trim() !== '' ? txn.referenceNumber : 'N/A'}
                        </td>

                        {/* Description */}
                        <td className="py-3 px-3 max-w-[220px] text-slate-700 dark:text-slate-300 font-medium text-center align-middle">
                          <p className="truncate mx-auto" title={txn.description}>{txn.description}</p>
                        </td>

                        {/* Amount */}
                        <td className="py-3 px-3 text-center align-middle font-mono font-bold text-xs tabular-nums whitespace-nowrap">
                          <span className={txn.type === 'Income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                            {txn.type === 'Income' ? '+' : '-'}{formatCurrency(txn.amount)}
                          </span>
                        </td>

                        {/* Mode & Account */}
                        <td className="py-3 px-3 whitespace-nowrap text-center align-middle">
                          <p className="font-semibold text-slate-900 dark:text-white text-xs">{txn.paymentMode}</p>
                          <p className="text-[11px] text-slate-400">{txn.account}</p>
                        </td>

                        {/* Status */}
                        <td className="py-3 px-3 text-center align-middle whitespace-nowrap">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-block ${
                            txn.status === 'Completed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                            txn.status === 'Reversed' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300' :
                            'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}>
                            {txn.status}
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-3 text-center align-middle whitespace-nowrap">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => setSelectedTxnForDetail(txn)}
                              className="p-1.5 rounded-lg text-[var(--primary-color)] hover:bg-[var(--primary-color)]/10 border border-[var(--primary-color)]/30 transition-colors"
                              title="View Transaction Details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>

                            {txn.status !== 'Reversed' && (
                              <button
                                onClick={() => setTxnToReverse(txn)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950 border border-rose-200 dark:border-rose-800 transition-colors"
                                title="Reverse Transaction"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredTxns.length > 0 && (
              <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-3">
                <Pagination
                  currentPage={currentPage}
                  totalItems={filteredTxns.length}
                  itemsPerPage={pageSize}
                  onPageChange={setCurrentPage}
                  onItemsPerPageChange={(newSize) => {
                    setPageSize(newSize);
                    setCurrentPage(1);
                  }}
                  label="transactions"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: CATEGORIES & ACCOUNTS MANAGEMENT */}
      {activeSubTab === 'categories-accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          
          {/* Categories Box */}
          <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-1">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[var(--primary-color)]" />
                  Financial Transaction Categories
                </h3>
                <p className="text-[11px] text-slate-400">Income & Expense classification master</p>
              </div>
              <button
                onClick={handleOpenAddCategory}
                className="px-3 py-1.5 rounded-xl bg-[var(--primary-color)] hover:opacity-90 text-white font-bold text-xs flex items-center gap-1 shadow-xs cursor-pointer transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" /> Add Category
              </button>
            </div>

            <div className="space-y-2 max-h-[450px] overflow-y-auto pr-1">
              {financialCategories.map(cat => (
                <div key={cat.id} className="p-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)]/40 flex items-center justify-between text-xs transition-colors">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-slate-900 dark:text-white">{cat.name}</p>
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                        cat.type === 'Income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {cat.type}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400">Source: {cat.sourceModule || 'Manual'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      cat.status === 'Active'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-700/50'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}>
                      {cat.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenEditCategory(cat)}
                      title="Edit Category"
                      className="p-1.5 rounded-lg bg-[var(--primary-color)]/10 text-[var(--primary-color)] hover:bg-[var(--primary-color)]/20 transition-all cursor-pointer"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    {!cat.isSystem && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (window.confirm(`Are you sure you want to delete category "${cat.name}"?`)) {
                            try {
                              await deleteFinancialCategory(cat.id);
                              addToast('info', 'Category Removed', `Category '${cat.name}' was deleted.`);
                            } catch (err: any) {
                              addToast('error', 'Delete Failed', err?.message || 'Could not delete category.');
                            }
                          }
                        }}
                        title="Delete Category"
                        className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-300 hover:bg-rose-200 dark:hover:bg-rose-900 transition-all cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Accounts Box */}
          <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-1">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[var(--primary-color)]" />
                  Financial Accounts & Liquidity Vaults
                </h3>
                <p className="text-[11px] text-slate-400">Cash vaults, bank accounts & department accounts</p>
              </div>
              <button
                onClick={handleOpenAddAccount}
                className="px-3 py-1.5 rounded-xl bg-[var(--primary-color)] hover:opacity-90 text-white font-bold text-xs flex items-center gap-1 shadow-xs cursor-pointer transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" /> Add Account
              </button>
            </div>

            <div className="space-y-3 max-h-[450px] overflow-y-auto pr-1">
              {financialAccounts.map(acc => (
                <div key={acc.id} className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)]/40 flex items-center justify-between text-xs space-y-1 transition-colors">
                  <div>
                    <h4 className="font-extrabold text-slate-900 dark:text-white text-xs">{acc.accountName}</h4>
                    <p className="text-[10px] text-slate-400">{acc.accountType} {acc.accountNumber ? `• ${acc.accountNumber}` : ''}</p>
                    {acc.bankName && <p className="text-[10px] text-slate-500">{acc.bankName} ({acc.branchName})</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-[10px] font-bold uppercase text-slate-400">Current Balance</span>
                      <p className="font-black text-sm text-emerald-600">{formatCurrency(acc.currentBalance)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenEditAccount(acc)}
                      title="Edit Account"
                      className="p-1.5 rounded-lg bg-[var(--primary-color)]/10 text-[var(--primary-color)] hover:bg-[var(--primary-color)]/20 transition-all cursor-pointer"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (window.confirm(`Are you sure you want to delete account "${acc.accountName}"?`)) {
                          try {
                            await deleteFinancialAccount(acc.id);
                            addToast('info', 'Account Removed', `Account '${acc.accountName}' was deleted.`);
                          } catch (err: any) {
                            addToast('error', 'Delete Failed', err?.message || 'Could not delete account.');
                          }
                        }
                      }}
                      title="Delete Account"
                      className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-300 hover:bg-rose-200 dark:hover:bg-rose-900 transition-all cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      )}

      {/* SUB-TAB 3: BUDGET INTEGRATION */}
      {activeSubTab === 'budget' && (
        <div className="space-y-4">
          <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-[var(--primary-color)]/30 dark:border-[var(--primary-color)]/40 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-1">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <PieChart className="w-4 h-4 text-[var(--primary-color)]" />
                  Budget Allocation & Consumption Tracking
                </h3>
                <p className="text-[11px] text-slate-400">
                  Automated real-time budget deduction based on Master Ledger expenses & payslips for {selectedBranch || 'All Branches'} • AY {selectedAcademicYear || 'All'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenAddBudget}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--primary-color)] hover:opacity-90 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Allocate Budget
              </button>
            </div>

            {filteredBudgets.length === 0 ? (
              <div className="py-12 px-6 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col items-center justify-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                  <PieChart className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-bold text-sm text-slate-800 dark:text-slate-200">
                    No budgets configured for this branch and period
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md">
                    There are no budget allocation records configured in the database for {selectedBranch || 'the active branch'} ({selectedAcademicYear || 'selected academic year'}). Click below to allocate a real budget.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenAddBudget}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[var(--primary-color)] hover:opacity-90 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Allocate Budget
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredBudgets.map(b => {
                  const isOverBudget = b.consumedAmount > b.allocatedAmount;
                  const percent = b.allocatedAmount > 0
                    ? Math.round((b.consumedAmount / b.allocatedAmount) * 100)
                    : (b.consumedAmount > 0 ? 100 : 0);
                  const progressPercent = Math.min(100, percent);
                  const remaining = Math.max(0, b.allocatedAmount - b.consumedAmount);

                  return (
                    <div key={b.id} className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-[var(--primary-color)]/40 space-y-3 transition-colors">
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            {b.categoryName}
                          </h4>
                          <p className="text-[10px] text-slate-400">{b.branch} • AY {b.academicYear}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {isOverBudget ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs">
                              OVER BUDGET ({percent}%)
                            </span>
                          ) : (
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              percent >= 90 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                            }`}>
                              {percent}% Consumed
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenEditBudget(b)}
                            title="Edit Budget"
                            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBudget(b.id, b.categoryName)}
                            title="Delete Budget"
                            className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="w-full bg-slate-200 dark:bg-slate-700 h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${isOverBudget ? 'bg-rose-600' : percent >= 90 ? 'bg-amber-500' : 'bg-[var(--primary-color)]'}`}
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-3 text-center text-xs pt-1 border-t border-slate-200/80 dark:border-slate-700/60">
                        <div>
                          <span className="block text-[9px] font-bold text-slate-400 uppercase">Allocated</span>
                          <span className="font-extrabold text-slate-800 dark:text-slate-200">{formatCurrency(b.allocatedAmount)}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-bold text-slate-400 uppercase">Consumed</span>
                          <span className={`font-extrabold ${isOverBudget ? 'text-rose-600 font-black' : 'text-slate-700 dark:text-slate-300'}`}>{formatCurrency(b.consumedAmount)}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-bold text-slate-400 uppercase">Remaining</span>
                          <span className={`font-extrabold ${isOverBudget ? 'text-slate-400' : 'text-emerald-600'}`}>{formatCurrency(remaining)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TRANSACTION DETAIL VIEW MODAL */}
      {selectedTxnForDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col text-xs">
            
            {/* Header */}
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[var(--primary-color)]" />
                  Transaction Details: {selectedTxnForDetail.transactionId}
                </h3>
                <p className="text-[10px] text-slate-400">Master Ledger Central Audit Entry</p>
              </div>
              <button onClick={() => setSelectedTxnForDetail(null)} className="p-1 text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>

            {/* Content Body */}
            <div className="flex-1 overflow-y-auto space-y-4 pr-1">
              
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400">Transaction Type & Amount</span>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      selectedTxnForDetail.type === 'Income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                    }`}>
                      {selectedTxnForDetail.type}
                    </span>
                    <span className="font-black text-lg text-slate-900 dark:text-white">
                      {formatCurrency(selectedTxnForDetail.amount)}
                    </span>
                  </div>
                </div>

                <span className="px-3 py-1 rounded-full font-bold text-xs bg-emerald-100 text-emerald-800">
                  {selectedTxnForDetail.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Category</span>
                  <p className="font-bold text-slate-900 dark:text-white">{selectedTxnForDetail.category}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Source Module</span>
                  <p className="font-bold text-[var(--primary-color)]">{selectedTxnForDetail.sourceModule}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Reference Number</span>
                  <p className="font-mono font-bold text-slate-900 dark:text-white">{selectedTxnForDetail.referenceNumber}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Payment Mode & Account</span>
                  <p className="font-bold text-slate-900 dark:text-white">{selectedTxnForDetail.paymentMode} ({selectedTxnForDetail.account})</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Date & Time</span>
                  <p className="font-bold text-slate-900 dark:text-white">{formatDateForDisplay(selectedTxnForDetail.date)} {selectedTxnForDetail.time || ''}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Branch & Academic Year</span>
                  <p className="font-bold text-slate-900 dark:text-white">{selectedTxnForDetail.branch} ({selectedTxnForDetail.academicYear})</p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Description</span>
                <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">{selectedTxnForDetail.description}</p>
              </div>

              {/* Audit Log Timeline */}
              {selectedTxnForDetail.auditTrail && selectedTxnForDetail.auditTrail.length > 0 && (
                <div className="space-y-2 pt-2 border-t">
                  <h4 className="font-bold uppercase text-slate-400 text-[10px]">Audit Trail Timeline</h4>
                  <div className="space-y-2">
                    {selectedTxnForDetail.auditTrail.map(log => (
                      <div key={log.id} className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border text-[11px] space-y-0.5">
                        <div className="flex justify-between font-bold">
                          <span className="text-[var(--primary-color)]">{log.action} by {log.user}</span>
                          <span className="text-slate-400 font-normal">{log.timestamp}</span>
                        </div>
                        {log.notes && <p className="text-slate-500 italic">{log.notes}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>

            <div className="flex justify-end pt-2 border-t">
              <button onClick={() => setSelectedTxnForDetail(null)} className="px-4 py-2 font-bold bg-slate-800 text-white rounded-xl">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* REVERSAL CONFIRMATION MODAL */}
      {txnToReverse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-bold text-rose-600 flex items-center gap-2">
                <RotateCcw className="w-4 h-4" />
                Reverse Transaction {txnToReverse.transactionId}
              </h3>
              <button onClick={() => setTxnToReverse(null)} className="p-1 text-slate-400"><X className="w-5 h-5" /></button>
            </div>

            <p className="text-slate-600 dark:text-slate-300">
              Reversing this transaction will post an offsetting reversal entry in the Master Ledger to preserve financial integrity and audit history.
            </p>

            <form onSubmit={handleReversalSubmit} className="space-y-3">
              <div>
                <label className="block font-bold mb-1">Reason for Reversal <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <textarea
                  required
                  rows={3}
                  placeholder="e.g. Duplicate entry, Incorrect account, Returned payment..."
                  value={reversalReason}
                  onChange={e => setReversalReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setTxnToReverse(null)} className="px-4 py-2 font-semibold bg-slate-200 dark:bg-slate-800 rounded-xl">Cancel</button>
                <button type="submit" className="px-4 py-2 font-bold bg-rose-600 text-white rounded-xl shadow-md">Confirm Reversal</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANUAL TRANSACTION CREATION MODAL */}
      {isManualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-[var(--primary-color)]" />
                Add Manual Financial Transaction
              </h3>
              <button onClick={() => setIsManualModalOpen(false)} className="p-1 text-slate-400"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleManualSubmit} className="flex-1 overflow-y-auto space-y-3 pr-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Transaction Type <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    value={manualForm.type}
                    onChange={e => setManualForm({ ...manualForm, type: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-bold text-[var(--primary-color)]"
                  >
                    <option value="Income">Income (+)</option>
                    <option value="Expense">Expense (-)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Category <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    value={manualForm.category}
                    onChange={e => setManualForm({ ...manualForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-semibold"
                  >
                    {financialCategories
                      .filter(c => c.type === manualForm.type)
                      .map(c => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Description <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Alumni Endowment Fund Donation, Emergency Plumbing Repair"
                  value={manualForm.description}
                  onChange={e => setManualForm({ ...manualForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Amount (INR) <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    type="number"
                    required
                    min="1"
                    placeholder="e.g. 5000"
                    value={manualForm.amount}
                    onChange={e => setManualForm({ ...manualForm, amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Payment Mode <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    value={manualForm.paymentMode}
                    onChange={e => setManualForm({ ...manualForm, paymentMode: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-semibold"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                    <option value="Online">Online</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Linked Financial Account <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    value={manualForm.account}
                    onChange={e => setManualForm({ ...manualForm, account: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-semibold"
                  >
                    {financialAccounts.map(a => (
                      <option key={a.id} value={a.accountType}>{a.accountName} ({formatCurrency(a.currentBalance)})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Transaction Date <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    type="date"
                    required
                    value={manualForm.date}
                    onChange={e => setManualForm({ ...manualForm, date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Notes / Remarks (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Enter audit notes or approval details..."
                  value={manualForm.notes}
                  onChange={e => setManualForm({ ...manualForm, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setIsManualModalOpen(false)} className="px-4 py-2 font-semibold bg-slate-200 dark:bg-slate-800 rounded-xl cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-bold bg-[var(--primary-color)] hover:opacity-90 text-white rounded-xl shadow-md cursor-pointer">Post to Master Ledger</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT CATEGORY SUB-MODAL */}
      {isAddCategoryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-3 text-xs">
            <div className="flex justify-between border-b pb-2">
              <h3 className="font-bold text-slate-900 dark:text-white">
                {editingCat ? 'Edit Financial Category' : 'Add Financial Category'}
              </h3>
              <button onClick={() => { setIsAddCategoryOpen(false); setEditingCat(null); }}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCategory} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Category Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input type="text" required value={newCatForm.name} onChange={e => setNewCatForm({ ...newCatForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Type <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <select value={newCatForm.type} onChange={e => setNewCatForm({ ...newCatForm, type: e.target.value as any })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border">
                  <option value="Income">Income</option>
                  <option value="Expense">Expense</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => { setIsAddCategoryOpen(false); setEditingCat(null); }} className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-xl bg-[var(--primary-color)] hover:opacity-90 text-white font-bold cursor-pointer">{editingCat ? 'Update Category' : 'Save Category'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT ACCOUNT SUB-MODAL */}
      {isAddAccountOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-3 text-xs">
            <div className="flex justify-between border-b pb-2">
              <h3 className="font-bold text-slate-900 dark:text-white">
                {editingAcc ? 'Edit Financial Account' : 'Add Financial Account'}
              </h3>
              <button onClick={() => { setIsAddAccountOpen(false); setEditingAcc(null); }}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAccount} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Account Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input type="text" required placeholder="e.g. HDFC Hostel Operations" value={newAccForm.accountName} onChange={e => setNewAccForm({ ...newAccForm, accountName: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Type <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <select value={newAccForm.accountType} onChange={e => setNewAccForm({ ...newAccForm, accountType: e.target.value as any })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border">
                  <option value="Cash">Cash</option>
                  <option value="Main Bank Account">Main Bank Account</option>
                  <option value="Salary Account">Salary Account</option>
                  <option value="Hostel Account">Hostel Account</option>
                  <option value="Transport Account">Transport Account</option>
                  <option value="Petty Cash Account">Petty Cash Account</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">{editingAcc ? 'Current Balance (INR)' : 'Opening Balance (INR)'} <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input type="number" required value={newAccForm.currentBalance} onChange={e => setNewAccForm({ ...newAccForm, currentBalance: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-mono" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => { setIsAddAccountOpen(false); setEditingAcc(null); }} className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-xl bg-[var(--primary-color)] hover:opacity-90 text-white font-bold cursor-pointer">{editingAcc ? 'Update Account' : 'Save Account'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT BUDGET MODAL */}
      {isBudgetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <PieChart className="w-4 h-4 text-[var(--primary-color)]" />
                {editingBudget ? 'Edit Budget Allocation' : 'Allocate Departmental Budget'}
              </h3>
              <button
                type="button"
                onClick={() => { setIsBudgetModalOpen(false); setEditingBudget(null); }}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBudget} className="space-y-3.5">
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Category / Head <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Campus Maintenance & Repairs, Utilities & Facilities"
                  value={budgetForm.categoryName}
                  onChange={e => setBudgetForm({ ...budgetForm, categoryName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Allocated Amount (₹) <span className="text-rose-500 font-bold">*</span>
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  placeholder="e.g. 500000"
                  value={budgetForm.allocatedAmount}
                  onChange={e => setBudgetForm({ ...budgetForm, allocatedAmount: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Branch</label>
                  <input
                    type="text"
                    value={budgetForm.branch}
                    onChange={e => setBudgetForm({ ...budgetForm, branch: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Academic Year</label>
                  <input
                    type="text"
                    value={budgetForm.academicYear}
                    onChange={e => setBudgetForm({ ...budgetForm, academicYear: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsBudgetModalOpen(false); setEditingBudget(null); }}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingBudget}
                  className="px-4 py-1.5 rounded-xl bg-[var(--primary-color)] hover:opacity-90 text-white font-bold shadow-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {isSavingBudget ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                    </>
                  ) : (
                    editingBudget ? 'Update Budget' : 'Save Allocation'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
export default TransactionsMasterLedgerView;
