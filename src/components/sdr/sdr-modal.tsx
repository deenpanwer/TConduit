"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  X,
  Copy,
  Check,
  Phone,
  PhoneCall,
  ExternalLink,
  Sun,
  Moon,
  Cloud,
  CloudSun,
  CloudMoon,
  CloudRain,
  CloudDrizzle,
  CloudLightning,
  CloudSnow,
  CloudFog,
  RotateCcw,
  Mail,
  MessageSquare,
  Clock,
  Send,
  Calendar,
  PhoneOff,
  PhoneMissed,
  UserCheck,
  UserX,
  Ban,
  ChevronDown,
  Video,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { SDRLead, SDRWeatherIntel, SDRBattlecard, SDRUser, SDRLeadNote } from "./types";
import { completeLeadCall, logSDRCall } from "@/app/(app)/sdr/actions";
import { SDRScheduleMeetingModal } from "./sdr-schedule-modal";

interface SDRModalProps {
  lead: SDRLead | null;
  currentUser?: SDRUser | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenSMS?: (lead: SDRLead) => void;
  onOpenEmail?: (lead: SDRLead) => void;
  onCallCompleted?: (updatedLead: SDRLead) => void;
  onCallInitiated?: () => void;
}

function getTimeOfDay(timeStr?: string | null): string {
  if (!timeStr) return "";
  const match = timeStr.match(/(\d+):(\d+)(?::(\d+))?\s*(AM|PM)?/i);
  if (!match) return "";
  let hour = parseInt(match[1], 10);
  const ampm = (match[4] || match[3] || "").toUpperCase();
  if (ampm === "PM" && hour < 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;
  if (hour >= 5 && hour < 12) return "Morning";
  if (hour >= 12 && hour < 17) return "Afternoon";
  if (hour >= 17 && hour < 21) return "Evening";
  return "Night";
}

function isDayTime(timeStr?: string | null): boolean {
  if (!timeStr) return true;
  const match = timeStr.match(/(\d+):(\d+)(?::(\d+))?\s*(AM|PM)?/i);
  if (!match) return true;
  let hour = parseInt(match[1], 10);
  const ampm = (match[4] || match[3] || "").toUpperCase();
  if (ampm === "PM" && hour < 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;
  return hour >= 6 && hour < 20;
}

function getWeatherIcon(condition: string, isDay: boolean) {
  const cond = (condition || "").toLowerCase();
  if (cond.includes("thunder")) {
    return <CloudLightning className="w-4 h-4 text-amber-600 shrink-0" />;
  }
  if (cond.includes("snow")) {
    return <CloudSnow className="w-4 h-4 text-sky-500 shrink-0" />;
  }
  if (cond.includes("rain") || cond.includes("shower")) {
    return <CloudRain className="w-4 h-4 text-blue-500 shrink-0" />;
  }
  if (cond.includes("drizzle")) {
    return <CloudDrizzle className="w-4 h-4 text-blue-400 shrink-0" />;
  }
  if (cond.includes("fog")) {
    return <CloudFog className="w-4 h-4 text-neutral-400 shrink-0" />;
  }
  if (cond.includes("partly") || cond.includes("mainly")) {
    return isDay ? (
      <CloudSun className="w-4 h-4 text-amber-600 shrink-0" />
    ) : (
      <CloudMoon className="w-4 h-4 text-indigo-400 shrink-0" />
    );
  }
  if (cond.includes("cloud") || cond.includes("overcast")) {
    return <Cloud className="w-4 h-4 text-neutral-400 shrink-0" />;
  }
  return isDay ? (
    <Sun className="w-4 h-4 text-amber-500 shrink-0" />
  ) : (
    <Moon className="w-4 h-4 text-indigo-400 shrink-0" />
  );
}

function formatDateTimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const mins = pad(d.getMinutes());
  return `${year}-${month}-${day}T${hours}:${mins}`;
}

const OUTCOMES = [
  {
    id: "callback_7d",
    label: "Busy / Callback",
    sub: "+7 days follow-up",
    icon: Clock,
    color: "text-blue-600",
  },
  {
    id: "no_answer_2d",
    label: "Didn't Pick",
    sub: "+2 days callback",
    icon: PhoneOff,
    color: "text-neutral-500",
  },
  {
    id: "custom",
    label: "Custom Time",
    sub: "Calendar date/time",
    icon: Calendar,
    color: "text-purple-600",
  },
  {
    id: "converted",
    label: "Demo Booked",
    sub: "Qualified / Demo",
    icon: UserCheck,
    color: "text-emerald-600",
  },
  {
    id: "not_interested_30d",
    label: "Not Interested",
    sub: "+30 days recycle",
    icon: Ban,
    color: "text-amber-600",
  },
  {
    id: "dnc",
    label: "Do Not Call",
    sub: "Opt-out / DNC list",
    icon: UserX,
    color: "text-rose-600",
  },
  {
    id: "dead_number",
    label: "Dead Number",
    sub: "Disconnected / dead",
    icon: PhoneMissed,
    color: "text-neutral-500",
  },
] as const;

export function SDRModal({
  lead,
  currentUser,
  isOpen,
  onClose,
  onOpenSMS,
  onOpenEmail,
  onCallCompleted,
  onCallInitiated,
}: SDRModalProps) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [battlecard, setBattlecard] = useState<SDRBattlecard | null>(null);
  const [weather, setWeather] = useState<SDRWeatherIntel | null>(null);
  const [realtimeClock, setRealtimeClock] = useState<string>("");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isCalling, setIsCalling] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);

  // Call Notes & Outcome State
  const [noteText, setNoteText] = useState("");
  const [selectedOutcome, setSelectedOutcome] = useState<
    "callback_7d" | "no_answer_2d" | "not_interested_30d" | "custom" | "converted" | "dnc" | "dead_number"
  >("callback_7d");
  const [customDateTime, setCustomDateTime] = useState("");
  const [isSubmittingOutcome, setIsSubmittingOutcome] = useState(false);
  const [outcomeSuccessMessage, setOutcomeSuccessMessage] = useState<string | null>(null);
  const [notesHistory, setNotesHistory] = useState<SDRLeadNote[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Unified Call Handler: triggers desktop dialer, web dialer window & logs call
  const handleUnifiedCall = (phone?: string) => {
    if (!phone) return;
    let clean = phone.replace(/[^\d+]/g, "");
    if (!clean.startsWith("+")) {
      clean = clean.length === 10 ? `+1${clean}` : `+${clean}`;
    }

    try {
      navigator.clipboard.writeText(clean);
    } catch {}

    setIsCalling(true);
    setTimeout(() => setIsCalling(false), 3000);

    // 1. Trigger tel: protocol (activates CloudTalk Desktop App or Extension)
    const a = document.createElement("a");
    a.href = `tel:${clean}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // 2. Open / Focus CloudTalk Web Dialer in dedicated window
    try {
      window.open(
        "https://phone.cloudtalk.io",
        "cloudtalk_dialer",
        "noopener,noreferrer,width=440,height=740"
      );
    } catch {}

    // 3. Log call attempt in Firestore
    if (currentUser?.id && lead) {
      logSDRCall({
        sdrId: currentUser.id,
        sdrName: currentUser.name || "SDR Rep",
        leadId: lead.id,
        contactName: lead.fullName || "Contact",
        companyName: lead.companyName || "Unknown",
        phone: clean,
        outcome: "dialed",
        notes: "Outbound call dialed via CloudTalk",
      }).catch((err) => {
        console.warn("Call logging error:", err);
      });
    }

    // 4. Update daily dials counter
    onCallInitiated?.();
  };

  // Auto-resize textarea as user types
  const handleNoteInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setNoteText(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 240)}px`;
    }
  };

  // Sync notes history when lead changes
  useEffect(() => {
    if (lead?.notes) {
      setNotesHistory(lead.notes);
    } else {
      setNotesHistory([]);
    }
    setNoteText("");
    setSelectedOutcome("callback_7d");
    setCustomDateTime("");
    setOutcomeSuccessMessage(null);
  }, [lead]);

  // Live real-time clock ticking every second according to lead's timezone
  useEffect(() => {
    if (!isOpen) return;

    const updateClock = () => {
      try {
        const tz = weather?.timezone;
        const formatter = new Intl.DateTimeFormat("en-US", {
          timeZone: tz || undefined,
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        });
        setRealtimeClock(formatter.format(new Date()));
      } catch {
        setRealtimeClock(
          new Date().toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
          })
        );
      }
    };

    updateClock();
    const intervalId = setInterval(updateClock, 1000);
    return () => clearInterval(intervalId);
  }, [isOpen, weather?.timezone]);

  const loadData = useCallback(async () => {
    if (!lead) return;
    setLoading(true);
    setLoadError(null);
    try {
      // 1. Fetch live weather & local time
      let weatherData: SDRWeatherIntel | null = null;
      if (lead.city) {
        try {
          const { getSDRWeather } = await import("@/app/(app)/sdr/actions");
          weatherData = await getSDRWeather(lead.city, lead.state || "");
          if (weatherData) setWeather(weatherData);
        } catch {
          try {
            const wRes = await fetch(
              `/api/sdr/weather?city=${encodeURIComponent(lead.city)}&state=${encodeURIComponent(lead.state || "")}`
            );
            if (wRes.ok) {
              const wJson = await wRes.json();
              if (wJson.success) {
                weatherData = {
                  temperature: wJson.temperature,
                  condition: wJson.condition,
                  localTime: wJson.localTime,
                  timezone: wJson.timezone,
                  formattedSummary: wJson.formattedSummary,
                };
                setWeather(weatherData);
              }
            }
          } catch (wErr) {
            console.warn("Weather fetch fallback error:", wErr);
          }
        }
      }

      // 2. Fetch AI pitch & battlecard
      let card: SDRBattlecard | null = null;
      try {
        const { generateSDRPitch } = await import("@/app/(app)/sdr/actions");
        card = await generateSDRPitch(lead, weatherData);
      } catch (actionPitchErr) {
        console.warn("Pitch action notice, trying API route fallback:", actionPitchErr);
      }

      if (!card || !card.bullets || card.bullets.length === 0) {
        try {
          const pRes = await fetch("/api/sdr/generate-pitch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lead,
              weather: weatherData,
            }),
          });

          if (pRes.ok) {
            const pJson = await pRes.json();
            if (pJson.success && pJson.battlecard) {
              card = pJson.battlecard;
            }
          }
        } catch (apiErr) {
          console.warn("Pitch API fallback notice:", apiErr);
        }
      }

      if (card && card.bullets && card.bullets.length > 0) {
        setBattlecard(card);
        setLoadError(null);
      } else {
        setBattlecard(null);
        setLoadError("Could not reach AI services to generate real briefing. Please click Retry.");
      }
    } catch (err: any) {
      console.warn("Modal data load notice:", err);
      setBattlecard(null);
      setLoadError(err?.message || "Could not reach AI services to generate real briefing. Please click Retry.");
    } finally {
      setLoading(false);
    }
  }, [lead]);

  useEffect(() => {
    if (!isOpen || !lead) {
      setBattlecard(null);
      setWeather(null);
      setRealtimeClock("");
      setLoadError(null);
      return;
    }
    loadData();
  }, [isOpen, lead, loadData]);

  if (!isOpen || !lead) return null;

  const handleCopy = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSaveAndDone = async () => {
    if (!lead?.id) return;
    setIsSubmittingOutcome(true);

    try {
      const sdrId = currentUser?.id || "sdr_unassigned";
      const sdrName = currentUser?.name || "SDR Rep";

      const res = await completeLeadCall({
        leadId: lead.id,
        sdrId,
        sdrName,
        noteText: noteText.trim(),
        outcome: selectedOutcome,
        customDate: selectedOutcome === "custom" ? customDateTime : undefined,
      });

      if (res.success && res.updatedLead) {
        setNotesHistory(res.updatedLead.notes || []);
        setNoteText("");

        let outcomeLabel = "Call saved";
        if (selectedOutcome === "no_answer_2d") outcomeLabel = "Callback scheduled in 2 days";
        else if (selectedOutcome === "callback_7d") outcomeLabel = "Callback scheduled in 7 days";
        else if (selectedOutcome === "not_interested_30d") outcomeLabel = "Recycled (30-day follow-up)";
        else if (selectedOutcome === "custom") outcomeLabel = "Custom callback scheduled";
        else if (selectedOutcome === "converted") outcomeLabel = "Marked converted / demo booked";
        else if (selectedOutcome === "dnc") outcomeLabel = "Marked Do Not Call (DNC)";
        else if (selectedOutcome === "dead_number") outcomeLabel = "Marked Dead / Disconnected Number";

        setOutcomeSuccessMessage(outcomeLabel);
        onCallCompleted?.(res.updatedLead);

        // Also record outcome in Firestore SDR call logs
        if (currentUser?.id && lead) {
          logSDRCall({
            sdrId: currentUser.id,
            sdrName: currentUser.name || "SDR Rep",
            leadId: lead.id,
            contactName: lead.fullName || "Contact",
            companyName: lead.companyName || "Unknown",
            phone: lead.phone || "",
            outcome: selectedOutcome,
            notes: noteText.trim() || `Outcome: ${outcomeLabel}`,
          }).catch(() => {});
        }

        // Smooth close after brief feedback
        setTimeout(() => {
          onClose();
        }, 800);
      } else {
        alert(res.error || "Failed to record call outcome.");
      }
    } catch (err: any) {
      alert(err?.message || "Error completing call.");
    } finally {
      setIsSubmittingOutcome(false);
    }
  };

  const displayTime = realtimeClock || weather?.localTime || "";
  const isDay = isDayTime(displayTime);
  const timeOfDay = getTimeOfDay(displayTime);
  const tempF = weather?.temperature;
  const tempC = tempF !== null && tempF !== undefined ? Math.round(((tempF - 32) * 5) / 9) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-[98vw] max-w-6xl h-[92vh] max-h-[92vh] bg-white border border-neutral-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Slab */}
        <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white shrink-0">
          {/* Left: Contact Info & Action Strip */}
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-xl font-bold tracking-tight text-neutral-950">
                {lead.fullName}
              </h2>
              <span className="text-xs uppercase tracking-wider font-semibold text-neutral-700 border border-neutral-200 px-2 py-0.5 rounded-md bg-neutral-100">
                {lead.title}
              </span>
              <span className="text-sm font-semibold text-neutral-800">
                {lead.companyName}
              </span>
              {lead.industry && (
                <span className="text-[11px] font-medium text-neutral-600 bg-neutral-100 px-2 py-0.5 rounded-md border border-neutral-200">
                  {lead.industry}
                </span>
              )}
            </div>

            {/* Quick Actions Strip */}
            <div className="flex items-center gap-2 flex-wrap">
              {lead.phone && (
                <>
                  <div className="flex items-center gap-1.5 font-mono text-xs text-neutral-800 bg-neutral-50 px-2.5 py-1 rounded-lg border border-neutral-200">
                    <Phone className="w-3.5 h-3.5 text-neutral-400" />
                    <span className="font-semibold">{lead.phone}</span>
                    <button
                      onClick={() => handleCopy(lead.phone, "phone")}
                      title="Copy phone number"
                      className="p-0.5 text-neutral-400 hover:text-neutral-900 transition-colors ml-1"
                    >
                      {copiedField === "phone" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {lead.phone_line_type === "mobile" ? (
                      <span className="ml-1 px-1.5 py-0.2 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800 uppercase tracking-wide font-sans">
                        Mobile
                      </span>
                    ) : lead.phone_line_type === "voip" ? (
                      <span className="ml-1 px-1.5 py-0.2 text-[10px] font-semibold rounded bg-sky-100 text-sky-800 uppercase tracking-wide font-sans">
                        VoIP
                      </span>
                    ) : null}
                  </div>

                  {/* ONE UNIFIED CALL BUTTON (Desktop App & Web Dialer) */}
                  <button
                    onClick={() => handleUnifiedCall(lead.phone)}
                    title="Call via CloudTalk (Desktop App & Web Dialer)"
                    className="h-8 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer select-none"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-white" />
                    <span>{isCalling ? "Dialing..." : "Call"}</span>
                  </button>
                </>
              )}

              {/* SMS Button */}
              {onOpenSMS && (
                <button
                  onClick={() => {
                    onOpenSMS(lead);
                  }}
                  className="h-8 px-3 border border-neutral-200 hover:border-neutral-300 text-xs font-semibold text-neutral-700 hover:text-neutral-900 rounded-lg bg-white hover:bg-neutral-50 transition-colors cursor-pointer"
                >
                  SMS
                </button>
              )}

              {/* Email Button */}
              {onOpenEmail && lead.email && (
                <button
                  onClick={() => {
                    onOpenEmail(lead);
                  }}
                  className="h-8 px-3 border border-neutral-200 hover:border-neutral-300 text-xs font-semibold text-neutral-700 hover:text-neutral-900 rounded-lg bg-white hover:bg-neutral-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Email</span>
                </button>
              )}

              {/* Schedule Demo Button */}
              {lead.email && currentUser && (
                <button
                  onClick={() => setIsScheduleModalOpen(true)}
                  title="Schedule Google Meet Demo with Kaayf Khan as Host"
                  className="h-8 px-3 border border-violet-200 hover:border-violet-300 text-xs font-semibold text-violet-800 hover:text-violet-900 rounded-lg bg-violet-50 hover:bg-violet-100 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5 text-violet-600" />
                  <span>Schedule Demo</span>
                </button>
              )}
            </div>
          </div>

          {/* Right: Local Clock, Weather & Close */}
          <div className="flex items-center gap-4 shrink-0 self-start md:self-auto">
            <div className="text-right">
              <div className="flex items-center justify-end gap-2">
                {displayTime ? (
                  <span className="font-mono text-base font-bold text-neutral-950 tracking-tight">
                    {displayTime}
                  </span>
                ) : (
                  <span className="text-xs text-neutral-400 font-mono">Local time...</span>
                )}
                {timeOfDay && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-700 bg-neutral-100 border border-neutral-200 px-1.5 py-0.5 rounded">
                    {timeOfDay}
                  </span>
                )}
                {tempF !== null && tempF !== undefined && (
                  <>
                    <span className="text-neutral-300 font-bold">•</span>
                    <span className="text-xs font-semibold text-neutral-800">
                      {tempF}°F
                    </span>
                    <span title={weather?.condition || "Weather"}>
                      {getWeatherIcon(weather?.condition || "", isDay)}
                    </span>
                  </>
                )}
              </div>
              <div className="text-[11px] font-medium text-neutral-400 flex items-center justify-end gap-1 mt-0.5">
                <span>{[lead.city, lead.state].filter(Boolean).join(", ") || "USA"}</span>
              </div>
            </div>

            {/* Modal Close Button */}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body: Spacious 2 Columns on Desktop */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-neutral-50/40">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start max-w-7xl mx-auto w-full">
            
            {/* LEFT COLUMN: AI Research & Battlecard (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white border border-neutral-200 rounded-2xl p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-violet-600" />
                    <h3 className="text-sm font-bold text-neutral-950">
                      AI Company Briefing & Opener
                    </h3>
                  </div>
                  {lead.domain && (
                    <a
                      href={lead.webAddress?.startsWith("http") ? lead.webAddress : `https://${lead.domain}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-neutral-400 hover:text-neutral-700 inline-flex items-center gap-1 font-mono transition-colors"
                    >
                      <span>{lead.domain}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {loading ? (
                  <div className="space-y-3 py-4">
                    <div className="h-4 w-32 bg-neutral-200 rounded animate-pulse" />
                    <div className="h-4 w-5/6 bg-neutral-200 rounded animate-pulse" />
                    <div className="h-4 w-4/6 bg-neutral-200 rounded animate-pulse" />
                    <div className="h-4 w-3/6 bg-neutral-200 rounded animate-pulse" />
                  </div>
                ) : battlecard && battlecard.bullets && battlecard.bullets.length > 0 ? (
                  <div className="space-y-4">
                    <ul className="space-y-3.5 text-sm text-neutral-900 leading-relaxed">
                      {battlecard.bullets.map((bullet, idx) => {
                        if (typeof bullet === "object" && bullet !== null) {
                          const label = (bullet as any).label || "Common problems";
                          const items: string[] = (bullet as any).items || (bullet as any).subBullets || [];
                          return (
                            <li key={idx} className="space-y-1.5">
                              <div className="flex items-start gap-2">
                                <span className="text-neutral-400 font-bold mt-0.5">•</span>
                                <strong className="font-semibold text-neutral-950">
                                  {label}:
                                </strong>
                              </div>
                              {items.length > 0 && (
                                <ul className="pl-5 space-y-1 text-xs text-neutral-700">
                                  {items.map((subItem, sIdx) => (
                                    <li key={sIdx} className="flex items-start gap-2">
                                      <span className="text-neutral-400 font-medium select-none">–</span>
                                      <span>{subItem.replace(/^[-•*–]\s*/, "")}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </li>
                          );
                        }

                        if (typeof bullet === "string" && bullet.includes("\n")) {
                          const lines = bullet.split("\n").map((l) => l.trim()).filter(Boolean);
                          const [headerLine, ...subLines] = lines;
                          const parts = headerLine.split(":");
                          const label = parts[0];
                          const rest = parts.slice(1).join(":").trim();
                          return (
                            <li key={idx} className="space-y-1.5">
                              <div className="flex items-start gap-2">
                                <span className="text-neutral-400 font-bold mt-0.5">•</span>
                                <span>
                                  <strong className="font-semibold text-neutral-950">
                                    {label}:
                                  </strong>
                                  {rest && <span className="text-neutral-800 ml-1.5">{rest}</span>}
                                </span>
                              </div>
                              {subLines.length > 0 && (
                                <ul className="pl-5 space-y-1 text-xs text-neutral-700">
                                  {subLines.map((sub, sIdx) => (
                                    <li key={sIdx} className="flex items-start gap-2">
                                      <span className="text-neutral-400 font-medium select-none">–</span>
                                      <span>{sub.replace(/^[-•*–]\s*/, "")}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </li>
                          );
                        }

                        const bulletStr = String(bullet);
                        const colonIdx = bulletStr.indexOf(":");
                        let label = "";
                        let text = bulletStr;
                        if (colonIdx > 0 && colonIdx < 35) {
                          label = bulletStr.slice(0, colonIdx).trim();
                          text = bulletStr.slice(colonIdx + 1).trim();
                        } else {
                          const defaultLabels = ["What they do", "Model", "Common problems", "Call angle", "EMS & Data Protection"];
                          label = defaultLabels[idx] || "";
                        }

                        return (
                          <li key={idx} className="flex items-start gap-2.5">
                            <span className="text-neutral-400 font-bold mt-0.5">•</span>
                            <span>
                              {label ? (
                                <>
                                  <strong className="font-semibold text-neutral-950">
                                    {label}:
                                  </strong>{" "}
                                  <span className="text-neutral-800">{text}</span>
                                </>
                              ) : (
                                <span className="text-neutral-800">{bulletStr}</span>
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <div className="py-8 text-center flex flex-col items-center justify-center space-y-3">
                    <p className="text-xs text-neutral-500 font-medium">
                      {loadError || "Briefing ready to generate."}
                    </p>
                    <button
                      onClick={() => loadData()}
                      disabled={loading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-neutral-200 rounded-lg text-xs font-semibold text-neutral-800 hover:bg-neutral-50 shadow-2xs transition cursor-pointer"
                    >
                      <RotateCcw className={`w-3.5 h-3.5 text-neutral-600 ${loading ? "animate-spin" : ""}`} />
                      <span>Retry Briefing</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Notes & Outcome Workflow (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-neutral-700" />
                    <h3 className="text-sm font-bold text-neutral-950">
                      Call Notes & Follow-Up
                    </h3>
                  </div>
                  {outcomeSuccessMessage && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 animate-in fade-in">
                      ✓ {outcomeSuccessMessage}
                    </span>
                  )}
                </div>

                {/* Notes Input */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-neutral-700">
                    Call Summary / Conversation Notes
                  </label>
                  <textarea
                    ref={textareaRef}
                    value={noteText}
                    onChange={handleNoteInput}
                    rows={4}
                    placeholder="Type notes from your conversation here (what they said, pain points, next steps)..."
                    className="w-full px-3.5 py-2.5 text-xs border border-neutral-200 rounded-xl focus:outline-none focus:border-neutral-400 bg-neutral-50/40 focus:bg-white text-neutral-900 leading-relaxed font-sans resize-y min-h-[110px] transition-all"
                  />
                </div>

                {/* Outcome Presets Selector */}
                <div className="space-y-2 pt-2 border-t border-neutral-100">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-800">
                      Select Follow-Up Outcome:
                    </span>
                    <span className="text-[10px] text-neutral-400">
                      Schedules callback
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {OUTCOMES.map((item, idx) => {
                      const isSelected = selectedOutcome === item.id;
                      const Icon = item.icon;
                      const isLastOdd = idx === OUTCOMES.length - 1 && OUTCOMES.length % 2 !== 0;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedOutcome(item.id as any)}
                          className={`p-2.5 text-left rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                            isLastOdd ? "col-span-2" : ""
                          } ${
                            isSelected
                              ? "border-neutral-900 bg-neutral-900 text-white shadow-xs"
                              : "border-neutral-200 hover:border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full mb-1">
                            <div className="flex items-center gap-1.5">
                              <Icon className={`w-3.5 h-3.5 ${isSelected ? "text-white" : item.color}`} />
                              <span className="text-xs font-semibold">{item.label}</span>
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          </div>
                          <div className={`text-[11px] ${isSelected ? "text-neutral-300" : "text-neutral-500"}`}>
                            {item.sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Calendar & Quick Presets Picker */}
                  {selectedOutcome === "custom" && (
                    <div className="p-3.5 bg-neutral-50/90 border border-neutral-200 rounded-xl space-y-3 animate-in fade-in">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
                          <Calendar className="w-3.5 h-3.5 text-purple-600" />
                          <span>Callback Calendar</span>
                        </div>
                        {customDateTime && (
                          <span className="text-[11px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 font-mono">
                            {new Date(customDateTime).toLocaleDateString("en-US", { weekday: 'short', month: 'short', day: 'numeric' })} at {new Date(customDateTime).toLocaleTimeString("en-US", { hour: 'numeric', minute: '2-digit' })}
                          </span>
                        )}
                      </div>

                      {/* Quick Shortcut Buttons */}
                      <div className="space-y-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                          Quick Presets:
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() + 1);
                              d.setHours(9, 0, 0, 0);
                              setCustomDateTime(formatDateTimeLocal(d));
                            }}
                            className="px-2 py-1.5 text-[11px] font-medium bg-white hover:bg-neutral-100 border border-neutral-200 rounded-lg text-neutral-700 transition cursor-pointer text-center"
                          >
                            Tomorrow 9 AM
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() + 1);
                              d.setHours(14, 0, 0, 0);
                              setCustomDateTime(formatDateTimeLocal(d));
                            }}
                            className="px-2 py-1.5 text-[11px] font-medium bg-white hover:bg-neutral-100 border border-neutral-200 rounded-lg text-neutral-700 transition cursor-pointer text-center"
                          >
                            Tomorrow 2 PM
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() + 3);
                              d.setHours(10, 0, 0, 0);
                              setCustomDateTime(formatDateTimeLocal(d));
                            }}
                            className="px-2 py-1.5 text-[11px] font-medium bg-white hover:bg-neutral-100 border border-neutral-200 rounded-lg text-neutral-700 transition cursor-pointer text-center"
                          >
                            In 3 Days 10 AM
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              const day = d.getDay();
                              const diff = d.getDate() + ((1 + 7 - day) % 7 || 7);
                              d.setDate(diff);
                              d.setHours(10, 0, 0, 0);
                              setCustomDateTime(formatDateTimeLocal(d));
                            }}
                            className="px-2 py-1.5 text-[11px] font-medium bg-white hover:bg-neutral-100 border border-neutral-200 rounded-lg text-neutral-700 transition cursor-pointer text-center"
                          >
                            Next Mon 10 AM
                          </button>
                        </div>
                      </div>

                      {/* Precise Date & Time Input with Interactive Calendar Trigger */}
                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-neutral-200/60">
                        <div>
                          <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                            Pick Date:
                          </label>
                          <input
                            type="date"
                            min={new Date().toISOString().split("T")[0]}
                            value={customDateTime ? customDateTime.split("T")[0] : ""}
                            onChange={(e) => {
                              const newDate = e.target.value;
                              const currentTime = customDateTime ? customDateTime.split("T")[1] || "10:00" : "10:00";
                              setCustomDateTime(`${newDate}T${currentTime}`);
                            }}
                            onClick={(e) => {
                              try {
                                (e.currentTarget as any).showPicker?.();
                              } catch {}
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-200 rounded-lg font-mono text-neutral-900 focus:outline-none focus:border-neutral-400 cursor-pointer"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                            Pick Time:
                          </label>
                          <input
                            type="time"
                            value={customDateTime ? (customDateTime.split("T")[1] || "10:00").slice(0, 5) : "10:00"}
                            onChange={(e) => {
                              const currentDate = customDateTime ? customDateTime.split("T")[0] : new Date().toISOString().split("T")[0];
                              setCustomDateTime(`${currentDate}T${e.target.value}`);
                            }}
                            onClick={(e) => {
                              try {
                                (e.currentTarget as any).showPicker?.();
                              } catch {}
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-200 rounded-lg font-mono text-neutral-900 focus:outline-none focus:border-neutral-400 cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Primary Action: Done / Save Call Button */}
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={isSubmittingOutcome || (selectedOutcome === "custom" && !customDateTime)}
                    onClick={handleSaveAndDone}
                    className={`w-full h-11 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 select-none ${
                      selectedOutcome === "dnc"
                        ? "bg-rose-700 hover:bg-rose-800"
                        : selectedOutcome === "dead_number"
                        ? "bg-neutral-800 hover:bg-neutral-900"
                        : selectedOutcome === "converted"
                        ? "bg-emerald-700 hover:bg-emerald-800"
                        : "bg-neutral-900 hover:bg-black"
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>
                      {isSubmittingOutcome
                        ? "Saving..."
                        : selectedOutcome === "dnc"
                        ? "Done / Mark Do Not Call"
                        : selectedOutcome === "dead_number"
                        ? "Done / Mark Dead Number"
                        : selectedOutcome === "converted"
                        ? "Done / Mark Demo Booked"
                        : "Done / Save Call"}
                    </span>
                  </button>
                </div>

                {/* Notes History If Present */}
                {notesHistory.length > 0 && (
                  <div className="pt-3 border-t border-neutral-100 space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                      Past Notes ({notesHistory.length})
                    </span>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {notesHistory.map((n, i) => (
                        <div
                          key={n.id || i}
                          className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/80 text-xs space-y-0.5"
                        >
                          <div className="flex items-center justify-between text-neutral-500 font-medium">
                            <span className="font-semibold text-neutral-800">{n.sdr_name || "SDR"}</span>
                            <span className="text-[10px] text-neutral-400">
                              {new Date(n.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-neutral-700 text-[11px] leading-relaxed">{n.text}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

          </div>
        </div>

        {/* Compact Bottom Footer Slab */}
        <div className="px-6 py-3 border-t border-neutral-100 bg-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs text-neutral-500">
              Active Rep: <strong className="text-neutral-900">{currentUser?.name || "Unassigned"}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs border border-neutral-200 rounded-lg text-neutral-700 hover:text-neutral-900 hover:bg-neutral-50 font-medium transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Schedule Demo Modal */}
      {isScheduleModalOpen && currentUser && (
        <SDRScheduleMeetingModal
          isOpen={isScheduleModalOpen}
          lead={lead}
          sdrUser={currentUser}
          onClose={() => setIsScheduleModalOpen(false)}
          onMeetingScheduled={(meeting) => {
            if (onCallCompleted && lead) {
              onCallCompleted({
                ...lead,
                call_status: "converted",
                priority: "high",
                last_contacted_at: new Date().toISOString(),
              });
            }
          }}
        />
      )}
    </div>
  );
}
