"use client";

import React, { useState } from "react";
import { MessageSquare, Send, X, Loader2, Phone } from "lucide-react";
import { toast } from "sonner";
import { SDRUser } from "./types";
import { sendAdHocSMS } from "@/app/(app)/sdr/actions";

interface SDRAdHocSMSModalProps {
  sdrUser: SDRUser;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function SDRAdHocSMSModal({
  sdrUser,
  isOpen,
  onClose,
  onSuccess,
}: SDRAdHocSMSModalProps) {
  const [toPhone, setToPhone] = useState("");
  const [contactName, setContactName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [smsText, setSmsText] = useState("");
  const [isSending, setIsSending] = useState(false);

  if (!isOpen) return null;

  const handleSendSMS = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toPhone.trim() || !smsText.trim()) {
      toast.error("Please fill in recipient phone number and SMS message.");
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
        setToPhone("");
        setContactName("");
        setCompanyName("");
        setSmsText("");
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] text-neutral-900">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between bg-neutral-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 border border-amber-200/80 flex items-center justify-center shadow-inner shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-neutral-950 flex items-center gap-2">
                Send SMS (Anyone)
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  Telnyx Outbound
                </span>
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Direct SMS dispatched via your Telnyx phone line
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-700 p-1.5 rounded-lg hover:bg-neutral-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSendSMS} className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Contact Name (Optional)
              </label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="e.g. John Doe"
                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-400 focus:ring-1 focus:ring-neutral-200 transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Company Name (Optional)
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Acme Corp"
                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-400 focus:ring-1 focus:ring-neutral-200 transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Recipient Phone Number <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Phone className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
              <input
                type="tel"
                value={toPhone}
                onChange={(e) => setToPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
                required
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-400 focus:ring-1 focus:ring-neutral-200 font-mono transition-all"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-neutral-700">
                SMS Text Message <span className="text-red-500">*</span>
              </label>
              <span className="text-[11px] font-mono text-neutral-400">
                {smsText.length}/160 chars
              </span>
            </div>
            <textarea
              rows={4}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder="Type your SMS message..."
              required
              className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-400 focus:ring-1 focus:ring-neutral-200 resize-none font-sans leading-relaxed transition-all"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-neutral-100">
            <span className="text-[11px] text-neutral-400">
              Dispatched via Telnyx • Logged in Firestore
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSending}
                className="px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 border border-neutral-200 hover:bg-neutral-50 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSending}
                className="px-4 py-2 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Send SMS</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
