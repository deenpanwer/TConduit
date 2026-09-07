"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Search,
  RefreshCw,
  User,
  LogOut,
  PlusCircle,
  Plus,
  ChevronDown,
  Calendar,
  Layers,
  Lock,
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
  Phone,
  PhoneCall,
  Mail,
  MessageSquare,
  Video,
  Clock,
  CheckCircle2,
  ExternalLink,
  Copy,
  Check,
  Send,
  Sparkles,
  Building2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  SDRLead,
  SDRUser,
  SDRCallLog,
  SDREmailMessage,
  SDRScheduledMeeting,
  SDRSentSMS,
} from "./types";
import { SDRTable } from "./sdr-table";
import { SDRModal } from "./sdr-modal";
import { SDREmailModal } from "./sdr-email-modal";
import { SDRSMSModal } from "./sdr-sms-modal";
import { SDRAdHocEmailModal } from "./sdr-adhoc-email-modal";
import { SDRAdHocSMSModal } from "./sdr-adhoc-sms-modal";
import { SDRScheduleMeetingModal } from "./sdr-schedule-modal";
import {
  getSDRPoolLeads,
  getSDRFollowUpLeads,
  claimNextBatch,
  loginSDR,
  getSDRList,
  getSDRCallLogs,
  getSDRSentEmails,
  getSDRScheduledMeetings,
  getSDRSentSMS,
  logSDRCall,
} from "@/app/(app)/sdr/actions";

export function SDRCockpit() {
  // SDR Auth State (100% independent from EMS auth)
  const [currentUser, setCurrentUser] = useState<SDRUser | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [showPassword, setShowPassword] = useState(true); // Show password by default as requested
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [availableSDRs, setAvailableSDRs] = useState<SDRUser[]>([]);

  // Cockpit Navigation & Data State
  const [activeTab, setActiveTab] = useState<
    "pool" | "followups" | "calls" | "emails" | "meets"
  >("pool");
  const [poolLeads, setPoolLeads] = useState<SDRLead[]>([]);
  const [followUpLeads, setFollowUpLeads] = useState<SDRLead[]>([]);
  const [callLogs, setCallLogs] = useState<SDRCallLog[]>([]);
  const [sentEmails, setSentEmails] = useState<SDREmailMessage[]>([]);
  const [scheduledMeetings, setScheduledMeetings] = useState<SDRScheduledMeeting[]>([]);
  const [sentSMS, setSentSMS] = useState<SDRSentSMS[]>([]);

  const [callFilter, setCallFilter] = useState<"today" | "all">("today");
  const [isLoading, setIsLoading] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copiedMeetId, setCopiedMeetId] = useState<string | null>(null);
  const [redialingId, setRedialingId] = useState<string | null>(null);
  const [isNewMenuOpen, setIsNewMenuOpen] = useState(false);

  // Modals
  const [selectedLead, setSelectedLead] = useState<SDRLead | null>(null);
  const [smsLead, setSmsLead] = useState<SDRLead | null>(null);
  const [emailLead, setEmailLead] = useState<SDRLead | null>(null);
  const [isAdHocEmailOpen, setIsAdHocEmailOpen] = useState(false);
  const [isAdHocSMSOpen, setIsAdHocSMSOpen] = useState(false);
  const [isScheduleDemoOpen, setIsScheduleDemoOpen] = useState(false);

  // 1. Check local session on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem("tconduit_sdr_session");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.id) {
          setCurrentUser(parsed);
          setIsCheckingSession(false);
          return;
        }
      }
    } catch {}

    setIsCheckingSession(false);
    getSDRList()
      .then((list) => setAvailableSDRs(list || []))
      .catch(() => {});
  }, []);

  // 2. Fetch leads & all activity logs ONLY when an SDR is verified and logged in
  const loadCockpitData = useCallback(async (user?: SDRUser | null) => {
    const sdr = user !== undefined ? user : currentUser;
    if (!sdr?.id) {
      setPoolLeads([]);
      setFollowUpLeads([]);
      setCallLogs([]);
      setSentEmails([]);
      setScheduledMeetings([]);
      setSentSMS([]);
      return;
    }

    setIsLoading(true);
    setStatusNotice(null);

    try {
      const [poolData, followUpData, callsData, emailsData, meetsData, smsData] =
        await Promise.all([
          getSDRPoolLeads(sdr.id, sdr.name, 50),
          getSDRFollowUpLeads(sdr.id),
          getSDRCallLogs(sdr.id),
          getSDRSentEmails(sdr.id),
          getSDRScheduledMeetings(sdr.id),
          getSDRSentSMS(sdr.id),
        ]);
      setPoolLeads(poolData || []);
      setFollowUpLeads(followUpData || []);
      setCallLogs(callsData || []);
      setSentEmails(emailsData || []);
      setScheduledMeetings(meetsData || []);
      setSentSMS(smsData || []);
    } catch (err: any) {
      console.error("Failed to load cockpit data:", err);
      setStatusNotice("Failed to load records from database. Please retry.");
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser?.id) {
      loadCockpitData(currentUser);
    }
  }, [currentUser, loadCockpitData]);

  // Handle SDR Login
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authEmail.trim() || !authPassword.trim()) {
      setAuthError("Please enter your SDR email and password.");
      return;
    }

    setIsLoggingIn(true);
    setAuthError(null);

    try {
      const res = await loginSDR(authEmail.trim(), authPassword.trim());
      if (res.success && res.user) {
        setCurrentUser(res.user);
        try {
          localStorage.setItem("tconduit_sdr_session", JSON.stringify(res.user));
        } catch {}
        setAuthPassword("");
        loadCockpitData(res.user);
      } else {
        setAuthError(res.error || "Invalid credentials. Please verify in Firestore (/sdrs).");
      }
    } catch (err: any) {
      setAuthError(err?.message || "Failed to log in.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem("tconduit_sdr_session");
    } catch {}
    setCurrentUser(null);
    setPoolLeads([]);
    setFollowUpLeads([]);
    setCallLogs([]);
    setSentEmails([]);
    setScheduledMeetings([]);
    setSentSMS([]);
    setAuthEmail("");
    setAuthPassword("");
    setAuthError(null);
    getSDRList()
      .then((list) => setAvailableSDRs(list || []))
      .catch(() => {});
  };

  // Concurrency Claiming: Fetch next 50 unassigned leads for this SDR
  const handleClaimNext50 = async () => {
    if (!currentUser?.id) return;

    setIsClaiming(true);
    setStatusNotice(null);

    try {
      const newlyClaimed = await claimNextBatch(currentUser.id, currentUser.name, 50);
      if (newlyClaimed && newlyClaimed.length > 0) {
        setPoolLeads((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const additions = newlyClaimed.filter((n) => !existingIds.has(n.id));
          return [...prev, ...additions];
        });
        setStatusNotice(`Successfully claimed ${newlyClaimed.length} fresh leads!`);
        setTimeout(() => setStatusNotice(null), 3000);
      } else {
        setStatusNotice("No more unassigned leads available in the pool right now.");
        setTimeout(() => setStatusNotice(null), 3500);
      }
    } catch (err: any) {
      setStatusNotice(err?.message || "Failed to claim next leads.");
    } finally {
      setIsClaiming(false);
    }
  };

  // Smooth State Transitions: When a call is completed, update reactive state without full reload
  const handleLeadUpdated = (updatedLead: SDRLead) => {
    setPoolLeads((prev) =>
      prev.map((lead) => (lead.id === updatedLead.id ? updatedLead : lead))
    );

    if (updatedLead.next_followup_at) {
      setFollowUpLeads((prev) => {
        const filtered = prev.filter((lead) => lead.id !== updatedLead.id);
        const updated = [...filtered, updatedLead];
        return updated.sort((a, b) => {
          const tA = a.next_followup_at ? new Date(a.next_followup_at).getTime() : 0;
          const tB = b.next_followup_at ? new Date(b.next_followup_at).getTime() : 0;
          return tA - tB;
        });
      });
    }

    if (selectedLead?.id === updatedLead.id) {
      setSelectedLead(updatedLead);
    }

    if (currentUser?.id) {
      getSDRCallLogs(currentUser.id).then((logs) => setCallLogs(logs || []));
    }
  };

  // Filter calls by "today" vs "all"
  const todayCalls = useMemo(() => {
    const todayStr = new Date().toDateString();
    return callLogs.filter((call) => {
      try {
        return new Date(call.called_at).toDateString() === todayStr;
      } catch {
        return false;
      }
    });
  }, [callLogs]);

  const displayedCalls = callFilter === "today" ? todayCalls : callLogs;

  const filteredCalls = useMemo(() => {
    if (!searchQuery.trim()) return displayedCalls;
    const q = searchQuery.toLowerCase().trim();
    return displayedCalls.filter(
      (c) =>
        c.contact_name?.toLowerCase().includes(q) ||
        c.company_name?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.outcome?.toLowerCase().includes(q) ||
        c.notes?.toLowerCase().includes(q)
    );
  }, [displayedCalls, searchQuery]);

  const filteredEmails = useMemo(() => {
    if (!searchQuery.trim()) return sentEmails;
    const q = searchQuery.toLowerCase().trim();
    return sentEmails.filter(
      (e) =>
        e.to_email?.toLowerCase().includes(q) ||
        e.contact_name?.toLowerCase().includes(q) ||
        e.company_name?.toLowerCase().includes(q) ||
        e.subject?.toLowerCase().includes(q) ||
        e.body?.toLowerCase().includes(q)
    );
  }, [sentEmails, searchQuery]);

  const filteredMeetings = useMemo(() => {
    if (!searchQuery.trim()) return scheduledMeetings;
    const q = searchQuery.toLowerCase().trim();
    return scheduledMeetings.filter(
      (m) =>
        m.contact_name?.toLowerCase().includes(q) ||
        m.company_name?.toLowerCase().includes(q) ||
        m.lead_email?.toLowerCase().includes(q) ||
        m.title?.toLowerCase().includes(q) ||
        m.description?.toLowerCase().includes(q)
    );
  }, [scheduledMeetings, searchQuery]);

  // Filtered dataset according to active tab and search query
  const activeDataset = activeTab === "pool" ? poolLeads : followUpLeads;

  const filteredLeads = useMemo(() => {
    if (!searchQuery.trim()) return activeDataset;
    const q = searchQuery.toLowerCase().trim();
    return activeDataset.filter(
      (l) =>
        l.fullName?.toLowerCase().includes(q) ||
        l.companyName?.toLowerCase().includes(q) ||
        l.city?.toLowerCase().includes(q) ||
        l.state?.toLowerCase().includes(q) ||
        l.title?.toLowerCase().includes(q) ||
        l.phone?.toLowerCase().includes(q) ||
        l.email?.toLowerCase().includes(q)
    );
  }, [activeDataset, searchQuery]);

  // Generate User Initials cleanly
  const userInitials = useMemo(() => {
    if (!currentUser?.name) return "SR";
    const parts = currentUser.name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return currentUser.name.slice(0, 2).toUpperCase();
  }, [currentUser]);

  // Quick re-dial handler from Calls tab
  const handleRedial = (call: SDRCallLog) => {
    if (!call.phone) return;
    let clean = call.phone.replace(/[^\d+]/g, "");
    if (!clean.startsWith("+")) {
      clean = clean.length === 10 ? `+1${clean}` : `+${clean}`;
    }

    try {
      navigator.clipboard.writeText(clean);
    } catch {}

    setRedialingId(call.id);
    setTimeout(() => setRedialingId(null), 3000);

    const a = document.createElement("a");
    a.href = `tel:${clean}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    if (currentUser?.id) {
      logSDRCall({
        sdrId: currentUser.id,
        sdrName: currentUser.name || "SDR Rep",
        leadId: call.lead_id,
        contactName: call.contact_name,
        companyName: call.company_name,
        phone: clean,
        outcome: "dialed",
        notes: `Redialed from Calls tab. Original: ${call.notes || "None"}`,
      }).then(() => {
        loadCockpitData();
      });
    }
  };

  const handleCopyMeetLink = (url?: string, id?: string) => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    if (id) {
      setCopiedMeetId(id);
      setTimeout(() => setCopiedMeetId(null), 2000);
    }
    toast.success("Google Meet link copied to clipboard!");
  };

  // Loading state while checking localStorage session
  if (isCheckingSession) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-white text-neutral-900">
        <div className="flex flex-col items-center gap-3">
          <div className="w-6 h-6 border-2 border-neutral-300 border-t-neutral-900 rounded-full animate-spin" />
          <span className="text-xs text-neutral-400 font-mono">Initializing SDR Cockpit...</span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // DEDICATED FULL-PAGE SDR LOGIN SCREEN (No leads fetched or shown before login)
  // =========================================================================
  if (!currentUser) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-neutral-50 text-neutral-900 p-4 font-sans antialiased">
        <div className="w-full max-w-md bg-white border border-neutral-200 rounded-2xl shadow-xs p-8 space-y-6">
          {/* Header & Brand */}
          <div className="text-center space-y-2">
            <img
              src="/logo.png"
              alt="Trac Logo"
              className="w-12 h-12 rounded-xl object-contain mx-auto mb-3 shadow-xs"
            />
            <h1 className="text-xl font-bold tracking-tight text-neutral-950">
              Outbound SDR Cockpit
            </h1>
            <p className="text-xs text-neutral-500 leading-relaxed">
              Sign in with your assigned sales representative credentials to access your personal lead pool.
            </p>
          </div>

          {/* Quick profile selector if SDRs are already registered */}
          {availableSDRs.length > 0 && (
            <div className="space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Registered Sales Reps
              </label>
              <div className="grid grid-cols-1 gap-1.5 max-h-36 overflow-y-auto">
                {availableSDRs.map((sdr) => {
                  const isSelected =
                    authEmail.toLowerCase() === (sdr.email || sdr.workspace_email || "").toLowerCase();
                  return (
                    <button
                      key={sdr.id}
                      type="button"
                      onClick={() => setAuthEmail(sdr.email || sdr.workspace_email || "")}
                      className={`p-2.5 text-left border rounded-xl text-xs transition-all flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? "border-neutral-900 bg-neutral-900 text-white"
                          : "border-neutral-200 hover:border-neutral-300 bg-neutral-50/60 hover:bg-white text-neutral-800"
                      }`}
                    >
                      <span className="font-semibold">{sdr.name}</span>
                      <span
                        className={`text-[11px] font-mono ${
                          isSelected ? "text-neutral-300" : "text-neutral-500"
                        }`}
                      >
                        {sdr.email}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {authError}
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                SDR Login Email
              </label>
              <input
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="sdr@yourworkspace.com"
                required
                className="w-full px-3.5 py-2.5 text-xs border border-neutral-200 rounded-xl focus:outline-none focus:border-neutral-400 bg-white text-neutral-900 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full pl-3.5 pr-10 py-2.5 text-xs border border-neutral-200 rounded-xl focus:outline-none focus:border-neutral-400 bg-white text-neutral-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 p-1 cursor-pointer transition-colors"
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full py-2.5 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoggingIn ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>{isLoggingIn ? "Verifying Credentials..." : "Sign In to Cockpit"}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // =========================================================================
  // LOGGED-IN SDR COCKPIT (Optimized Header, Balanced Widths & Excellent Spacing)
  // =========================================================================
  return (
    <div className="h-screen w-full flex flex-col overflow-hidden bg-white text-neutral-900 font-sans antialiased">
      {/* Top Header Bar */}
      <header className="h-14 px-5 border-b border-neutral-200 flex items-center justify-between bg-white shrink-0 z-20">
        {/* Left Brand & Navigation Tabs */}
        <div className="flex items-center gap-3.5 shrink-0">
          <div className="flex items-center gap-2 shrink-0 select-none">
            <img
              src="/logo.png"
              alt="Trac Logo"
              className="w-6 h-6 rounded-md object-contain shrink-0"
            />
            <span className="text-sm font-bold tracking-tight text-neutral-950 whitespace-nowrap">
              SDR Cockpit
            </span>
          </div>

          <div className="h-4 w-px bg-neutral-200 shrink-0 hidden sm:block" />

          {/* Clean Segmented Navigation Tabs */}
          <nav className="flex items-center gap-0.5 bg-neutral-100 p-0.5 rounded-xl border border-neutral-200/80 shrink-0">
            {/* Pool */}
            <button
              onClick={() => setActiveTab("pool")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer select-none whitespace-nowrap ${
                activeTab === "pool"
                  ? "bg-white text-neutral-900 font-semibold shadow-xs border border-neutral-200/50"
                  : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/40"
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Pool</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-neutral-200/80 text-neutral-700">
                {poolLeads.length}
              </span>
            </button>

            {/* Follow-Ups */}
            <button
              onClick={() => setActiveTab("followups")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer select-none whitespace-nowrap ${
                activeTab === "followups"
                  ? "bg-white text-neutral-900 font-semibold shadow-xs border border-neutral-200/50"
                  : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/40"
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>Follow-Ups</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-neutral-200/80 text-neutral-700">
                {followUpLeads.length}
              </span>
            </button>

            {/* Calls */}
            <button
              onClick={() => setActiveTab("calls")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer select-none whitespace-nowrap ${
                activeTab === "calls"
                  ? "bg-white text-neutral-900 font-semibold shadow-xs border border-neutral-200/50"
                  : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/40"
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Calls</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                  todayCalls.length > 0
                    ? "bg-emerald-100 text-emerald-800 font-bold"
                    : "bg-neutral-200/80 text-neutral-700"
                }`}
              >
                {todayCalls.length}
              </span>
            </button>

            {/* Emails */}
            <button
              onClick={() => setActiveTab("emails")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer select-none whitespace-nowrap ${
                activeTab === "emails"
                  ? "bg-white text-neutral-900 font-semibold shadow-xs border border-neutral-200/50"
                  : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/40"
              }`}
            >
              <Mail className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Emails</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-neutral-200/80 text-neutral-700">
                {sentEmails.length}
              </span>
            </button>

            {/* Meets */}
            <button
              onClick={() => setActiveTab("meets")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer select-none whitespace-nowrap ${
                activeTab === "meets"
                  ? "bg-white text-neutral-900 font-semibold shadow-xs border border-neutral-200/50"
                  : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/40"
              }`}
            >
              <Video className="w-3.5 h-3.5 text-violet-600 shrink-0" />
              <span>Meets</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                  scheduledMeetings.length > 0
                    ? "bg-violet-100 text-violet-800 font-bold"
                    : "bg-neutral-200/80 text-neutral-700"
                }`}
              >
                {scheduledMeetings.length}
              </span>
            </button>
          </nav>
        </div>

        {/* Right Search, Actions & SDR Account */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Claim Next 50 Leads (Lead Pool only) */}
          {activeTab === "pool" && (
            <button
              onClick={handleClaimNext50}
              disabled={isClaiming || isLoading}
              title="Claim 50 fresh unassigned leads from database"
              className="h-8 inline-flex items-center gap-1.5 px-3 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <PlusCircle className={`w-3.5 h-3.5 ${isClaiming ? "animate-spin" : ""}`} />
              <span>{isClaiming ? "Claiming..." : "Claim 50"}</span>
            </button>
          )}

          {/* Unified Quick Action Dropdown (+ New) */}
          <div className="relative">
            <button
              onClick={() => setIsNewMenuOpen(!isNewMenuOpen)}
              className="h-8 inline-flex items-center gap-1.5 px-2.5 bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 border border-neutral-200/80 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-neutral-600" />
              <span>New</span>
              <ChevronDown
                className={`w-3 h-3 text-neutral-400 transition-transform duration-150 ${
                  isNewMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {isNewMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setIsNewMenuOpen(false)}
                />
                <div className="absolute right-0 top-9 w-56 bg-white border border-neutral-200 rounded-xl shadow-xl z-40 p-1.5 space-y-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
                  <button
                    onClick={() => {
                      setIsNewMenuOpen(false);
                      setIsAdHocEmailOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-xs font-medium text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 rounded-lg transition-colors cursor-pointer group"
                  >
                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 group-hover:bg-blue-100 transition-colors">
                      <Mail className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-neutral-900">Send Email</div>
                      <div className="text-[10px] text-neutral-400">To anyone via Workspace</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setIsNewMenuOpen(false);
                      setIsAdHocSMSOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-xs font-medium text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 rounded-lg transition-colors cursor-pointer group"
                  >
                    <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 group-hover:bg-amber-100 transition-colors">
                      <MessageSquare className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-neutral-900">Quick SMS</div>
                      <div className="text-[10px] text-neutral-400">To any phone number</div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setIsNewMenuOpen(false);
                      setIsScheduleDemoOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-xs font-medium text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 rounded-lg transition-colors cursor-pointer group"
                  >
                    <div className="w-7 h-7 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center shrink-0 group-hover:bg-violet-100 transition-colors">
                      <Video className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-neutral-900">Schedule Demo</div>
                      <div className="text-[10px] text-neutral-400">Google Meet with Kaayf</div>
                    </div>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Search Bar */}
          <div className="relative w-36 sm:w-44 lg:w-52 transition-all">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:bg-white focus:border-neutral-400 transition-colors"
            />
          </div>

          {/* Refresh Button */}
          <button
            onClick={() => loadCockpitData()}
            disabled={isLoading}
            title="Reload data"
            className="h-8 w-8 flex items-center justify-center border border-neutral-200 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-50 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <div className="h-4 w-px bg-neutral-200 shrink-0" />

          {/* SDR Account Profile Pill */}
          <div className="h-8 pl-1.5 pr-2.5 border border-neutral-200 bg-neutral-50/80 rounded-lg flex items-center gap-2 shrink-0">
            <div className="w-5 h-5 rounded-full bg-neutral-900 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
              {userInitials}
            </div>
            <span className="text-xs font-semibold text-neutral-800 max-w-[95px] truncate">
              {currentUser.name}
            </span>
          </div>

          {/* Logout Button */}
          <button
            onClick={handleLogout}
            title="Log Out of SDR Cockpit"
            className="h-8 w-8 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Notice Banner */}
      {statusNotice && (
        <div className="px-5 py-2 bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-700 flex items-center justify-between animate-in fade-in">
          <span>{statusNotice}</span>
          <button
            onClick={() => setStatusNotice(null)}
            className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MAIN VIEW AREA BASED ON ACTIVE TAB */}
      {/* ===================================================================== */}
      <main className="flex-1 overflow-auto bg-white flex flex-col">
        {/* 1. LEAD POOL & FOLLOW-UPS TABS */}
        {(activeTab === "pool" || activeTab === "followups") && (
          <SDRTable
            leads={filteredLeads}
            currentUser={currentUser}
            onSelectLead={setSelectedLead}
            onOpenSMS={setSmsLead}
            onOpenEmail={setEmailLead}
            onCallInitiated={() => {
              if (currentUser?.id) {
                getSDRCallLogs(currentUser.id).then((l) => setCallLogs(l || []));
              }
            }}
            isLoading={isLoading}
            activeTab={activeTab}
          />
        )}

        {/* 2. CALLS TAB ("WHO I CALLED TODAY") */}
        {activeTab === "calls" && (
          <div className="flex-1 flex flex-col p-6 space-y-5 bg-neutral-50/30 overflow-y-auto">
            {/* Header Slab */}
            <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center shadow-inner shrink-0">
                  <PhoneCall className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-neutral-950 flex items-center gap-2">
                    Outbound Call Activity
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      CloudTalk Pre-fill
                    </span>
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Real-time logs of every outbound conversation and dial attempt saved in Firestore.
                  </p>
                </div>
              </div>

              {/* Filter Switcher */}
              <div className="flex items-center gap-2 self-start md:self-auto">
                <div className="flex items-center bg-neutral-100 p-1 rounded-xl border border-neutral-200 text-xs font-medium">
                  <button
                    onClick={() => setCallFilter("today")}
                    className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                      callFilter === "today"
                        ? "bg-white text-neutral-950 font-semibold shadow-xs"
                        : "text-neutral-500 hover:text-neutral-900"
                    }`}
                  >
                    Today ({todayCalls.length})
                  </button>
                  <button
                    onClick={() => setCallFilter("all")}
                    className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                      callFilter === "all"
                        ? "bg-white text-neutral-950 font-semibold shadow-xs"
                        : "text-neutral-500 hover:text-neutral-900"
                    }`}
                  >
                    All Time ({callLogs.length})
                  </button>
                </div>
              </div>
            </div>

            {/* Metric Cards Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="bg-white border border-neutral-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Calls Today
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                    {todayCalls.length}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Phone className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-neutral-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Follow-Ups Scheduled
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                    {callLogs.filter(
                      (c) =>
                        c.outcome?.includes("callback") ||
                        c.outcome === "no_answer_2d" ||
                        c.outcome === "custom"
                    ).length}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-neutral-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Demos Booked
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                    {callLogs.filter((c) => c.outcome === "converted").length}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Calls Table or Empty State Card */}
            {filteredCalls.length === 0 ? (
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-12 text-center shadow-2xs flex flex-col items-center justify-center max-w-lg mx-auto mt-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200/60 flex items-center justify-center mb-4 shadow-xs">
                  <PhoneCall className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-neutral-900">
                  {callFilter === "today"
                    ? "No calls logged yet today"
                    : "No call logs recorded"}
                </h3>
                <p className="text-xs text-neutral-500 max-w-sm mt-1.5 leading-relaxed">
                  Every outbound dial clicked in your Lead Pool or Prospect Briefings triggers CloudTalk and automatically logs your interactions here.
                </p>
                <div className="mt-6 flex items-center gap-3">
                  <button
                    onClick={() => setActiveTab("pool")}
                    className="px-4 py-2 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-xl transition cursor-pointer shadow-xs flex items-center gap-2"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Go to Lead Pool</span>
                  </button>
                  {callFilter === "today" && callLogs.length > 0 && (
                    <button
                      onClick={() => setCallFilter("all")}
                      className="px-4 py-2 border border-neutral-200 hover:bg-neutral-50 text-neutral-700 text-xs font-semibold rounded-xl transition cursor-pointer"
                    >
                      View All Time ({callLogs.length})
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white border border-neutral-200/80 rounded-2xl overflow-hidden shadow-2xs">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-neutral-50/90 border-b border-neutral-200 text-neutral-500 uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3.5 px-4 w-10 text-neutral-400 font-mono">#</th>
                      <th className="py-3.5 px-4">Contact</th>
                      <th className="py-3.5 px-4">Company</th>
                      <th className="py-3.5 px-4">Phone</th>
                      <th className="py-3.5 px-4">Outcome</th>
                      <th className="py-3.5 px-4">Notes</th>
                      <th className="py-3.5 px-4">Timestamp</th>
                      <th className="py-3.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredCalls.map((call, idx) => {
                      const callDate = new Date(call.called_at);
                      const isToday = callDate.toDateString() === new Date().toDateString();
                      return (
                        <tr key={call.id || idx} className="hover:bg-neutral-50/60 transition-colors">
                          <td className="py-3.5 px-4 text-neutral-400 font-mono select-none">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-neutral-900">
                            {call.contact_name || "Direct Contact"}
                          </td>
                          <td className="py-3.5 px-4 text-neutral-700">
                            {call.company_name || "—"}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-neutral-800">
                            {call.phone}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                call.outcome === "converted"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : call.outcome?.includes("callback")
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : call.outcome === "not_interested_30d"
                                  ? "bg-neutral-100 text-neutral-600 border-neutral-200"
                                  : call.outcome === "no_answer_2d"
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : "bg-neutral-50 text-neutral-700 border-neutral-200"
                              }`}
                            >
                              {call.outcome || "Dialed"}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-neutral-600 max-w-xs truncate" title={call.notes}>
                            {call.notes || "—"}
                          </td>
                          <td className="py-3.5 px-4 text-neutral-500 font-mono text-[11px] whitespace-nowrap">
                            {isToday
                              ? `Today at ${callDate.toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}`
                              : callDate.toLocaleString([], {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                })}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              onClick={() => handleRedial(call)}
                              disabled={redialingId === call.id}
                              title="Redial via CloudTalk"
                              className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <PhoneCall className="w-3 h-3 text-emerald-600" />
                              <span>{redialingId === call.id ? "Dialing..." : "Redial"}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 3. EMAILS TAB */}
        {activeTab === "emails" && (
          <div className="flex-1 flex flex-col p-6 space-y-5 bg-neutral-50/30 overflow-y-auto">
            {/* Header Slab */}
            <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/80 flex items-center justify-center shadow-inner shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-neutral-950 flex items-center gap-2">
                    Sent Outbound Emails
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      Google Workspace
                    </span>
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Sent directly from <strong className="text-neutral-800 font-mono">{currentUser.workspace_email || currentUser.email}</strong> via Gmail REST API.
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsAdHocEmailOpen(true)}
                className="px-4 py-2 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-xl transition inline-flex items-center gap-2 cursor-pointer shadow-xs self-start md:self-auto"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>+ Compose Email</span>
              </button>
            </div>

            {/* Metric Cards Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="bg-white border border-neutral-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Total Sent Emails
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                    {sentEmails.length}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Mail className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-neutral-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Accounts Reached
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                    {new Set(sentEmails.map((e) => e.company_name || e.to_email)).size}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-neutral-100 text-neutral-600 flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-neutral-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Delivery Status
                  </span>
                  <div className="text-sm font-bold text-emerald-700 mt-2 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Connected (DWD Active)</span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Emails Table or Empty State Card */}
            {filteredEmails.length === 0 ? (
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-12 text-center shadow-2xs flex flex-col items-center justify-center max-w-lg mx-auto mt-4">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 border border-blue-200/60 flex items-center justify-center mb-4 shadow-xs">
                  <Mail className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-neutral-900">No outbound emails logged yet</h3>
                <p className="text-xs text-neutral-500 max-w-sm mt-1.5 leading-relaxed">
                  Send personalized cold outreach or follow-ups to any prospect directly from your verified Google Workspace account.
                </p>
                <div className="mt-6">
                  <button
                    onClick={() => setIsAdHocEmailOpen(true)}
                    className="px-4 py-2 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-xl transition cursor-pointer shadow-xs inline-flex items-center gap-2"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>+ Compose First Email</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-neutral-200/80 rounded-2xl overflow-hidden shadow-2xs">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-neutral-50/90 border-b border-neutral-200 text-neutral-500 uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3.5 px-4 w-10 text-neutral-400 font-mono">#</th>
                      <th className="py-3.5 px-4">Recipient</th>
                      <th className="py-3.5 px-4">Company</th>
                      <th className="py-3.5 px-4">Subject & Message</th>
                      <th className="py-3.5 px-4">Sent At</th>
                      <th className="py-3.5 px-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredEmails.map((msg, idx) => {
                      const sentDate = new Date(msg.sent_at);
                      return (
                        <tr key={msg.id || idx} className="hover:bg-neutral-50/60 transition-colors">
                          <td className="py-3.5 px-4 text-neutral-400 font-mono select-none">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-neutral-900">
                              {msg.contact_name || "Direct Recipient"}
                            </div>
                            <div className="text-[11px] font-mono text-neutral-500">
                              {msg.to_email}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-neutral-700">
                            {msg.company_name || "—"}
                          </td>
                          <td className="py-3.5 px-4 max-w-md">
                            <div className="font-medium text-neutral-900 truncate">
                              {msg.subject}
                            </div>
                            <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                              {msg.body}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-neutral-500 font-mono text-[11px] whitespace-nowrap">
                            {sentDate.toLocaleString([], {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Check className="w-3 h-3" />
                              <span>{msg.status || "Delivered"}</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 4. MEETS TAB (GOOGLE MEET DEMOS HOSTED BY KAAYF KHAN) */}
        {activeTab === "meets" && (
          <div className="flex-1 flex flex-col p-6 space-y-5 bg-neutral-50/30 overflow-y-auto">
            {/* Header Slab */}
            <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-700 border border-violet-200/80 flex items-center justify-center shadow-inner shrink-0">
                  <Video className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-neutral-950 flex items-center gap-2">
                    Customer Demos (Google Meet)
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200">
                      Host: Kaayf Khan
                    </span>
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Automatic Google Calendar invites & Google Meet rooms with <strong className="text-neutral-800">kaayf@heytracai.com</strong> as meeting host.
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsScheduleDemoOpen(true)}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-xl transition inline-flex items-center gap-2 cursor-pointer shadow-xs self-start md:self-auto"
              >
                <Video className="w-3.5 h-3.5" />
                <span>+ Schedule Demo</span>
              </button>
            </div>

            {/* Host Banner */}
            <div className="bg-violet-900/5 border border-violet-200/80 rounded-xl p-3.5 flex items-start gap-3">
              <Sparkles className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed text-violet-950">
                <span className="font-semibold">Automated Closer Coordination:</span> When an SDR schedules a demo, a Google Calendar event is instantly booked under Kaayf Khan&apos;s calendar with an active Google Meet room. Invitations are dispatched to both the customer and the SDR.
              </div>
            </div>

            {/* Metric Cards Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="bg-white border border-neutral-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Scheduled Demos
                  </span>
                  <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                    {scheduledMeetings.length}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center">
                  <Video className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-neutral-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Closer / Host
                  </span>
                  <div className="text-sm font-bold text-neutral-900 mt-2">
                    Kaayf Khan
                  </div>
                  <div className="text-[10px] text-neutral-500 font-mono">
                    kaayf@heytracai.com
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-neutral-100 text-neutral-600 flex items-center justify-center">
                  <User className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-neutral-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Meeting Platform
                  </span>
                  <div className="text-sm font-bold text-neutral-900 mt-2 flex items-center gap-1.5">
                    <Video className="w-3.5 h-3.5 text-violet-600" />
                    <span>Google Meet</span>
                  </div>
                  <div className="text-[10px] text-neutral-500">
                    HD video & automated room creation
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Meetings Table or Empty State Card */}
            {filteredMeetings.length === 0 ? (
              <div className="bg-white border border-neutral-200/80 rounded-2xl p-12 text-center shadow-2xs flex flex-col items-center justify-center max-w-lg mx-auto mt-4">
                <div className="w-14 h-14 rounded-2xl bg-violet-50 text-violet-600 border border-violet-200/60 flex items-center justify-center mb-4 shadow-xs">
                  <Video className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-neutral-900">No scheduled demos yet</h3>
                <p className="text-xs text-neutral-500 max-w-sm mt-1.5 leading-relaxed">
                  Book high-impact product demos directly with prospects. Google Calendar invites and Google Meet links will be generated automatically.
                </p>
                <div className="mt-6">
                  <button
                    onClick={() => setIsScheduleDemoOpen(true)}
                    className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer shadow-xs inline-flex items-center gap-2"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>+ Schedule Customer Demo</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-neutral-200/80 rounded-2xl overflow-hidden shadow-2xs">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-neutral-50/90 border-b border-neutral-200 text-neutral-500 uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3.5 px-4 w-10 text-neutral-400 font-mono">#</th>
                      <th className="py-3.5 px-4">Customer / Prospect</th>
                      <th className="py-3.5 px-4">Company</th>
                      <th className="py-3.5 px-4">Meeting Details</th>
                      <th className="py-3.5 px-4">Scheduled Time</th>
                      <th className="py-3.5 px-4">Host</th>
                      <th className="py-3.5 px-4 text-right">Meet Link & Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredMeetings.map((meet, idx) => {
                      const meetDate = new Date(meet.start_time);
                      return (
                        <tr key={meet.id || idx} className="hover:bg-neutral-50/60 transition-colors">
                          <td className="py-3.5 px-4 text-neutral-400 font-mono select-none">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-neutral-900">
                              {meet.contact_name || "Prospect"}
                            </div>
                            <div className="text-[11px] font-mono text-neutral-500">
                              {meet.lead_email}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-neutral-700">
                            {meet.company_name || "—"}
                          </td>
                          <td className="py-3.5 px-4 max-w-xs">
                            <div className="font-medium text-neutral-900 truncate">
                              {meet.title}
                            </div>
                            <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                              {meet.duration_minutes || 30} mins • {meet.description || "Intro demo"}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-neutral-800 whitespace-nowrap">
                            {meetDate.toLocaleString([], {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </td>
                          <td className="py-3.5 px-4 text-neutral-600">
                            <span className="font-medium text-neutral-900">Kaayf Khan</span>
                            <div className="text-[10px] text-neutral-400 font-mono">
                              kaayf@heytracai.com
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {meet.meet_url ? (
                              <div className="inline-flex items-center gap-1.5 justify-end">
                                <button
                                  onClick={() => handleCopyMeetLink(meet.meet_url, meet.id)}
                                  title="Copy Google Meet URL"
                                  className="p-1.5 border border-neutral-200 hover:border-neutral-300 text-neutral-600 hover:text-neutral-900 rounded-lg transition cursor-pointer"
                                >
                                  {copiedMeetId === meet.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <a
                                  href={meet.meet_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 text-white inline-flex items-center gap-1 transition"
                                >
                                  <Video className="w-3 h-3" />
                                  <span>Join</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              </div>
                            ) : (
                              <span className="text-neutral-400 font-mono text-[11px]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Super-Wide Call / Research / Notes Modal */}
      <SDRModal
        lead={selectedLead}
        currentUser={currentUser}
        isOpen={!!selectedLead}
        onClose={() => setSelectedLead(null)}
        onOpenSMS={setSmsLead}
        onOpenEmail={setEmailLead}
        onCallCompleted={handleLeadUpdated}
      />

      {/* Dedicated Outbound Email Modal for Assigned Leads */}
      <SDREmailModal
        lead={emailLead}
        currentUser={currentUser}
        isOpen={!!emailLead}
        onClose={() => setEmailLead(null)}
        onSent={() => {
          if (emailLead) {
            handleLeadUpdated({
              ...emailLead,
              last_contacted_at: new Date().toISOString(),
            });
          }
          if (currentUser?.id) {
            getSDRSentEmails(currentUser.id).then((m) => setSentEmails(m || []));
          }
        }}
      />

      {/* Dedicated Outbound SMS Modal for Assigned Leads */}
      <SDRSMSModal
        lead={smsLead}
        currentUser={currentUser}
        isOpen={!!smsLead}
        onClose={() => setSmsLead(null)}
      />

      {/* Ad-Hoc Dedicated Email Modal ("Send Email to Anyone") */}
      <SDRAdHocEmailModal
        sdrUser={currentUser}
        isOpen={isAdHocEmailOpen}
        onClose={() => setIsAdHocEmailOpen(false)}
        onSuccess={() => {
          loadCockpitData();
        }}
      />

      {/* Ad-Hoc Dedicated SMS Modal ("Send SMS to Anyone") */}
      <SDRAdHocSMSModal
        sdrUser={currentUser}
        isOpen={isAdHocSMSOpen}
        onClose={() => setIsAdHocSMSOpen(false)}
        onSuccess={() => {
          loadCockpitData();
        }}
      />

      {/* Ad-Hoc Google Meet Demo Modal ("Book Demo with Kaayf Khan") */}
      <SDRScheduleMeetingModal
        lead={null}
        sdrUser={currentUser}
        isOpen={isScheduleDemoOpen}
        onClose={() => setIsScheduleDemoOpen(false)}
        onMeetingScheduled={() => {
          loadCockpitData();
        }}
      />
    </div>
  );
}
