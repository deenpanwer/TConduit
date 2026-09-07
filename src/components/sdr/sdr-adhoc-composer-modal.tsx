"use client";

import React, { useState } from "react";
import { Mail, MessageSquare, Send, X, Loader2, Sparkles, Phone, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { SDRUser } from "./types";
import { sendAdHocEmail, sendAdHocSMS } from "@/app/(app)/sdr/actions";

interface SDRAdHocComposerModalProps {
  sdrUser: SDRUser;
  isOpen: boolean;
  initialTab?: "email" | "sms";
  onClose: () => void;
  onSuccess?: () => void;
}

export function SDRAdHocComposerModal({
  sdrUser,
  isOpen,
  initialTab = "email",
  onClose,
  onSuccess,
}: SDRAdHocComposerModalProps) {
  const [tab, setTab] = useState<"email" | "sms">(initialTab);

  // Email form
  const [toEmail, setToEmail] = useState("");
  const [contactName, setContactName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  // SMS form
  const [toPhone, setToPhone] = useState("");
  const [smsText, setSmsText] = useState("");

  const [isSending, setIsSending] = useState(false);

  if (!isOpen) return null;

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toEmail.trim() || !subject.trim() || !body.trim()) {
      toast.error("Please fill in recipient email, subject, and message.");
      return;
    }

    setIsSending(true);
    try {
      const res = await sendAdHocEmail({
        sdrId: sdrUser.id,
        toEmail: toEmail.trim(),
        subject: subject.trim(),
        body: body.trim(),
        contactName: contactName.trim() || undefined,
        companyName: companyName.trim() || undefined,
      });

      if (res.success) {
        toast.success(`Email sent to ${toEmail.trim()}! Logged in Firestore.`);
        onClose();
        if (onSuccess) onSuccess();
      } else {
        toast.error(res.error || "Failed to send email.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to send email.");
    } finally {
      setIsSending(false);
    }
  };

  const handleSendSMS = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toPhone.trim() || !smsText.trim()) {
      toast.error("Please fill in phone number and message.");
      return;
    }

    setIsSending(true);
    try {
      const res = await sendAdHocSMS({
        sdrId: sdrUser.id,
        toPhone: toPhone.trim(),
        message: smsText.trim(),
        contactName: contactName.trim() || undefined,
        companyName: companyName.trim() || undefined,
      });

      if (res.success) {
        toast.success(`SMS sent to ${toPhone.trim()}! Logged in Firestore.`);
        onClose();
        if (onSuccess) onSuccess();
      } else {
        toast.error(res.error || "Failed to send SMS.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to send SMS.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between bg-neutral-50/70">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-neutral-900 text-white flex items-center justify-center">
              {tab === "email" ? <Mail className="w-4 h-4" /> : <MessageSquare className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-sm font-bold text-neutral-900">
                {tab === "email" ? "Compose Email (Anyone)" : "Send SMS (Anyone)"}
              </h2>
              <p className="text-[11px] text-neutral-500">
                Sender: <strong className="text-neutral-800">{sdrUser.workspace_email || sdrUser.email}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Tab Switcher */}
            <div className="flex items-center bg-neutral-200/80 p-0.5 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setTab("email")}
                className={`px-2.5 py-1 rounded-md transition ${
                  tab === "email" ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                Email
              </button>
              <button
                type="button"
                onClick={() => setTab("sms")}
                className={`px-2.5 py-1 rounded-md transition ${
                  tab === "sms" ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                SMS
              </button>
            </div>

            <button
              onClick={onClose}
              className="text-neutral-400 hover:text-neutral-700 p-1.5 rounded-lg hover:bg-neutral-100 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        {tab === "email" ? (
          <form onSubmit={handleSendEmail} className="p-6 overflow-y-auto space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Recipient Name (Optional)
                </label>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="e.g. John Doe"
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Company Name (Optional)
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Acme Corp"
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                To Email *
              </label>
              <input
                type="email"
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
                placeholder="customer@domain.com"
                required
                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Subject *
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Quick question regarding your workflow"
                required
                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Message Body *
              </label>
              <textarea
                rows={5}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write your email message..."
                required
                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 resize-none font-sans"
              />
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-neutral-100">
              <span className="text-[11px] text-neutral-400">
                Delivered via Gmail API & logged in Firestore
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSending}
                  className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 border border-neutral-200 rounded-lg hover:bg-neutral-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSending}
                  className="px-4 py-2 text-xs font-semibold bg-neutral-900 hover:bg-black text-white rounded-lg shadow-xs transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSending ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      Send Email
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSendSMS} className="p-6 overflow-y-auto space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Contact Name (Optional)
                </label>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="e.g. John Doe"
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Company (Optional)
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Acme Corp"
                  className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Recipient Phone Number *
              </label>
              <input
                type="text"
                value={toPhone}
                onChange={(e) => setToPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
                required
                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                SMS Text Message *
              </label>
              <textarea
                rows={4}
                value={smsText}
                onChange={(e) => setSmsText(e.target.value)}
                placeholder="Type SMS message..."
                required
                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 resize-none font-sans"
              />
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-neutral-100">
              <span className="text-[11px] text-neutral-400">
                Logged to Firestore /sent_sms
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSending}
                  className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 border border-neutral-200 rounded-lg hover:bg-neutral-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSending}
                  className="px-4 py-2 text-xs font-semibold bg-neutral-900 hover:bg-black text-white rounded-lg shadow-xs transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSending ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      Send SMS
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
