"use client";

import React, { useState, useEffect } from "react";
import { X, Send, Mail, Clock, AlertCircle, Check } from "lucide-react";
import { SDRLead, SDRUser, SDREmailMessage } from "./types";
import { sendLeadEmail, getLeadCommunications, updateLeadEmail } from "@/app/(app)/sdr/actions";

interface SDREmailModalProps {
  lead: SDRLead | null;
  currentUser: SDRUser | null;
  isOpen: boolean;
  onClose: () => void;
  onSent?: (email: SDREmailMessage) => void;
  onLeadUpdated?: (lead: SDRLead) => void;
}

export function SDREmailModal({
  lead,
  currentUser,
  isOpen,
  onClose,
  onSent,
  onLeadUpdated,
}: SDREmailModalProps) {
  const [recipientEmail, setRecipientEmail] = useState("");
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [emailSavedFeedback, setEmailSavedFeedback] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sentHistory, setSentHistory] = useState<SDREmailMessage[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Generate default email template when lead changes
  useEffect(() => {
    if (!isOpen || !lead) {
      setRecipientEmail("");
      setEmailSavedFeedback(false);
      setSubject("");
      setBody("");
      setSentHistory([]);
      setStatusMessage(null);
      return;
    }

    setRecipientEmail(lead.email || "");
    setEmailSavedFeedback(false);

    const firstName = lead.firstName || "there";
    const company = lead.companyName || "your team";

    setSubject(`Quick question regarding ${company}`);
    setBody(
      `Hi ${firstName},\n\n` +
      `I noticed your work leading ${company}. We help companies in your industry get real-time visibility into staff active hours and protect proprietary company files and quotes from USB leaks.\n\n` +
      `Just curious—do you currently have a way to see what staff are working on across shifts, or is it mostly manual updates?\n\n` +
      `Best regards,\n` +
      `${currentUser?.name || "Sales Team"}`
    );

    // Fetch past emails from Firestore
    if (currentUser?.id && lead.id) {
      setIsLoadingHistory(true);
      getLeadCommunications(currentUser.id, lead.id)
        .then((comms) => {
          setSentHistory(comms.emails || []);
        })
        .catch((err) => {
          console.warn("Failed to load email history:", err);
        })
        .finally(() => {
          setIsLoadingHistory(false);
        });
    } else {
      setIsLoadingHistory(false);
    }
  }, [isOpen, lead, currentUser]);

  if (!isOpen || !lead) return null;

  const handleSaveEmailOnly = async () => {
    const trimmed = recipientEmail.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setStatusMessage({
        text: "Please enter a valid email address.",
        type: "error",
      });
      return;
    }
    setIsSavingEmail(true);
    try {
      const res = await updateLeadEmail(lead.id, trimmed);
      if (res.success) {
        setEmailSavedFeedback(true);
        setTimeout(() => setEmailSavedFeedback(false), 3000);
        const updatedLead: SDRLead = { ...lead, email: trimmed };
        onLeadUpdated?.(updatedLead);
        setStatusMessage({
          text: `Contact email updated to ${trimmed} on lead record.`,
          type: "success",
        });
      } else {
        setStatusMessage({
          text: res.error || "Failed to update contact email.",
          type: "error",
        });
      }
    } catch (err: any) {
      setStatusMessage({
        text: err?.message || "Error saving email.",
        type: "error",
      });
    } finally {
      setIsSavingEmail(false);
    }
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.id) {
      setStatusMessage({
        text: "You must be logged in as an SDR to send emails.",
        type: "error",
      });
      return;
    }

    const trimmedEmail = recipientEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setStatusMessage({
        text: "Please enter a valid recipient email address.",
        type: "error",
      });
      return;
    }

    if (!subject.trim() || !body.trim()) {
      setStatusMessage({
        text: "Please provide both a subject and an email body.",
        type: "error",
      });
      return;
    }

    setIsSending(true);
    setStatusMessage(null);

    try {
      const res = await sendLeadEmail({
        sdrId: currentUser.id,
        leadId: lead.id,
        toEmail: trimmedEmail,
        subject: subject.trim(),
        body: body.trim(),
        companyName: lead.companyName,
        contactName: lead.fullName,
      });

      if (res.success && res.message) {
        setStatusMessage({
          text: `Email successfully sent via ${currentUser.workspace_email || currentUser.email}!`,
          type: "success",
        });
        setSentHistory((prev) => [res.message!, ...prev]);
        const updatedLead: SDRLead = {
          ...lead,
          email: trimmedEmail,
          last_contacted_at: new Date().toISOString(),
        };
        onLeadUpdated?.(updatedLead);
        onSent?.(res.message);
        setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        setStatusMessage({
          text: res.error || "Failed to dispatch email. Please check your Google App Password.",
          type: "error",
        });
      }
    } catch (err: any) {
      setStatusMessage({
        text: err?.message || "An unexpected error occurred sending email.",
        type: "error",
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-2xl bg-white border border-neutral-200 rounded-xl shadow-2xl flex flex-col overflow-hidden text-neutral-900 max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-neutral-100 flex items-center justify-center border border-neutral-200 text-neutral-700">
              <Mail className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-neutral-900">
                  Email {lead.fullName}
                </h3>
                <span className="text-[11px] font-mono text-neutral-500 bg-neutral-50 px-2 py-0.5 rounded border border-neutral-200">
                  {recipientEmail || "No email"}
                </span>
              </div>
              <p className="text-xs text-neutral-500">
                {lead.companyName} • From: {currentUser?.workspace_email || currentUser?.email || "SDR Workspace"}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Status Message */}
          {statusMessage && (
            <div
              className={`p-3 rounded-lg text-xs font-medium border flex items-center gap-2 ${
                statusMessage.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-red-50 text-red-800 border-red-200"
              }`}
            >
              {statusMessage.type === "success" ? (
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Past Communication History */}
          {sentHistory.length > 0 && (
            <div className="border border-neutral-200 rounded-lg p-3 bg-neutral-50/50 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-neutral-700">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3 h-3 text-neutral-400" />
                  Past Sent Emails ({sentHistory.length})
                </span>
                <span className="text-[10px] text-neutral-400">Stored in Firestore</span>
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                {sentHistory.map((item) => (
                  <div
                    key={item.id}
                    className="p-2 bg-white rounded border border-neutral-200 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between text-neutral-600 font-medium">
                      <span className="font-semibold text-neutral-900">{item.subject}</span>
                      <span className="text-[10px] text-neutral-400">
                        {new Date(item.sent_at).toLocaleDateString()} at{" "}
                        {new Date(item.sent_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                    <p className="text-neutral-500 line-clamp-1 text-[11px]">{item.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Composer Form */}
          <form onSubmit={handleSendEmail} className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-neutral-700 flex items-center gap-1.5">
                  <span>Customer Email (To)</span>
                  <span className="text-neutral-400 font-normal text-[10px]">Editable recipient</span>
                </label>
                {recipientEmail.trim() !== (lead.email || "").trim() && recipientEmail.includes("@") && (
                  <button
                    type="button"
                    onClick={handleSaveEmailOnly}
                    disabled={isSavingEmail}
                    className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    {isSavingEmail ? "Saving..." : emailSavedFeedback ? "Saved ✓" : "Save to Lead"}
                  </button>
                )}
              </div>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="customer@company.com"
                  className="w-full pl-8 pr-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-neutral-50/50 focus:bg-white text-neutral-900 font-medium font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Subject
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Email subject..."
                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-neutral-50/50 focus:bg-white text-neutral-900 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Body
              </label>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={8}
                placeholder="Write your email message..."
                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-neutral-50/50 focus:bg-white text-neutral-900 leading-relaxed resize-none font-sans"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-neutral-400">
                Dispatches directly from {currentUser?.workspace_email || currentUser?.email || "Google Workspace"}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900 border border-neutral-200 rounded-lg hover:bg-neutral-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSending || !recipientEmail.trim() || !recipientEmail.includes("@")}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Send className="w-3 h-3" />
                  <span>{isSending ? "Sending..." : "Send Email"}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
