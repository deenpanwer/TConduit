"use client";

import React, { useState } from "react";
import {
  Phone,
  PhoneCall,
  Copy,
  Check,
  ExternalLink,
  Mail,
  MessageSquare,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { SDRLead, SDRUser } from "./types";
import { logSDRCall } from "@/app/(app)/sdr/actions";

interface SDRTableProps {
  leads: SDRLead[];
  currentUser?: SDRUser | null;
  onSelectLead: (lead: SDRLead) => void;
  onOpenSMS?: (lead: SDRLead) => void;
  onOpenEmail?: (lead: SDRLead) => void;
  onCallInitiated?: () => void;
  isLoading: boolean;
  activeTab?: "pool" | "followups";
}

function getFollowUpBadge(dateStr?: string | null, priority?: string | null) {
  if (!dateStr) return null;

  const target = new Date(dateStr);
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  // Overdue
  if (diffMs < 0) {
    const overdueDays = Math.abs(diffDays);
    const overdueHours = Math.abs(diffHours);
    const label = overdueDays >= 1 ? `Overdue ${overdueDays}d` : `Overdue ${overdueHours}h`;
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded border bg-red-50 text-red-700 border-red-200">
        <AlertTriangle className="w-3 h-3 text-red-600 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  // Today
  if (diffDays === 0 || diffHours <= 18) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded border bg-amber-50 text-amber-800 border-amber-200">
        <Clock className="w-3 h-3 text-amber-600 shrink-0" />
        <span>Today (in {Math.max(1, diffHours)}h)</span>
      </span>
    );
  }

  // Tomorrow
  if (diffDays === 1) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border bg-blue-50 text-blue-700 border-blue-200">
        <span>Tomorrow</span>
      </span>
    );
  }

  // Within 7 days
  if (diffDays <= 7) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border bg-blue-50/80 text-blue-700 border-blue-200">
        <span>In {diffDays} days</span>
      </span>
    );
  }

  // 30-Day cold recycle / low priority
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border bg-neutral-100 text-neutral-600 border-neutral-200">
      <span>In {diffDays}d (Recycle)</span>
    </span>
  );
}

function getPriorityBadge(priority?: string | null) {
  if (!priority || priority === "normal") return null;

  if (priority === "urgent" || priority === "high") {
    return (
      <span className="px-1.5 py-0.5 text-[10px] uppercase font-bold tracking-wider rounded border bg-amber-50 text-amber-800 border-amber-200">
        {priority}
      </span>
    );
  }

  if (priority === "low") {
    return (
      <span className="px-1.5 py-0.5 text-[10px] uppercase font-bold tracking-wider rounded border bg-neutral-100 text-neutral-500 border-neutral-200">
        Low
      </span>
    );
  }

  return null;
}

const OUTCOME_PRESET_STRINGS = [
  "no_answer_2d",
  "callback_7d",
  "not_interested_30d",
  "custom",
  "converted",
  "dnc",
  "dead_number",
];

export function getLeadLatestNote(lead: SDRLead) {
  if (!lead.notes || !Array.isArray(lead.notes) || lead.notes.length === 0) {
    return null;
  }

  // Look for real user-written notes first (ignoring automated outcome placeholder tags)
  const realNotes = lead.notes.filter((n) => {
    if (!n || !n.text || !n.text.trim()) return false;
    const text = n.text.trim();
    return !OUTCOME_PRESET_STRINGS.some(
      (preset) => text === `Call outcome recorded: ${preset}`
    );
  });

  if (realNotes.length > 0) {
    const latest = realNotes[realNotes.length - 1];
    return {
      text: latest.text,
      author: latest.sdr_name || "SDR",
      createdAt: latest.created_at,
      totalCount: realNotes.length,
    };
  }

  return null;
}

export function SDRTable({
  leads,
  currentUser,
  onSelectLead,
  onOpenSMS,
  onOpenEmail,
  onCallInitiated,
  isLoading,
  activeTab = "pool",
}: SDRTableProps) {
  const [copiedId, setCopiedId] = useState<any>(null);
  const [calledId, setCalledId] = useState<any>(null);

  const handleCopyPhone = (phone: string, id: any, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!phone) return;
    navigator.clipboard.writeText(phone);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCloudTalkCall = (lead: SDRLead, e: React.MouseEvent) => {
    e.stopPropagation();
    const phone = lead.phone;
    if (!phone) return;
    let clean = phone.replace(/[^\d+]/g, "");
    if (!clean.startsWith("+")) {
      clean = clean.length === 10 ? `+1${clean}` : `+${clean}`;
    }

    try {
      navigator.clipboard.writeText(clean);
    } catch {}

    setCalledId(lead.id);
    setTimeout(() => setCalledId(null), 3000);

    // Trigger tel: which immediately activates CloudTalk Desktop App or Click-to-Call Extension
    const a = document.createElement("a");
    a.href = `tel:${clean}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // Log call attempt in Firestore
    if (currentUser?.id) {
      logSDRCall({
        sdrId: currentUser.id,
        sdrName: currentUser.name || "SDR Rep",
        leadId: lead.id,
        contactName: lead.fullName || "Contact",
        companyName: lead.companyName || "Unknown",
        phone: clean,
        outcome: "dialed",
        notes: "Outbound call dialed via CloudTalk from SDR Lead Pool table",
      }).then(() => {
        onCallInitiated?.();
      }).catch((err) => {
        console.warn("Call logging error:", err);
      });
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 overflow-auto bg-white">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-neutral-50/95 backdrop-blur-xs border-b border-neutral-200">
            <tr>
              <th className="py-3.5 pl-6 pr-2 w-12 text-xs font-medium text-neutral-400 font-mono">
                #
              </th>
              <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                Contact
              </th>
              <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                Company
              </th>
              <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                Phone
              </th>
              <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                {activeTab === "followups" ? "Follow-Up" : "Location"}
              </th>
              <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider min-w-[200px] max-w-xs">
                Note
              </th>
              <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {Array.from({ length: 12 }).map((_, i) => (
              <tr key={i} className="bg-white">
                <td className="py-4 pl-6 pr-2">
                  <div className="h-3 w-4 bg-neutral-100 rounded animate-pulse" />
                </td>
                <td className="py-4 px-6">
                  <div className="h-4 w-32 bg-neutral-100 rounded mb-1.5 animate-pulse" />
                  <div className="h-3 w-16 bg-neutral-100 rounded animate-pulse" />
                </td>
                <td className="py-4 px-6">
                  <div className="h-4 w-36 bg-neutral-100 rounded mb-1.5 animate-pulse" />
                  <div className="h-3 w-24 bg-neutral-100 rounded animate-pulse" />
                </td>
                <td className="py-4 px-6">
                  <div className="h-4 w-28 bg-neutral-100 rounded animate-pulse" />
                </td>
                <td className="py-4 px-6">
                  <div className="h-4 w-28 bg-neutral-100 rounded animate-pulse" />
                </td>
                <td className="py-4 px-6">
                  <div className="h-4 w-32 bg-neutral-100 rounded animate-pulse" />
                </td>
                <td className="py-4 px-6 text-right">
                  <div className="h-8 w-24 bg-neutral-100 rounded ml-auto animate-pulse" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (leads.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 bg-white text-center">
        <p className="text-base font-medium text-neutral-700">
          {activeTab === "followups" ? "No scheduled follow-ups found" : "No leads found"}
        </p>
        <p className="text-xs text-neutral-400 mt-1">
          {activeTab === "followups"
            ? "Completed calls with follow-up presets will appear here sorted by due date."
            : "Click 'Claim Next 50 Leads' or adjust your search filter."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto bg-white">
      <table className="w-full text-left border-collapse min-w-[960px]">
        <thead className="sticky top-0 z-10 bg-neutral-50/95 backdrop-blur-xs border-b border-neutral-200">
          <tr>
            <th className="py-3.5 pl-6 pr-2 w-12 text-xs font-medium text-neutral-400 font-mono">
              #
            </th>
            <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Contact
            </th>
            <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Company
            </th>
            <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Phone
            </th>
            <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              {activeTab === "followups" ? "Follow-Up Schedule" : "Location / Status"}
            </th>
            <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider min-w-[200px] max-w-xs">
              Note
            </th>
            <th className="py-3.5 px-6 text-xs font-semibold text-neutral-500 uppercase tracking-wider text-right">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 bg-white">
          {leads.map((lead, index) => {
            const hasFollowUp = Boolean(lead.next_followup_at);
            const isCompleted = lead.call_status && lead.call_status !== "new" && lead.call_status !== "assigned";

            return (
              <tr
                key={lead.id || lead.idx}
                onClick={() => onSelectLead(lead)}
                className={`hover:bg-neutral-50/80 transition-colors cursor-pointer group ${
                  lead.call_status === "not_interested" ? "opacity-75 bg-neutral-50/30" : ""
                }`}
              >
                {/* Numbering */}
                <td className="py-4 pl-6 pr-2 text-xs font-mono text-neutral-400 select-text">
                  {index + 1}
                </td>

                {/* Contact */}
                <td className="py-4 px-6">
                  <div className="flex items-center gap-2">
                    <div className="text-sm font-semibold text-neutral-900 group-hover:text-black">
                      {lead.fullName}
                    </div>
                    {getPriorityBadge(lead.priority)}
                  </div>
                  <div className="text-xs text-neutral-500 mt-0.5 flex items-center gap-2">
                    <span>{lead.title}</span>
                    {lead.email && (
                      <span className="text-neutral-400">• {lead.email}</span>
                    )}
                  </div>
                </td>

                {/* Company & Domain */}
                <td className="py-4 px-6">
                  <div className="text-sm font-medium text-neutral-900">
                    {lead.companyName}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                    {lead.domain && (
                      <a
                        href={lead.webAddress?.startsWith("http") ? lead.webAddress : `https://${lead.domain}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-neutral-700 transition-colors"
                      >
                        <span>{lead.domain}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                    {lead.industry && (
                      <span className="text-[10px] text-neutral-500 font-medium bg-neutral-100 px-1.5 py-0.2 rounded border border-neutral-200">
                        {lead.industry}
                      </span>
                    )}
                  </div>
                </td>

                {/* Direct Phone */}
                <td className="py-4 px-6">
                  {lead.phone ? (
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="font-mono text-sm text-neutral-800 font-medium">
                          {lead.phone}
                        </span>
                        <button
                          onClick={(e) => handleCopyPhone(lead.phone, lead.id, e)}
                          title="Copy phone"
                          className="p-1 text-neutral-400 hover:text-neutral-700 transition-colors"
                        >
                          {copiedId === lead.id ? (
                            <Check className="w-3.5 h-3.5 text-neutral-900" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {/* Telnyx Verified Line Type Badge */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {lead.phone_line_type === "mobile" ? (
                          <span
                            title="Telnyx Verified Mobile (High Priority)"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-50 text-emerald-700 border border-emerald-200 tracking-wide"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            Mobile • High Pri
                          </span>
                        ) : lead.phone_line_type === "voip" ? (
                          <span
                            title="Telnyx Verified VoIP Line (Second Priority)"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-sky-50 text-sky-700 border border-sky-200 tracking-wide"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
                            VoIP Line
                          </span>
                        ) : lead.phone_verification_status === "VERIFIED" ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded bg-neutral-100 text-neutral-600 border border-neutral-200">
                            Verified
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-neutral-400 font-mono">—</span>
                  )}
                </td>

                {/* Follow-Up / Location Column */}
                <td className="py-4 px-6">
                  {activeTab === "followups" || hasFollowUp ? (
                    <div className="space-y-1">
                      <div>{getFollowUpBadge(lead.next_followup_at, lead.priority)}</div>
                      {lead.next_followup_at && (
                        <div className="text-[11px] text-neutral-400 font-mono">
                          {new Date(lead.next_followup_at).toLocaleDateString()}{" "}
                          {new Date(lead.next_followup_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </div>
                      )}
                      {(() => {
                        const noteInfo = getLeadLatestNote(lead);
                        if (noteInfo) {
                          return (
                            <div className="flex items-center gap-1 text-[10px] text-blue-600 font-semibold mt-0.5">
                              <MessageSquare className="w-3 h-3 text-blue-500 shrink-0" />
                              <span>Note attached</span>
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <div className="text-sm text-neutral-700">
                        {[lead.city, lead.state].filter(Boolean).join(", ") || "—"}
                      </div>
                      {isCompleted && (
                        <span className="inline-block text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                          ✓ Contacted
                        </span>
                      )}
                    </div>
                  )}
                </td>

                {/* Note Column */}
                <td className="py-4 px-6 min-w-[200px] max-w-xs">
                  {(() => {
                    const noteInfo = getLeadLatestNote(lead);
                    if (!noteInfo) {
                      return (
                        <span className="inline-flex items-center gap-1.5 text-xs text-neutral-400 italic select-none">
                          <span className="w-1.5 h-1.5 rounded-full bg-neutral-300"></span>
                          No note
                        </span>
                      );
                    }

                    return (
                      <div
                        className="flex items-start gap-2 group/note cursor-pointer"
                        title={`${noteInfo.author} (${noteInfo.createdAt ? new Date(noteInfo.createdAt).toLocaleDateString() : ""}):\n${noteInfo.text}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectLead(lead);
                        }}
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-neutral-800 line-clamp-2 leading-snug break-words group-hover/note:text-blue-900 transition-colors">
                            {noteInfo.text}
                          </p>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-neutral-400">
                            <span className="font-semibold text-neutral-500">{noteInfo.author}</span>
                            {noteInfo.totalCount > 1 && (
                              <>
                                <span>•</span>
                                <span className="text-neutral-500 font-medium">
                                  {noteInfo.totalCount} notes
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </td>

                {/* Action Buttons: Call, Email, SMS & Research */}
                <td className="py-4 px-6 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5 justify-end">
                    {/* Call Action (CloudTalk) */}
                    {lead.phone && (
                      <button
                        onClick={(e) => handleCloudTalkCall(lead, e)}
                        title="Call via CloudTalk (Desktop & Web)"
                        className="px-2.5 py-1.5 border border-emerald-200 hover:border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1 cursor-pointer"
                      >
                        <PhoneCall className="w-3 h-3 text-emerald-600" />
                        <span>{calledId === lead.id ? "Dialing..." : "Call"}</span>
                      </button>
                    )}

                    {/* Email Action */}
                    {onOpenEmail && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenEmail(lead);
                        }}
                        title={lead.email ? `Send email to ${lead.email}` : "Add email & send"}
                        className="px-2.5 py-1.5 border border-neutral-200 hover:border-neutral-300 text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Mail className="w-3 h-3 text-neutral-500" />
                        <span>Email</span>
                      </button>
                    )}

                    {/* SMS Action */}
                    {onOpenSMS && lead.phone && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSMS(lead);
                        }}
                        title="Send SMS"
                        className="px-2.5 py-1.5 border border-neutral-200 hover:border-neutral-300 text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1"
                      >
                        <MessageSquare className="w-3 h-3 text-neutral-500" />
                        <span>SMS</span>
                      </button>
                    )}

                    {/* Research / Call Action */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectLead(lead);
                      }}
                      className="px-3.5 py-1.5 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded-lg transition-colors shadow-xs"
                    >
                      Research
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
