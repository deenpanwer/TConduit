"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Send, Phone, MessageSquare, Clock, Check, CheckCheck, AlertCircle, Sparkles } from "lucide-react";
import { SDRLead, SDRUser, SDRChatMessage } from "./types";
import { calculateSMSSegments, SMSSegmentInfo } from "@/lib/sms-segment-calculator";
import { getLeadSMSHistory, sendLeadSMS } from "@/app/(app)/sdr/actions";

interface SDRSMSModalProps {
  lead: SDRLead | null;
  currentUser?: SDRUser | null;
  isOpen: boolean;
  onClose: () => void;
}

export function SDRSMSModal({ lead, currentUser, isOpen, onClose }: SDRSMSModalProps) {
  const [messages, setMessages] = useState<SDRChatMessage[]>([]);
  const [messageText, setMessageText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isOptedOut, setIsOptedOut] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const segmentInfo: SMSSegmentInfo = calculateSMSSegments(messageText);

  // Load message history when modal opens
  useEffect(() => {
    if (!isOpen || !lead) {
      setMessages([]);
      setMessageText("");
      setSendError(null);
      return;
    }

    let isMounted = true;
    setIsLoadingHistory(true);
    setIsOptedOut(Boolean(lead.raw?.is_opted_out));

    async function fetchHistory() {
      try {
        const result = await getLeadSMSHistory(lead?.id, lead?.phone || "");
        if (isMounted) {
          setMessages(result.messages || []);
          if (result.isOptedOut) setIsOptedOut(true);
        }
      } catch (err) {
        console.error("Failed to load SMS history:", err);
      } finally {
        if (isMounted) setIsLoadingHistory(false);
      }
    }

    fetchHistory();

    return () => {
      isMounted = false;
    };
  }, [isOpen, lead]);

  // Scroll to bottom of message thread
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isLoadingHistory]);

  if (!isOpen || !lead) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim() || isSending || isOptedOut) return;

    setIsSending(true);
    setSendError(null);

    const tempId = "temp-" + Date.now();
    const optimisticMsg: SDRChatMessage = {
      id: tempId,
      direction: "outbound",
      body: messageText.trim(),
      created_at: new Date().toISOString(),
      delivery_status: "sent",
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    const textToSend = messageText.trim();
    setMessageText("");

    try {
      const res = await sendLeadSMS({
        leadId: lead.id,
        phone: lead.phone,
        text: textToSend,
        contactName: lead.fullName,
        sdrId: currentUser?.id,
        companyName: lead.companyName,
      } as any);

      if (!res.success) {
        setSendError(res.error || "Failed to send SMS.");
        // Revert optimistic add on hard error
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setMessageText(textToSend);
      } else if (res.message) {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? (res.message as SDRChatMessage) : m))
        );
      }
    } catch (err: any) {
      console.error("SMS Send Error:", err);
      setSendError(err.message || "Failed to dispatch SMS.");
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setMessageText(textToSend);
    } finally {
      setIsSending(false);
    }
  };

  const applyTemplate = (templateType: "intro" | "followup") => {
    const firstName = lead.firstName || "there";
    const company = lead.companyName || "your team";
    if (templateType === "intro") {
      setMessageText(
        `Hi ${firstName}, reaching out regarding ${company}—are you open to a brief chat this week about streamlining operations?`
      );
    } else {
      setMessageText(
        `Hi ${firstName}, following up on our note regarding ${company}. Let me know if tomorrow works for a quick 2-minute overview.`
      );
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-xs">
      <div
        className="w-[95vw] max-w-2xl h-[85vh] max-h-[88vh] bg-white border border-neutral-200 rounded-xl shadow-2xl flex flex-col overflow-hidden text-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between bg-white shrink-0">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-bold tracking-tight text-neutral-900">
                {lead.fullName}
              </h2>
              <span className="text-xs uppercase tracking-wider font-semibold text-neutral-600 border border-neutral-200 px-2 py-0.5 rounded bg-neutral-50">
                {lead.title}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-neutral-600">
              <span className="font-semibold text-neutral-800">{lead.companyName}</span>
              {lead.phone && (
                <div className="flex items-center gap-1 font-mono text-neutral-800">
                  <Phone className="w-3 h-3 text-neutral-400" />
                  <span>{lead.phone}</span>
                </div>
              )}
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Opt-out Banner if applicable */}
        {isOptedOut && (
          <div className="px-6 py-2.5 bg-neutral-100 border-b border-neutral-200 text-xs text-neutral-800 flex items-center gap-2 shrink-0">
            <AlertCircle className="w-4 h-4 text-neutral-700 shrink-0" />
            <span className="font-medium">
              This contact has opted out (STOP). Outbound SMS is disabled to ensure compliance.
            </span>
          </div>
        )}

        {/* Message Thread (Scrollable) */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-neutral-50/50">
          {isLoadingHistory ? (
            <div className="space-y-3 py-6">
              <div className="h-12 w-3/4 bg-neutral-200/60 rounded-2xl rounded-bl-xs" />
              <div className="h-14 w-2/3 ml-auto bg-neutral-200/80 rounded-2xl rounded-br-xs" />
              <div className="h-10 w-1/2 bg-neutral-200/60 rounded-2xl rounded-bl-xs" />
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 text-neutral-400 space-y-2">
              <MessageSquare className="w-8 h-8 text-neutral-300 stroke-[1.5]" />
              <p className="text-sm font-medium text-neutral-600">No previous SMS history</p>
              <p className="text-xs text-neutral-400 max-w-xs">
                Start a direct conversation below. Outbound texts are dispatched through your Telnyx line.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isOutbound = msg.direction === "outbound";
              const timeFormatted = msg.created_at
                ? new Date(msg.created_at).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                    hour12: true,
                  })
                : "";

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isOutbound ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[82%] px-4 py-3 text-sm leading-relaxed ${
                      isOutbound
                        ? "bg-neutral-900 text-white rounded-2xl rounded-br-xs"
                        : "bg-white text-neutral-900 border border-neutral-200 rounded-2xl rounded-bl-xs shadow-xs"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.body}</p>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-neutral-400 mt-1 px-1 font-mono">
                    <Clock className="w-2.5 h-2.5 text-neutral-400" />
                    <span>{timeFormatted}</span>
                    {isOutbound && (
                      <span className="flex items-center gap-0.5 capitalize">
                        • {msg.delivery_status || "sent"}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Send Error Alert */}
        {sendError && (
          <div className="px-6 py-2 bg-neutral-100 border-t border-neutral-200 text-xs text-neutral-800 flex items-center justify-between shrink-0">
            <span>{sendError}</span>
            <button
              onClick={() => setSendError(null)}
              className="font-bold underline ml-2 hover:text-black"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Composer Area */}
        <div className="p-4 border-t border-neutral-200 bg-white shrink-0 space-y-3">
          {/* Quick Starter Templates */}
          {!isOptedOut && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                Quick Template:
              </span>
              <button
                type="button"
                onClick={() => applyTemplate("intro")}
                className="px-2.5 py-1 text-xs font-medium text-neutral-700 border border-neutral-200 hover:border-neutral-300 rounded hover:bg-neutral-50 transition-colors"
              >
                Intro Reachout
              </button>
              <button
                type="button"
                onClick={() => applyTemplate("followup")}
                className="px-2.5 py-1 text-xs font-medium text-neutral-700 border border-neutral-200 hover:border-neutral-300 rounded hover:bg-neutral-50 transition-colors"
              >
                Quick Follow-Up
              </button>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSend} className="space-y-2.5">
            <div className="relative">
              <textarea
                rows={3}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder={
                  isOptedOut
                    ? "Contact has opted out of SMS messaging."
                    : "Type your outbound message..."
                }
                disabled={isSending || isOptedOut}
                className="w-full p-3 text-sm bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:bg-white focus:border-neutral-400 transition-colors resize-none disabled:opacity-50 disabled:cursor-not-allowed"
              />
            </div>

            {/* Live Segment Counter & Send Bar */}
            <div className="flex items-center justify-between text-xs pt-0.5">
              {/* Live Realtime SMS Segment Calculator Details */}
              <div className="flex items-center gap-3 text-neutral-600 font-mono">
                <span className="font-semibold text-neutral-800">
                  {segmentInfo.charCount} /{" "}
                  {segmentInfo.segmentCount > 1
                    ? segmentInfo.segmentCount * segmentInfo.maxPerSegment
                    : segmentInfo.maxPerSegment}{" "}
                  chars
                </span>
                <span className="text-neutral-300">•</span>
                <span
                  className={`font-semibold ${
                    segmentInfo.segmentCount > 1 ? "text-neutral-900" : "text-neutral-700"
                  }`}
                >
                  {segmentInfo.segmentCount} segment{segmentInfo.segmentCount !== 1 ? "s" : ""}
                </span>
                <span className="text-neutral-300">•</span>
                <span className="text-neutral-500 font-sans">
                  {segmentInfo.encoding === "Unicode" ? (
                    <span className="text-amber-700 font-medium">Unicode (70/seg)</span>
                  ) : (
                    "GSM-7 (160/seg)"
                  )}
                </span>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-medium text-neutral-600 border border-neutral-200 hover:border-neutral-300 rounded hover:bg-neutral-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSending || !messageText.trim() || isOptedOut}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 disabled:hover:bg-neutral-900 rounded transition-colors flex items-center gap-1.5"
                >
                  {isSending ? (
                    <span>Sending...</span>
                  ) : (
                    <>
                      <span>Send SMS</span>
                      <Send className="w-3 h-3" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
