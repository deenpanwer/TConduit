"use client";

import React, { useState, useEffect } from "react";
import {
  ShieldAlert,
  Fingerprint,
  Loader2,
  Zap,
  Users,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertTriangle,
  Mail,
  Lock,
  Key,
  ExternalLink,
  RefreshCw,
  Send,
  ArrowLeft,
  X,
} from "lucide-react";
import Link from "next/link";
import { toast, Toaster } from "sonner";
import {
  getFullSDRList,
  createOrUpdateSDR,
  deleteSDR,
  testSDRWorkspaceSMTP,
} from "@/app/(app)/sdr/actions";

// SHA-256 Hash of internal dashboard password
const AUTH_HASH = "a42f3ed947bf56fd88344ff797856507cebd631d73496c16a8be54c6036165b6";

interface SDRRecord {
  id: string;
  name: string;
  email: string;
  workspace_email: string;
  password: string;
  has_app_password: boolean;
  role: string;
  active: boolean;
  updated_at?: string;
}

export default function SDRManagementPage() {
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [passInput, setPassInput] = useState("");
  const [isCheckingAuth, setIsCheckingAuth] = useState(false);

  // SDR State
  const [sdrs, setSdrs] = useState<SDRRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [testingSmtpId, setTestingSmtpId] = useState<string | null>(null);

  // Form State (New Provisioning)
  const [formData, setFormData] = useState({
    id: "",
    name: "",
    email: "",
    password: "",
    workspace_email: "",
    app_password: "",
    role: "sdr",
    active: true,
  });

  // Edit Modal State
  const [editingSDR, setEditingSDR] = useState<SDRRecord | null>(null);
  const [editFormData, setEditFormData] = useState({
    id: "",
    name: "",
    email: "",
    password: "",
    workspace_email: "",
    role: "sdr",
    active: true,
  });
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Check session storage on mount
  useEffect(() => {
    try {
      const savedAuth = sessionStorage.getItem("tconduit_internal_auth");
      if (savedAuth === "true") {
        setIsAuthorized(true);
      }
    } catch {}
  }, []);

  const checkPassword = async () => {
    setIsCheckingAuth(true);
    try {
      const msgUint8 = new TextEncoder().encode(passInput.trim().toLowerCase());
      const hashBuffer = await crypto.subtle.digest("SHA-256", msgUint8);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hashHex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");

      if (hashHex === AUTH_HASH) {
        setIsAuthorized(true);
        try {
          sessionStorage.setItem("tconduit_internal_auth", "true");
        } catch {}
        toast.success("Access Granted. Welcome to SDR Directory Management.");
      } else {
        toast.error("Invalid Security Key.");
        setPassInput("");
      }
    } catch (err) {
      toast.error("Security verification error.");
    } finally {
      setIsCheckingAuth(false);
    }
  };

  const loadSDRs = async () => {
    setIsLoading(true);
    try {
      const list = await getFullSDRList();
      setSdrs(list || []);
    } catch (err: any) {
      toast.error("Failed to load SDR list from Firestore.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthorized) {
      loadSDRs();
    }
  }, [isAuthorized]);

  // Handle Form Change
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (type === "checkbox") {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData((prev) => ({ ...prev, [name]: checked }));
    } else {
      setFormData((prev) => {
        const next = { ...prev, [name]: value };
        // Auto-generate SDR ID if name changes and not in editing mode
        if (name === "name" && !prev.id) {
          next.id = `sdr_${value.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
        }
        // Auto-sync workspace_email if empty
        if (name === "email" && !prev.workspace_email) {
          next.workspace_email = value;
        }
        return next;
      });
    }
  };

  const handleEditClick = (sdr: SDRRecord) => {
    setEditingSDR(sdr);
    setEditFormData({
      id: sdr.id,
      name: sdr.name,
      email: sdr.email,
      password: sdr.password || "",
      workspace_email: sdr.workspace_email || sdr.email,
      role: sdr.role || "sdr",
      active: sdr.active ?? true,
    });
  };

  const handleEditChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (type === "checkbox") {
      const checked = (e.target as HTMLInputElement).checked;
      setEditFormData((prev) => ({ ...prev, [name]: checked }));
    } else {
      setEditFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFormData.name.trim() || !editFormData.email.trim()) {
      toast.error("Name and Login Email are required.");
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await createOrUpdateSDR({
        id: editFormData.id,
        name: editFormData.name.trim(),
        email: editFormData.email.trim(),
        password: editFormData.password.trim(),
        workspace_email: editFormData.workspace_email.trim() || editFormData.email.trim(),
        role: editFormData.role,
        active: editFormData.active,
      });

      if (res.success) {
        toast.success(`SDR '${res.id}' updated successfully!`);
        setEditingSDR(null);
        loadSDRs();
      } else {
        toast.error(res.error || "Failed to update SDR.");
      }
    } catch (err: any) {
      toast.error(err?.message || "An unexpected error occurred.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim() || !formData.password.trim()) {
      toast.error("Name, Login Email, and Login Password are required.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await createOrUpdateSDR({
        id: formData.id.trim() || undefined,
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password.trim(),
        workspace_email: formData.workspace_email.trim() || formData.email.trim(),
        app_password: formData.app_password.trim() || undefined,
        role: formData.role,
        active: formData.active,
      });

      if (res.success) {
        toast.success(`SDR '${res.id}' provisioned in Firestore (/sdrs/${res.id})!`);
        setFormData({
          id: "",
          name: "",
          email: "",
          password: "",
          workspace_email: "",
          app_password: "",
          role: "sdr",
          active: true,
        });
        loadSDRs();
      } else {
        toast.error(res.error || "Failed to save SDR.");
      }
    } catch (err: any) {
      toast.error(err?.message || "An unexpected error occurred.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteClick = async (sdrId: string) => {
    if (!confirm(`Are you sure you want to delete SDR '${sdrId}' from Firestore?`)) {
      return;
    }

    try {
      const res = await deleteSDR(sdrId);
      if (res.success) {
        toast.success(`SDR '${sdrId}' deleted.`);
        setSdrs((prev) => prev.filter((s) => s.id !== sdrId));
      } else {
        toast.error(res.error || "Failed to delete.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Delete error.");
    }
  };

  const handleTestSmtp = async (sdrId: string) => {
    setTestingSmtpId(sdrId);
    try {
      const res = await testSDRWorkspaceSMTP(sdrId);
      if (res.success) {
        toast.success("Google Workspace SMTP verified! Google App Password is valid.");
      } else {
        toast.error(`SMTP Verification Failed: ${res.error}`);
      }
    } catch (err: any) {
      toast.error(`Error: ${err?.message}`);
    } finally {
      setTestingSmtpId(null);
    }
  };

  // Auth Guard Screen
  if (!isAuthorized) {
    return (
      <div className="fixed inset-0 z-50 bg-black flex items-center justify-center p-6 text-white">
        <Toaster position="top-center" richColors />
        <div className="max-w-md w-full space-y-10">
          <div className="text-center space-y-3">
            <div className="w-16 h-16 rounded-2xl bg-white/10 border-2 border-white/20 flex items-center justify-center mx-auto mb-4">
              <ShieldAlert className="w-8 h-8 text-emerald-400" />
            </div>
            <h1 className="text-2xl font-black uppercase tracking-tight">
              SDR Directory Gate
            </h1>
            <p className="text-xs text-white/60 uppercase tracking-[0.3em]">
              Level 4 Clearance Required
            </p>
          </div>

          <div className="space-y-4">
            <div className="relative">
              <Fingerprint
                className="absolute left-4 top-1/2 -translate-y-1/2 text-white/50"
                size={20}
              />
              <input
                type="password"
                placeholder="INPUT 8-WORD SECURITY PHRASE..."
                autoFocus
                value={passInput}
                onChange={(e) => setPassInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && checkPassword()}
                className="w-full h-14 pl-12 pr-4 rounded-xl border border-white/20 bg-white/10 text-emerald-400 placeholder:text-white/40 focus:outline-none focus:border-emerald-500 font-mono text-sm tracking-wider uppercase"
              />
            </div>

            <button
              onClick={checkPassword}
              disabled={isCheckingAuth || passInput.length < 5}
              className="w-full h-12 rounded-xl bg-white hover:bg-emerald-500 text-black hover:text-white transition-all font-bold uppercase text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isCheckingAuth ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <>
                  <Zap size={16} />
                  Authenticate
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans antialiased p-6 sm:p-10">
      <Toaster position="top-center" richColors />

      <div className="max-w-5xl mx-auto space-y-8">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <Link
                href="/sdr"
                className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-600 transition-colors"
                title="Go to SDR Cockpit"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <h1 className="text-xl font-bold tracking-tight text-neutral-950">
                SDR Identity & Workspace Provisioning
              </h1>
              <span className="text-[11px] font-mono font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200">
                Firestore: /sdrs
              </span>
            </div>
            <p className="text-xs text-neutral-500">
              Manage outbound SDR credentials, Google Workspace App Passwords, and communication logs.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadSDRs}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-neutral-200 hover:border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold rounded-lg transition-colors cursor-pointer text-neutral-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <Link
              href="/sdr"
              className="px-3.5 py-1.5 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
            >
              Open SDR Cockpit
            </Link>
          </div>
        </div>

        {/* Provisioning Form Card */}
        <div className="bg-white border border-neutral-200 rounded-xl p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-700 border border-neutral-200">
                <Users className="w-3.5 h-3.5" />
              </div>
              <h2 className="text-sm font-bold text-neutral-900">
                Provision New SDR
              </h2>
            </div>
          </div>

          {/* Domain-Wide Delegation Info Card */}
          <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-start gap-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950 space-y-0.5">
              <p className="font-bold">Google Workspace Domain-Wide Delegation Active</p>
              <p className="text-emerald-800">
                Emails are sent directly through the official Gmail REST API, and customer demos are scheduled on Kaayf's calendar with Google Meet.
                <strong> No Google App Passwords or 2FA setup are required for SDRs.</strong> Simply ensure the <em>Google Workspace Sender Email</em> matches their account in Google Workspace.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Full Name */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Representative Name *
                </label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="e.g. Jacob Miller"
                  required
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-white text-neutral-900"
                />
              </div>

              {/* SDR ID (Slug) */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  SDR Identifier / Username (/sdrs/{formData.id || "{sdrId}"}) *
                </label>
                <input
                  type="text"
                  name="id"
                  value={formData.id}
                  onChange={handleChange}
                  placeholder="e.g. jacob or sdr_jacob"
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-neutral-50 font-mono text-neutral-800"
                />
              </div>

              {/* Login Email */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  SDR Cockpit Login Email *
                </label>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="jacob.miller@trytracai.com"
                  required
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-white text-neutral-900 font-mono"
                />
              </div>

              {/* Login Password */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  SDR Cockpit Login Password *
                </label>
                <input
                  type="text"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Enter login password"
                  required
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-white text-neutral-900 font-mono"
                />
              </div>

              {/* Google Workspace Email */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Google Workspace Sender Email *
                  <span className="text-[10px] text-emerald-700 font-normal ml-1">
                    (Must match active Google Workspace user)
                  </span>
                </label>
                <input
                  type="email"
                  name="workspace_email"
                  value={formData.workspace_email}
                  onChange={handleChange}
                  placeholder="e.g. jacob.miller@trytracai.com"
                  required
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-white text-neutral-900 font-mono"
                />
              </div>

              {/* Google Workspace App Password (Optional) */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  App Password <span className="text-[10px] text-neutral-400 font-normal">(Optional Legacy Fallback)</span>
                </label>
                <input
                  type="password"
                  name="app_password"
                  value={formData.app_password}
                  onChange={handleChange}
                  placeholder="Leave empty (Domain-Wide Delegation is active)"
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-neutral-50 text-neutral-500 font-mono text-[11px]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-neutral-100">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  name="active"
                  checked={formData.active}
                  onChange={handleChange}
                  className="rounded border-neutral-300 text-neutral-900 focus:ring-0"
                />
                <span className="text-xs font-medium text-neutral-700">Active Rep</span>
              </label>

              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Create & Provision SDR</span>
              </button>
            </div>
          </form>
        </div>

        {/* Existing SDR Directory Table */}
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between bg-neutral-50/50">
            <div>
              <h3 className="text-sm font-bold text-neutral-900">
                Registered SDRs ({sdrs.length})
              </h3>
              <p className="text-xs text-neutral-500">
                Stored in Cloud Firestore collection <code className="font-mono text-neutral-700">/sdrs</code>
              </p>
            </div>
          </div>

          {isLoading ? (
            <div className="p-12 text-center text-xs text-neutral-400">
              Loading SDR directory...
            </div>
          ) : sdrs.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-semibold text-neutral-700">
                No SDRs found in Firestore
              </p>
              <p className="text-xs text-neutral-400">
                Use the form above to provision your first SDR. Firestore will automatically create the top-level <code className="font-mono">/sdrs</code> collection.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  <tr>
                    <th className="py-3 px-6">SDR ID / Name</th>
                    <th className="py-3 px-6">Login Email</th>
                    <th className="py-3 px-6">Workspace Email</th>
                    <th className="py-3 px-6">Workspace Integration</th>
                    <th className="py-3 px-6">Status</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {sdrs.map((sdr) => (
                    <tr key={sdr.id} className="hover:bg-neutral-50/80 transition-colors">
                      {/* Name & ID */}
                      <td className="py-3.5 px-6">
                        <div className="font-bold text-neutral-900">{sdr.name}</div>
                        <div className="text-[11px] font-mono text-neutral-400">{sdr.id}</div>
                      </td>

                      {/* Login Email */}
                      <td className="py-3.5 px-6 font-mono text-neutral-700">
                        {sdr.email}
                      </td>

                      {/* Workspace Email */}
                      <td className="py-3.5 px-6 font-mono text-neutral-700">
                        {sdr.workspace_email || sdr.email}
                      </td>

                      {/* Workspace Integration Status */}
                      <td className="py-3.5 px-6">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>Delegated (Gmail API)</span>
                        </span>
                      </td>

                      {/* Active Status */}
                      <td className="py-3.5 px-6">
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                            sdr.active
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : "bg-neutral-100 text-neutral-500 border-neutral-200"
                          }`}
                        >
                          {sdr.active ? "Active" : "Inactive"}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          {/* Test Workspace */}
                          <button
                            onClick={() => handleTestSmtp(sdr.id)}
                            disabled={testingSmtpId === sdr.id}
                            title="Verify Domain-Wide Delegation for this SDR"
                            className="px-2.5 py-1 text-xs border border-neutral-200 hover:border-neutral-300 text-neutral-700 hover:text-neutral-900 bg-white hover:bg-neutral-50 rounded font-medium transition-colors inline-flex items-center gap-1"
                          >
                            <Send className={`w-3 h-3 ${testingSmtpId === sdr.id ? "animate-spin" : ""}`} />
                            <span>{testingSmtpId === sdr.id ? "Verifying..." : "Verify Access"}</span>
                          </button>

                          {/* Edit */}
                          <button
                            onClick={() => handleEditClick(sdr)}
                            title="Edit SDR"
                            className="p-1 text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 rounded transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete */}
                          <button
                            onClick={() => handleDeleteClick(sdr.id)}
                            title="Delete SDR"
                            className="p-1 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Security & Firestore Architecture Guide */}
        <div className="p-4 bg-neutral-100/70 border border-neutral-200 rounded-xl text-xs text-neutral-600 space-y-2">
          <div className="font-bold text-neutral-900 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-neutral-700" />
            <span>How Firestore Works with This System</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-neutral-600 leading-relaxed">
            <li>
              <strong>Top-Level Collection:</strong> When you click <em>"Create & Provision SDR"</em>, Firestore automatically creates the top-level <code className="font-mono text-neutral-800">/sdrs</code> collection and adds the document.
            </li>
            <li>
              <strong>Audit Subcollections:</strong> When an SDR sends an email or SMS from the Cockpit, Firestore automatically creates the nested subcollections <code className="font-mono text-neutral-800">/sdrs/{`{sdrId}`}/sent_emails</code> and <code className="font-mono text-neutral-800">/sdrs/{`{sdrId}`}/sent_sms</code>.
            </li>
            <li>
              <strong>Security Rules:</strong> Direct client-side access to <code className="font-mono text-neutral-800">/sdrs</code> is blocked. All reads, authentication, and writes happen via secure server actions powered by the Firebase Admin SDK.
            </li>
          </ul>
        </div>
      </div>

      {/* Edit SDR Modal Dialog */}
      {editingSDR && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between bg-neutral-50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-neutral-900 text-white flex items-center justify-center">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-neutral-900">
                    Edit SDR: {editingSDR.name}
                  </h2>
                  <p className="text-[11px] font-mono text-neutral-500">
                    Firestore ID: /sdrs/{editingSDR.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingSDR(null)}
                className="text-neutral-400 hover:text-neutral-700 p-1.5 rounded-lg hover:bg-neutral-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 overflow-y-auto space-y-4">
              <div className="space-y-3">
                {/* Full Name */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Representative Name *
                  </label>
                  <input
                    type="text"
                    name="name"
                    value={editFormData.name}
                    onChange={handleEditChange}
                    required
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-white text-neutral-900"
                  />
                </div>

                {/* SDR Identifier (Disabled in Edit) */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    SDR Identifier (/sdrs/{editFormData.id})
                  </label>
                  <input
                    type="text"
                    value={editFormData.id}
                    disabled
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg bg-neutral-100 font-mono text-neutral-500 cursor-not-allowed"
                  />
                </div>

                {/* Login Email */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Cockpit Login Email *
                  </label>
                  <input
                    type="email"
                    name="email"
                    value={editFormData.email}
                    onChange={handleEditChange}
                    required
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-white text-neutral-900 font-mono"
                  />
                </div>

                {/* Login Password */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Cockpit Login Password *
                  </label>
                  <input
                    type="text"
                    name="password"
                    value={editFormData.password}
                    onChange={handleEditChange}
                    required
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-white text-neutral-900 font-mono"
                  />
                </div>

                {/* Workspace Sender Email */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Google Workspace Sender Email *
                  </label>
                  <input
                    type="email"
                    name="workspace_email"
                    value={editFormData.workspace_email}
                    onChange={handleEditChange}
                    required
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-white text-neutral-900 font-mono"
                  />
                </div>

                {/* Active Checkbox */}
                <div className="pt-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      name="active"
                      checked={editFormData.active}
                      onChange={handleEditChange}
                      className="rounded border-neutral-300 text-neutral-900 focus:ring-0"
                    />
                    <span className="text-xs font-medium text-neutral-700">Active Representative</span>
                  </label>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-4 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setEditingSDR(null)}
                  disabled={isSavingEdit}
                  className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 border border-neutral-200 rounded-lg hover:bg-neutral-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-4 py-2 text-xs font-semibold bg-neutral-900 hover:bg-black text-white rounded-lg shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSavingEdit ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save Changes"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
