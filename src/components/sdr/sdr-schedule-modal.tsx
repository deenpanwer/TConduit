"use client";

import React, { useState, useEffect } from "react";
import {
  Calendar,
  Clock,
  Video,
  Users,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  AlertCircle,
  X,
  Sparkles,
  Building2,
  User,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { SDRLead, SDRUser, SDRScheduledMeeting } from "./types";
import { scheduleLeadMeeting } from "@/app/(app)/sdr/actions";

interface SDRScheduleMeetingModalProps {
  lead?: SDRLead | null;
  sdrUser: SDRUser;
  isOpen: boolean;
  onClose: () => void;
  onMeetingScheduled?: (meeting: SDRScheduledMeeting) => void;
}

export function SDRScheduleMeetingModal({
  lead,
  sdrUser,
  isOpen,
  onClose,
  onMeetingScheduled,
}: SDRScheduleMeetingModalProps) {
  // Default meeting time: tomorrow at 14:00 (2:00 PM)
  const getDefaultDateTime = () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(14, 0, 0, 0);
    const tzOffset = tomorrow.getTimezoneOffset() * 60000;
    return new Date(tomorrow.getTime() - tzOffset).toISOString().slice(0, 16);
  };

  const [dateTime, setDateTime] = useState(getDefaultDateTime());
  const [duration, setDuration] = useState(30);

  // Prospect details
  const [contactName, setContactName] = useState(lead?.fullName || "");
  const [companyName, setCompanyName] = useState(lead?.companyName || "");
  const [attendeeEmail, setAttendeeEmail] = useState(lead?.email || "");

  const [title, setTitle] = useState(
    lead
      ? `Intro Demo: ${lead.companyName || lead.fullName} <> Trac AI`
      : "Intro Product Demo <> Trac AI"
  );
  const [notes, setNotes] = useState(
    lead
      ? `Introductory discovery & product demo with ${lead.fullName} (${lead.title || "Executive"}).`
      : "Introductory discovery & product demo."
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [scheduledMeeting, setScheduledMeeting] = useState<SDRScheduledMeeting | null>(null);

  useEffect(() => {
    if (isOpen) {
      setScheduledMeeting(null);
      setContactName(lead?.fullName || "");
      setCompanyName(lead?.companyName || "");
      setAttendeeEmail(lead?.email || "");
      setTitle(
        lead
          ? `Intro Demo: ${lead.companyName || lead.fullName} <> Trac AI`
          : "Intro Product Demo <> Trac AI"
      );
      setNotes(
        lead
          ? `Introductory discovery & product demo with ${lead.fullName} (${lead.title || "Executive"}).`
          : "Introductory discovery & product demo."
      );
    }
  }, [isOpen, lead]);

  if (!isOpen) return null;

  const handleBook = async () => {
    const emailToUse = attendeeEmail.trim();
    if (!emailToUse || !emailToUse.includes("@")) {
      toast.error("Please enter a valid attendee email address.");
      return;
    }

    if (!dateTime) {
      toast.error("Please select a valid date and time.");
      return;
    }

    setIsSubmitting(true);
    try {
      const startTimeIso = new Date(dateTime).toISOString();
      const res = await scheduleLeadMeeting({
        sdrId: sdrUser.id,
        sdrName: sdrUser.name || sdrUser.id,
        leadId: lead?.id || null,
        leadEmail: emailToUse,
        leadName: contactName.trim() || undefined,
        companyName: companyName.trim() || undefined,
        title: title.trim(),
        startTime: startTimeIso,
        durationMinutes: duration,
        description: notes.trim(),
      });

      if (res.success && res.meeting) {
        setScheduledMeeting(res.meeting);
        toast.success("Google Meet demo scheduled! Calendar invites sent.");
        if (onMeetingScheduled) {
          onMeetingScheduled(res.meeting);
        }
      } else {
        toast.error(res.error || "Failed to schedule meeting.");
      }
    } catch (err: any) {
      toast.error(err.message || "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyLink = () => {
    if (scheduledMeeting?.meet_url) {
      navigator.clipboard.writeText(scheduledMeeting.meet_url);
      toast.success("Google Meet link copied to clipboard!");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] text-neutral-900">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between bg-neutral-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 border border-violet-200/80 flex items-center justify-center shadow-inner shrink-0">
              <Video className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-neutral-950 flex items-center gap-2">
                Schedule Customer Demo
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                  Google Meet
                </span>
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                {lead ? `With ${lead.fullName} • ${lead.companyName}` : "Book a live Google Meet demo"}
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
        <div className="p-6 overflow-y-auto space-y-4">
          {scheduledMeeting ? (
            /* Success View */
            <div className="text-center py-6 space-y-4 animate-in zoom-in-95 duration-200">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto shadow-xs">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-base font-bold text-neutral-950">Demo Scheduled Successfully!</h3>
                <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
                  Google Calendar invites and Meet link have been automatically emailed to all attendees.
                </p>
              </div>

              {scheduledMeeting.meet_url && (
                <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3.5 flex items-center justify-between gap-3 text-left">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] uppercase font-bold text-violet-700 tracking-wider">
                      Google Meet URL
                    </span>
                    <p className="text-xs font-mono text-neutral-800 truncate mt-0.5">
                      {scheduledMeeting.meet_url}
                    </p>
                  </div>
                  <button
                    onClick={handleCopyLink}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-neutral-200 hover:bg-neutral-100 text-neutral-800 flex items-center gap-1.5 transition shrink-0 cursor-pointer shadow-2xs"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                </div>
              )}

              <div className="bg-neutral-50 border border-neutral-200/80 rounded-xl p-3.5 text-left text-xs space-y-2 text-neutral-700">
                <div className="flex justify-between">
                  <span className="text-neutral-500">Host (Organizer):</span>
                  <span className="font-semibold text-neutral-900">Kaayf Khan (kaayf@heytracai.com)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Customer:</span>
                  <span className="font-semibold text-neutral-900">{attendeeEmail}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">SDR:</span>
                  <span className="font-semibold text-neutral-900">{sdrUser.workspace_email || sdrUser.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Scheduled Time:</span>
                  <span className="font-semibold text-neutral-900">
                    {new Date(scheduledMeeting.start_time).toLocaleString([], {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex justify-center gap-2.5">
                {scheduledMeeting.meet_url && (
                  <a
                    href={scheduledMeeting.meet_url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 text-xs font-semibold rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 flex items-center gap-1.5 transition shadow-2xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-neutral-500" />
                    Open Google Meet
                  </a>
                )}
                <button
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-semibold rounded-xl bg-violet-600 hover:bg-violet-700 text-white transition shadow-xs cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Booking Form */
            <>
              {/* Host Banner */}
              <div className="bg-violet-50/70 border border-violet-200/80 rounded-xl p-3.5 flex items-start gap-3">
                <Sparkles className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed text-violet-950">
                  <p className="font-bold">
                    Host: Kaayf Khan <span className="font-normal text-violet-700 font-mono">(kaayf@heytracai.com)</span>
                  </p>
                  <p className="text-violet-800/90 mt-0.5">
                    Kaayf is designated as the meeting host on Google Calendar with control of the Google Meet room.
                  </p>
                </div>
              </div>

              {/* Prospect Details */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Prospect Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. John Doe"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-200 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Company Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Acme Inc"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-200 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Prospect Email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  placeholder="prospect@company.com"
                  value={attendeeEmail}
                  onChange={(e) => setAttendeeEmail(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-200 font-mono transition-all"
                />
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Meeting Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-200 transition-all"
                />
              </div>

              {/* Date & Time */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                  <span>Date & Start Time</span>
                </label>
                <input
                  type="datetime-local"
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-200 [color-scheme:light] transition-all font-mono"
                />
              </div>

              {/* Duration Chips */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-neutral-400" />
                  <span>Duration</span>
                </label>
                <div className="flex gap-2">
                  {[15, 30, 45, 60].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDuration(mins)}
                      className={`flex-1 py-1.5 text-xs font-medium rounded-xl border transition cursor-pointer ${
                        duration === mins
                          ? "bg-violet-600 border-violet-600 text-white font-semibold shadow-xs"
                          : "bg-neutral-50 border-neutral-200 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100"
                      }`}
                    >
                      {mins} mins
                    </button>
                  ))}
                </div>
              </div>

              {/* Attendees Preview */}
              <div className="bg-neutral-50 border border-neutral-200/80 rounded-xl p-3.5 space-y-2">
                <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-neutral-400" />
                  <span>Automatic Calendar Attendees</span>
                </span>
                <div className="space-y-1 text-xs">
                  <div className="flex items-center justify-between text-neutral-800">
                    <span className="font-semibold truncate">{contactName || "Prospect"}</span>
                    <span className="text-neutral-500 font-mono text-[11px] truncate">
                      {attendeeEmail || "Enter email above"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-neutral-800">
                    <span>Kaayf Khan (Closer/Host)</span>
                    <span className="text-neutral-500 font-mono text-[11px]">kaayf@heytracai.com</span>
                  </div>
                  <div className="flex items-center justify-between text-neutral-800">
                    <span>{sdrUser.name || "SDR"}</span>
                    <span className="text-neutral-500 font-mono text-[11px]">
                      {sdrUser.workspace_email || sdrUser.email}
                    </span>
                  </div>
                </div>
              </div>

              {/* Agenda / Notes */}
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Meeting Notes / Agenda
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Points to discuss..."
                  className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-200 resize-none transition-all leading-relaxed"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 border border-neutral-200 hover:bg-neutral-50 rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBook}
                  disabled={isSubmitting || !attendeeEmail}
                  className="px-5 py-2 text-xs font-semibold rounded-xl bg-violet-600 hover:bg-violet-700 text-white flex items-center gap-2 shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Creating Meet & Invites...</span>
                    </>
                  ) : (
                    <>
                      <Video className="w-3.5 h-3.5" />
                      <span>Book & Send Invites</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
