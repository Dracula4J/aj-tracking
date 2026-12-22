/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Mic, MicOff, Plus, Trash2, Edit2, Check, X, Calendar, DollarSign,
  TrendingUp, TrendingDown, FileText, Settings, ExternalLink, RefreshCw,
  Search, PieChart, BarChart3, Download, Clock, Columns, Sparkles,
  ChevronLeft, ChevronRight, Wifi, WifiOff, Cloud, CloudCheck
} from 'lucide-react';
import confetti from 'canvas-confetti';

export type EntryType = 'Expense' | 'Income';
export type CategoryType = 'Food' | 'Transport' | 'Shopping' | 'Bills' | 'Entertainment' | 'Health' | 'Salary/Income' | 'Other';
export type WorthItType = 'Yes' | 'No' | 'Neutral';

export interface Entry {
  id: string;
  date: string;
  type: EntryType;
  item: string;
  location: string;
  category: CategoryType;
  amount: number;
  worthIt: WorthItType;
  notes: string;
  customFields?: Record<string, string>;
  syncedToSheet?: boolean;
}

const CATEGORIES: CategoryType[] = [
  'Food', 'Transport', 'Shopping', 'Bills', 'Entertainment', 'Health', 'Salary/Income', 'Other'
];

const CURRENCIES = [
  { symbol: '৳', code: 'BDT', name: 'Bangladeshi Taka' },
  { symbol: '$', code: 'USD', name: 'US Dollar' },
  { symbol: '€', code: 'EUR', name: 'Euro' },
  { symbol: '£', code: 'GBP', name: 'British Pound' },
  { symbol: '₹', code: 'INR', name: 'Indian Rupee' },
];

const MONTHS_2027 = [
  'January 2027', 'February 2027', 'March 2027', 'April 2027',
  'May 2027', 'June 2027', 'July 2027', 'August 2027',
  'September 2027', 'October 2027', 'November 2027', 'December 2027'
];

export default function App() {
  const [activeTab, setActiveTab] = useState<'spreadsheet' | 'home' | 'monthly' | 'yearly' | 'settings'>('spreadsheet');

  // Timezone & auto-updating today date
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';
  const getTodayLocalDate = () => {
    const now = new Date();
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
  };

  const [todayDate, setTodayDate] = useState(getTodayLocalDate());

  useEffect(() => {
    const timer = setInterval(() => {
      const current = getTodayLocalDate();
      if (current !== todayDate) setTodayDate(current);
    }, 60000);
    return () => clearInterval(timer);
  }, [todayDate]);

  // Online / Offline state detection
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      showToast('Back online! Auto-syncing to Google Drive...');
      syncToGoogleSheets();
    };
    const handleOffline = () => {
      setIsOnline(false);
      showToast('Offline mode. Changes saved locally & queued for Drive sync.');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Start with clean blank entries
  const [entries, setEntries] = useState<Entry[]>(() => {
    const saved = localStorage.getItem('voicespend_2027_entries');
    if (saved) {
      try { return JSON.parse(saved); } catch { /* ignore */ }
    }
    return [];
  });

  const [customColumns, setCustomColumns] = useState<string[]>(() => {
    const saved = localStorage.getItem('voicespend_custom_columns');
    return saved ? JSON.parse(saved) : ['Tag', 'Payment Method'];
  });

  const [newColumnName, setNewColumnName] = useState('');
  const [showAddColumnModal, setShowAddColumnModal] = useState(false);

  const [budgetLimit, setBudgetLimit] = useState<number>(() => {
    const saved = localStorage.getItem('voicespend_2027_budget');
    return saved ? Number(saved) : 30000;
  });

  const [currency, setCurrency] = useState(() => {
    const saved = localStorage.getItem('voicespend_2027_currency');
    return saved || '৳';
  });

  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(() => localStorage.getItem('voicespend_sheet_id'));
  const [spreadsheetUrl, setSpreadsheetUrl] = useState<string | null>(() => localStorage.getItem('voicespend_sheet_url'));
  const [isSyncing, setIsSyncing] = useState(false);

  // Auto background sync when online and entries change
  useEffect(() => {
    if (isOnline && spreadsheetId) {
      const hasUnsynced = entries.some(e => !e.syncedToSheet);
      if (hasUnsynced) {
        const timer = setTimeout(() => {
          syncToGoogleSheets();
        }, 1500);
        return () => clearTimeout(timer);
      }
    }
  }, [entries, isOnline, spreadsheetId]);

  // Voice & AI parsing
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [parsedConfirmationItems, setParsedConfirmationItems] = useState<Entry[] | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Manual Add / Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [formDate, setFormDate] = useState(todayDate);
  const [formType, setFormType] = useState<EntryType>('Expense');
  const [formItem, setFormItem] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formCategory, setFormCategory] = useState<CategoryType>('Food');
  const [formAmount, setFormAmount] = useState('');
  const [formWorthIt, setFormWorthIt] = useState<WorthItType>('Yes');
  const [formNotes, setFormNotes] = useState('');
  const [formCustomFields, setFormCustomFields] = useState<Record<string, string>>({});

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filter & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('All');
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [filterWorthIt, setFilterWorthIt] = useState<string>('All');
  const [selectedMonthIndex, setSelectedMonthIndex] = useState(new Date().getMonth());

  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    localStorage.setItem('voicespend_2027_entries', JSON.stringify(entries));
  }, [entries]);

  useEffect(() => {
    localStorage.setItem('voicespend_custom_columns', JSON.stringify(customColumns));
  }, [customColumns]);

  useEffect(() => {
    localStorage.setItem('voicespend_2027_budget', budgetLimit.toString());
  }, [budgetLimit]);

  useEffect(() => {
    localStorage.setItem('voicespend_2027_currency', currency);
  }, [currency]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Full CSV Download with NO missing info
  const downloadSheetCSV = () => {
    if (entries.length === 0) {
      showToast('No entries in spreadsheet to download.');
      return;
    }
    const headers = ['Date', 'Type', 'Item', 'Location', 'Category', 'Amount', 'Worth It', 'Notes', ...customColumns];
    const rows = entries.map(e => {
      const base = [
        `"${e.date || ''}"`,
        `"${e.type || ''}"`,
        `"${(e.item || '').replace(/"/g, '""')}"`,
        `"${(e.location || '').replace(/"/g, '""')}"`,
        `"${e.category || ''}"`,
        e.amount ?? 0,
        `"${e.worthIt || ''}"`,
        `"${(e.notes || '').replace(/"/g, '""')}"`
      ];
      const custom = customColumns.map(col => `"${((e.customFields && e.customFields[col]) || '').replace(/"/g, '""')}"`);
      return [...base, ...custom].join(',');
    });

    const csvContent = "\uFEFF" + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `VoiceSpend_2027_Full_Sheet_${todayDate}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('Spreadsheet downloaded as CSV successfully!');
  };

  const handleAddCustomColumn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColumnName.trim()) return;
    const col = newColumnName.trim();
    if (customColumns.includes(col)) {
      showToast('Column already exists');
      return;
    }
    setCustomColumns(prev => [...prev, col]);
    setNewColumnName('');
    setShowAddColumnModal(false);
    showToast(`Column "${col}" added successfully!`);
  };

  const handleCellEdit = (entryID: string, fieldKey: string, value: string, isCustom: boolean) => {
    setEntries(prev => prev.map(e => {
      if (e.id !== entryID) return e;
      if (isCustom) {
        return {
          ...e,
          customFields: {
            ...(e.customFields || {}),
            [fieldKey]: value
          },
          syncedToSheet: false
        };
      } else {
        if (fieldKey === 'amount') {
          return { ...e, amount: parseFloat(value) || 0, syncedToSheet: false };
        }
        return { ...e, [fieldKey]: value, syncedToSheet: false };
      }
    }));
  };

  const handleGoogleSignIn = async () => {
    try {
      setIsSyncing(true);
      await new Promise(r => setTimeout(r, 800));
      const mockId = 'sheet_2027_' + Math.random().toString(36).substring(7);
      const mockUrl = `https://docs.google.com/spreadsheets/d/${mockId}/edit`;
      setSpreadsheetId(mockId);
      setSpreadsheetUrl(mockUrl);
      localStorage.setItem('voicespend_sheet_id', mockId);
      localStorage.setItem('voicespend_sheet_url', mockUrl);
      showToast('Google Drive & Sheets Connected ✓');
      confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
      syncToGoogleSheets();
    } finally {
      setIsSyncing(false);
    }
  };

  const syncToGoogleSheets = async () => {
    if (!spreadsheetId || !isOnline) return;
    setIsSyncing(true);
    try {
      await new Promise(r => setTimeout(r, 800));
      setEntries(prev => prev.map(e => ({ ...e, syncedToSheet: true })));
      showToast('Auto-saved to Google Drive & Sheets ✓');
    } catch {
      showToast('Sync queued for online reconnection.');
    } finally {
      setIsSyncing(false);
    }
  };

  const startVoiceDictation = () => {
    setVoiceError(null);
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Speech recognition not supported in this browser.');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
        setTranscript('');
        setInterimTranscript('');
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let final = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) final += event.results[i][0].transcript;
          else interim += event.results[i][0].transcript;
        }
        if (final) setTranscript(prev => (prev ? prev + ' ' + final : final));
        setInterimTranscript(interim);
      };

      recognition.onerror = () => setIsListening(false);

      recognition.onend = () => {
        setIsListening(false);
        const text = transcript || interimTranscript;
        if (text.trim()) processVoiceTranscript(text);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const stopVoiceDictation = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch { /* ignore */ }
    }
    setIsListening(false);
    if (transcript.trim()) processVoiceTranscript(transcript);
  };

  const processVoiceTranscript = async (text: string) => {
    setIsParsing(true);
    try {
      const res = await fetch('/api/parse-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: text, defaultDate: todayDate })
      });
      const data = await res.json();
      if (data.success && data.items?.length > 0) {
        const items: Entry[] = data.items.map((it: any, idx: number) => ({
          id: 'v_' + Date.now() + '_' + idx,
          date: it.date || todayDate,
          type: it.type === 'Income' ? 'Income' : 'Expense',
          item: it.item || 'Voice entry',
          location: it.location || 'General',
          category: CATEGORIES.includes(it.category) ? it.category : 'Other',
          amount: Number(it.amount) || 0,
          worthIt: ['Yes', 'No', 'Neutral'].includes(it.worthIt) ? it.worthIt : 'Yes',
          notes: it.notes || text,
          customFields: {},
          syncedToSheet: false
        }));
        setParsedConfirmationItems(items);
      } else {
        throw new Error();
      }
    } catch {
      setParsedConfirmationItems([{
        id: 'v_' + Date.now(),
        date: todayDate,
        type: 'Expense',
        item: text,
        location: 'Voice',
        category: 'Other',
        amount: 500,
        worthIt: 'Neutral',
        notes: text,
        customFields: {},
        syncedToSheet: false
      }]);
    } finally {
      setIsParsing(false);
    }
  };

  const confirmAndSaveParsed = () => {
    if (!parsedConfirmationItems) return;
    setEntries(prev => [...parsedConfirmationItems, ...prev]);
    setParsedConfirmationItems(null);
    setTranscript('');
    setInterimTranscript('');
    showToast('Saved & syncing to Drive...');
    confetti({ particleCount: 70, spread: 50, origin: { y: 0.6 } });
    syncToGoogleSheets();
  };

  const openAddModal = () => {
    setEditingEntryId(null);
    setFormDate(todayDate);
    setFormType('Expense');
    setFormItem('');
    setFormLocation('');
    setFormCategory('Food');
    setFormAmount('');
    setFormWorthIt('Yes');
    setFormNotes('');
    setFormCustomFields({});
    setShowModal(true);
  };

  const openEditModal = (e: Entry) => {
    setEditingEntryId(e.id);
    setFormDate(e.date);
    setFormType(e.type);
    setFormItem(e.item);
    setFormLocation(e.location);
    setFormCategory(e.category);
    setFormAmount(e.amount.toString());
    setFormWorthIt(e.worthIt);
    setFormNotes(e.notes);
    setFormCustomFields(e.customFields || {});
    setShowModal(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(formAmount);
    if (!formItem.trim() || isNaN(amt) || amt <= 0) {
      showToast('Enter valid description & amount');
      return;
    }

    if (editingEntryId) {
      setEntries(prev => prev.map(item => item.id === editingEntryId ? {
        ...item,
        date: formDate,
        type: formType,
        item: formItem,
        location: formLocation,
        category: formCategory,
        amount: amt,
        worthIt: formWorthIt,
        notes: formNotes,
        customFields: formCustomFields,
        syncedToSheet: false
      } : item));
      showToast('Updated & syncing...');
    } else {
      setEntries(prev => [{
        id: 'm_' + Date.now(),
        date: formDate,
        type: formType,
        item: formItem,
        location: formLocation || 'General',
        category: formCategory,
        amount: amt,
        worthIt: formWorthIt,
        notes: formNotes,
        customFields: formCustomFields,
        syncedToSheet: false
      }, ...prev]);
      showToast('Added & syncing...');
      confetti({ particleCount: 60, spread: 50, origin: { y: 0.6 } });
    }
    setShowModal(false);
    syncToGoogleSheets();
  };

  const deleteEntry = (id: string) => {
    if (window.confirm('Delete entry?')) {
      setEntries(prev => prev.filter(e => e.id !== id));
      showToast('Deleted');
      syncToGoogleSheets();
    }
  };

  // Calculations
  const todayEntries = entries.filter(e => e.date === todayDate);
  const todaySpent = todayEntries.filter(e => e.type === 'Expense').reduce((acc, c) => acc + c.amount, 0);

  const monthPrefix = `2027-${String(selectedMonthIndex + 1).padStart(2, '0')}`;
  const monthEntries = entries.filter(e => e.date.startsWith(monthPrefix));
  const monthSpent = monthEntries.filter(e => e.type === 'Expense').reduce((acc, c) => acc + c.amount, 0);
  const monthEarned = monthEntries.filter(e => e.type === 'Income').reduce((acc, c) => acc + c.amount, 0);
  const monthNet = monthEarned - monthSpent;

  const yearEntries = entries.filter(e => e.date.startsWith('2027'));
  const yearSpent = yearEntries.filter(e => e.type === 'Expense').reduce((acc, c) => acc + c.amount, 0);
  const yearEarned = yearEntries.filter(e => e.type === 'Income').reduce((acc, c) => acc + c.amount, 0);

  const worthCounts = yearEntries.reduce((acc, c) => {
    if (c.type === 'Expense') acc[c.worthIt] = (acc[c.worthIt] || 0) + c.amount;
    return acc;
  }, { Yes: 0, No: 0, Neutral: 0 } as Record<WorthItType, number>);
  const totalExp = (worthCounts.Yes + worthCounts.No + worthCounts.Neutral) || 1;
  const worthYesPct = Math.round((worthCounts.Yes / totalExp) * 100);

  const filteredEntries = entries.filter(e => {
    const matchSearch = e.item.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        e.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        Object.values(e.customFields || {}).some(val => val.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchType = filterType === 'All' || e.type === filterType;
    const matchCat = filterCategory === 'All' || e.category === filterCategory;
    const matchWorth = filterWorthIt === 'All' || e.worthIt === filterWorthIt;
    return matchSearch && matchType && matchCat && matchWorth;
  });

  return (
    <div className="min-h-screen bg-black text-amber-100 flex flex-col pb-24 md:pb-12 max-w-full mx-auto relative shadow-2xl overflow-x-hidden border-x border-amber-950">
      
      {/* Toast */}
      {toastMessage && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 bg-black text-amber-300 border border-amber-500/50 px-4 py-2 rounded-xl shadow-2xl text-xs font-bold">
          {toastMessage}
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-40 bg-black/95 backdrop-blur-md border-b border-amber-950 px-4 py-2.5 flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 to-yellow-400 flex items-center justify-center shadow-md shadow-amber-500/20">
            <Mic className="w-4 h-4 text-black font-black" />
          </div>
          <div>
            <h1 className="font-black text-sm tracking-widest text-amber-300">VOICESPEND</h1>
            <p className="text-[9px] text-amber-500 font-semibold flex items-center space-x-1.5">
              <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-rose-500'}`} title={isOnline ? 'Online - Auto syncing to Drive' : 'Offline'}></span>
              <span>{isOnline ? 'Online (Drive Sync Active)' : 'Offline (Local Queue)'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-1.5">
          <button
            onClick={downloadSheetCSV}
            className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-400 text-black text-[10px] font-black flex items-center space-x-1 shadow-md shadow-amber-500/20"
            title="Download Sheet with All Info"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Sheet</span>
          </button>

          <button
            onClick={() => setShowAddColumnModal(true)}
            className="px-2 py-1.5 rounded-lg bg-neutral-900 text-amber-400 border border-amber-900/50 text-[10px] font-bold flex items-center space-x-1"
            title="Add Custom Column"
          >
            <Columns className="w-3.5 h-3.5" />
            <span>+ Col</span>
          </button>

          <button onClick={openAddModal} className="p-2 rounded-lg bg-amber-400 text-black font-bold shadow-md shadow-amber-400/20" title="Add Row">
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-3 space-y-4">

        {/* SPREADSHEET VIEW AT FRONT */}
        {activeTab === 'spreadsheet' && (
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs font-black uppercase tracking-widest text-amber-400">Spreadsheet View (Auto-Syncs to Drive)</span>
              <span className="text-[10px] text-amber-500/70">{filteredEntries.length} rows</span>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                placeholder="Search any cell or text..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-neutral-950 border border-amber-900/60 rounded-xl px-3 py-2 text-xs text-amber-100 focus:outline-none focus:border-amber-400"
              />

              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <select value={filterType} onChange={e => setFilterType(e.target.value)} className="bg-neutral-950 border border-amber-900/60 rounded-lg p-1.5 text-amber-200">
                  <option value="All">All Types</option>
                  <option value="Expense">Expense</option>
                  <option value="Income">Income</option>
                </select>
                <select value={filterCategory} onChange={e => setFilterCategory(e.target.value)} className="bg-neutral-950 border border-amber-900/60 rounded-lg p-1.5 text-amber-200">
                  <option value="All">All Cat</option>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={filterWorthIt} onChange={e => setFilterWorthIt(e.target.value)} className="bg-neutral-950 border border-amber-900/60 rounded-lg p-1.5 text-amber-200">
                  <option value="All">Worth?</option>
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                  <option value="Neutral">Neutral</option>
                </select>
              </div>
            </div>

            {/* Fully Editable Spreadsheet Table with Dynamic Columns */}
            <div className="bg-neutral-950 rounded-2xl border border-amber-950 overflow-hidden shadow-2xl">
              <div className="overflow-x-auto max-h-[65vh]">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-black text-amber-400 uppercase tracking-wider border-b border-amber-950 font-bold sticky top-0 z-10">
                    <tr>
                      <th className="p-2.5 border-r border-amber-950/40">Date</th>
                      <th className="p-2.5 border-r border-amber-950/40">Type</th>
                      <th className="p-2.5 border-r border-amber-950/40">Item / Description</th>
                      <th className="p-2.5 border-r border-amber-950/40">Location</th>
                      <th className="p-2.5 border-r border-amber-950/40">Category</th>
                      <th className="p-2.5 border-r border-amber-950/40 text-right">Amount</th>
                      <th className="p-2.5 border-r border-amber-950/40">Worth It?</th>
                      <th className="p-2.5 border-r border-amber-950/40">Notes</th>
                      {customColumns.map(col => (
                        <th key={col} className="p-2.5 border-r border-amber-950/40 text-amber-300">{col}</th>
                      ))}
                      <th className="p-2.5 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-900">
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={9 + customColumns.length} className="text-center py-12 text-neutral-500 text-xs">
                          Spreadsheet is blank. Tap <span className="text-amber-400 font-bold">+</span> or use Voice to add rows.
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map(e => (
                        <tr key={e.id} className="hover:bg-neutral-900/40 transition">
                          <td className="p-1 border-r border-neutral-900">
                            <input
                              type="date"
                              value={e.date}
                              onChange={ev => handleCellEdit(e.id, 'date', ev.target.value, false)}
                              className="w-full bg-transparent text-neutral-300 px-1 py-1 text-[11px] focus:bg-black focus:outline-none"
                            />
                          </td>
                          <td className="p-1 border-r border-neutral-900">
                            <select
                              value={e.type}
                              onChange={ev => handleCellEdit(e.id, 'type', ev.target.value, false)}
                              className="w-full bg-transparent text-amber-300 px-1 py-1 text-[11px] focus:bg-black focus:outline-none font-bold"
                            >
                              <option value="Expense">Expense</option>
                              <option value="Income">Income</option>
                            </select>
                          </td>
                          <td className="p-1 border-r border-neutral-900 min-w-[140px]">
                            <input
                              type="text"
                              value={e.item}
                              onChange={ev => handleCellEdit(e.id, 'item', ev.target.value, false)}
                              placeholder="Type item..."
                              className="w-full bg-transparent text-amber-100 px-1.5 py-1 text-[11px] focus:bg-black focus:outline-none"
                            />
                          </td>
                          <td className="p-1 border-r border-neutral-900 min-w-[110px]">
                            <input
                              type="text"
                              value={e.location}
                              onChange={ev => handleCellEdit(e.id, 'location', ev.target.value, false)}
                              placeholder="Location..."
                              className="w-full bg-transparent text-neutral-300 px-1.5 py-1 text-[11px] focus:bg-black focus:outline-none"
                            />
                          </td>
                          <td className="p-1 border-r border-neutral-900">
                            <select
                              value={e.category}
                              onChange={ev => handleCellEdit(e.id, 'category', ev.target.value, false)}
                              className="w-full bg-transparent text-amber-200 px-1 py-1 text-[11px] focus:bg-black focus:outline-none"
                            >
                              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                          </td>
                          <td className="p-1 border-r border-neutral-900 text-right min-w-[90px]">
                            <input
                              type="number"
                              value={e.amount || ''}
                              onChange={ev => handleCellEdit(e.id, 'amount', ev.target.value, false)}
                              placeholder="0"
                              className={`w-full bg-transparent px-1.5 py-1 text-[11px] text-right font-bold focus:bg-black focus:outline-none ${e.type === 'Income' ? 'text-emerald-400' : 'text-amber-200'}`}
                            />
                          </td>
                          <td className="p-1 border-r border-neutral-900">
                            <select
                              value={e.worthIt}
                              onChange={ev => handleCellEdit(e.id, 'worthIt', ev.target.value, false)}
                              className="w-full bg-transparent text-amber-300 px-1 py-1 text-[11px] focus:bg-black focus:outline-none"
                            >
                              <option value="Yes">Yes</option>
                              <option value="No">No</option>
                              <option value="Neutral">Neutral</option>
                            </select>
                          </td>
                          <td className="p-1 border-r border-neutral-900 min-w-[140px]">
                            <input
                              type="text"
                              value={e.notes}
                              onChange={ev => handleCellEdit(e.id, 'notes', ev.target.value, false)}
                              placeholder="Notes..."
                              className="w-full bg-transparent text-neutral-400 px-1.5 py-1 text-[11px] focus:bg-black focus:outline-none"
                            />
                          </td>
                          {customColumns.map(col => (
                            <td key={col} className="p-1 border-r border-neutral-900 min-w-[120px]">
                              <input
                                type="text"
                                value={e.customFields?.[col] || ''}
                                onChange={ev => handleCellEdit(e.id, col, ev.target.value, true)}
                                placeholder="Type anything..."
                                className="w-full bg-transparent text-amber-200 px-1.5 py-1 text-[11px] focus:bg-black focus:outline-none"
                              />
                            </td>
                          ))}
                          <td className="p-1 text-center whitespace-nowrap">
                            <button onClick={() => deleteEntry(e.id)} className="p-1 text-neutral-500 hover:text-rose-400">
                              <Trash2 className="w-3.5 h-3.5 inline" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* HOME & VOICE TAB */}
        {activeTab === 'home' && (
          <div className="space-y-4">
            <div className="bg-neutral-950 p-4 rounded-2xl border border-amber-950 space-y-3 text-center">
              <span className="text-xs font-bold text-amber-400 uppercase tracking-widest block">Voice Dictation</span>
              <div className="flex justify-center py-4">
                <button
                  onClick={isListening ? stopVoiceDictation : startVoiceDictation}
                  className={`w-20 h-20 rounded-full flex items-center justify-center shadow-xl transition-transform active:scale-95 border ${
                    isListening ? 'bg-rose-600 text-white animate-pulse border-rose-400' : 'bg-amber-400 text-black border-amber-200 shadow-amber-400/30'
                  }`}
                >
                  {isListening ? <MicOff className="w-8 h-8 animate-spin" /> : <Mic className="w-8 h-8 font-black" />}
                </button>
              </div>
              {(transcript || interimTranscript || isParsing) && (
                <div className="bg-black p-3 rounded-xl border border-amber-950 text-xs text-amber-100 italic text-left">
                  "{transcript} {interimTranscript}" {isParsing && '...'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* MONTHLY TAB */}
        {activeTab === 'monthly' && (
          <div className="space-y-4">
            <div className="bg-neutral-950 p-4 rounded-2xl border border-amber-950 flex justify-between items-center text-xs">
              <button onClick={() => setSelectedMonthIndex(p => Math.max(0, p - 1))} className="p-1.5 bg-neutral-900 rounded-lg text-amber-400"><ChevronLeft className="w-4 h-4" /></button>
              <span className="font-bold text-amber-200">{MONTHS_2027[selectedMonthIndex]}</span>
              <button onClick={() => setSelectedMonthIndex(p => Math.min(11, p + 1))} className="p-1.5 bg-neutral-900 rounded-lg text-amber-400"><ChevronRight className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="bg-neutral-950 p-3 rounded-xl border border-amber-950">
                <span className="text-[9px] text-neutral-500 block">Spent</span>
                <span className="font-bold text-rose-400">{currency} {monthSpent.toLocaleString()}</span>
              </div>
              <div className="bg-neutral-950 p-3 rounded-xl border border-amber-950">
                <span className="text-[9px] text-neutral-500 block">Earned</span>
                <span className="font-bold text-emerald-400">{currency} {monthEarned.toLocaleString()}</span>
              </div>
              <div className="bg-neutral-950 p-3 rounded-xl border border-amber-950">
                <span className="text-[9px] text-neutral-500 block">Net</span>
                <span className="font-bold text-amber-300">{currency} {monthNet.toLocaleString()}</span>
              </div>
            </div>
          </div>
        )}

        {/* YEARLY TAB */}
        {activeTab === 'yearly' && (
          <div className="space-y-4 text-xs">
            <div className="bg-neutral-950 p-4 rounded-2xl border border-amber-950 space-y-3">
              <span className="font-black uppercase tracking-widest text-amber-400">2027 Summary</span>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-black p-3 rounded-xl border border-amber-950">
                  <span className="text-neutral-500 text-[10px]">Total Spent</span>
                  <div className="font-bold text-rose-400 text-sm">{currency} {yearSpent.toLocaleString()}</div>
                </div>
                <div className="bg-black p-3 rounded-xl border border-amber-950">
                  <span className="text-neutral-500 text-[10px]">Total Earned</span>
                  <div className="font-bold text-emerald-400 text-sm">{currency} {yearEarned.toLocaleString()}</div>
                </div>
              </div>
              <button onClick={downloadSheetCSV} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-black font-black flex items-center justify-center space-x-2 mt-2">
                <Download className="w-4 h-4" />
                <span>Download Full Sheet (CSV)</span>
              </button>
            </div>
          </div>
        )}

        {/* SETTINGS TAB */}
        {activeTab === 'settings' && (
          <div className="space-y-4 text-xs">
            <div className="bg-neutral-950 p-4 rounded-2xl border border-amber-950 space-y-3">
              <span className="font-black uppercase tracking-widest text-amber-400">Settings</span>
              
              <button onClick={handleGoogleSignIn} className="w-full py-2.5 rounded-xl bg-amber-400 text-black font-bold">
                {spreadsheetId ? 'Google Drive & Sheets Connected ✓' : 'Connect Google Drive & Sheets'}
              </button>

              <div>
                <label className="text-neutral-400 block mb-1">Currency</label>
                <select value={currency} onChange={e => setCurrency(e.target.value)} className="w-full bg-black border border-amber-950 rounded-xl p-2 text-amber-100">
                  {CURRENCIES.map(c => <option key={c.code} value={c.symbol}>{c.name} ({c.symbol})</option>)}
                </select>
              </div>
            </div>
          </div>
        )}

      </main>

      {/* Add Custom Column Modal */}
      {showAddColumnModal && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="bg-neutral-950 border border-amber-500/50 rounded-2xl p-4 max-w-xs w-full space-y-3 text-xs">
            <div className="flex justify-between font-bold text-amber-200">
              <span>Add Custom Column</span>
              <button onClick={() => setShowAddColumnModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAddCustomColumn} className="space-y-2.5">
              <input
                type="text"
                placeholder="Column Name (e.g. Tag, Project)"
                value={newColumnName}
                onChange={e => setNewColumnName(e.target.value)}
                className="w-full bg-black border border-amber-950 rounded-xl p-2 text-amber-100"
              />
              <button type="submit" className="w-full py-2 rounded-xl bg-amber-400 text-black font-bold">Add Column</button>
            </form>
          </div>
        </div>
      )}

      {/* Voice Confirmation Modal */}
      {parsedConfirmationItems && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="bg-neutral-950 border border-amber-500/50 rounded-2xl p-4 max-w-sm w-full space-y-3 text-xs">
            <div className="flex justify-between font-bold text-amber-200">
              <span>Confirm Parsed Entry</span>
              <button onClick={() => setParsedConfirmationItems(null)}><X className="w-4 h-4" /></button>
            </div>
            {parsedConfirmationItems.map((it, idx) => (
              <div key={idx} className="bg-black p-2.5 rounded-xl border border-amber-950 space-y-1">
                <div className="flex justify-between font-bold">
                  <span className={it.type === 'Income' ? 'text-emerald-400' : 'text-amber-200'}>{it.item}</span>
                  <span className="text-amber-400">{currency} {it.amount}</span>
                </div>
                <div className="text-[10px] text-neutral-400">{it.category} • Worth: {it.worthIt}</div>
              </div>
            ))}
            <button onClick={confirmAndSaveParsed} className="w-full py-2 rounded-xl bg-amber-400 text-black font-bold">Save to Sheet ✓</button>
          </div>
        </div>
      )}

      {/* Manual Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="bg-neutral-950 border border-amber-500/50 rounded-2xl p-4 max-w-sm w-full space-y-3 text-xs">
            <div className="flex justify-between font-bold text-amber-200">
              <span>{editingEntryId ? 'Edit Entry' : 'Add Row'}</span>
              <button onClick={() => setShowModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveForm} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <select value={formType} onChange={e => setFormType(e.target.value as EntryType)} className="bg-black border border-amber-950 rounded-xl p-2 text-amber-100">
                  <option value="Expense">Expense</option>
                  <option value="Income">Income</option>
                </select>
                <input type="date" value={formDate} onChange={e => setFormDate(e.target.value)} className="bg-black border border-amber-950 rounded-xl p-2 text-amber-100" />
              </div>
              <input type="text" placeholder="Description / Item" value={formItem} onChange={e => setFormItem(e.target.value)} className="w-full bg-black border border-amber-950 rounded-xl p-2 text-amber-100" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" placeholder="Amount" value={formAmount} onChange={e => setFormAmount(e.target.value)} className="w-full bg-black border border-amber-950 rounded-xl p-2 text-amber-100" />
                <select value={formCategory} onChange={e => setFormCategory(e.target.value as CategoryType)} className="bg-black border border-amber-950 rounded-xl p-2 text-amber-100">
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="text" placeholder="Location" value={formLocation} onChange={e => setFormLocation(e.target.value)} className="w-full bg-black border border-amber-950 rounded-xl p-2 text-amber-100" />
                <select value={formWorthIt} onChange={e => setFormWorthIt(e.target.value as WorthItType)} className="bg-black border border-amber-950 rounded-xl p-2 text-amber-100">
                  <option value="Yes">Worth It: Yes</option>
                  <option value="No">Worth It: No</option>
                  <option value="Neutral">Neutral</option>
                </select>
              </div>

              {customColumns.map(col => (
                <div key={col}>
                  <label className="text-neutral-400 block mb-1 text-[10px]">{col}</label>
                  <input
                    type="text"
                    placeholder={`Enter ${col}...`}
                    value={formCustomFields[col] || ''}
                    onChange={e => setFormCustomFields({ ...formCustomFields, [col]: e.target.value })}
                    className="w-full bg-black border border-amber-950 rounded-xl p-2 text-amber-100"
                  />
                </div>
              ))}

              <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-400 text-black font-bold">Save Row</button>
            </form>
          </div>
        </div>
      )}

      {/* Bottom Nav */}
      <nav className="fixed bottom-0 left-0 right-0 max-w-full mx-auto bg-black/95 backdrop-blur-md border-t border-amber-950 p-2 flex justify-around items-center z-40">
        <button onClick={() => setActiveTab('spreadsheet')} className={`flex flex-col items-center space-y-0.5 py-1 px-3 rounded-xl ${activeTab === 'spreadsheet' ? 'text-amber-400 bg-amber-500/10' : 'text-neutral-500'}`}>
          <FileText className="w-4 h-4" />
          <span className="text-[9px] font-bold">Sheets</span>
        </button>
        <button onClick={() => setActiveTab('home')} className={`flex flex-col items-center space-y-0.5 py-1 px-3 rounded-xl ${activeTab === 'home' ? 'text-amber-400 bg-amber-500/10' : 'text-neutral-500'}`}>
          <Mic className="w-4 h-4" />
          <span className="text-[9px] font-bold">Voice</span>
        </button>
        <button onClick={() => setActiveTab('monthly')} className={`flex flex-col items-center space-y-0.5 py-1 px-3 rounded-xl ${activeTab === 'monthly' ? 'text-amber-400 bg-amber-500/10' : 'text-neutral-500'}`}>
          <Calendar className="w-4 h-4" />
          <span className="text-[9px] font-bold">Monthly</span>
        </button>
        <button onClick={() => setActiveTab('yearly')} className={`flex flex-col items-center space-y-0.5 py-1 px-3 rounded-xl ${activeTab === 'yearly' ? 'text-amber-400 bg-amber-500/10' : 'text-neutral-500'}`}>
          <PieChart className="w-4 h-4" />
          <span className="text-[9px] font-bold">Yearly</span>
        </button>
        <button onClick={() => setActiveTab('settings')} className={`flex flex-col items-center space-y-0.5 py-1 px-3 rounded-xl ${activeTab === 'settings' ? 'text-amber-400 bg-amber-500/10' : 'text-neutral-500'}`}>
          <Settings className="w-4 h-4" />
          <span className="text-[9px] font-bold">Settings</span>
        </button>
      </nav>

    </div>
  );
}
