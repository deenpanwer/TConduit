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
  UserCheck,
  Ban,
  ChevronDown,
  Video,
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

export function SDRModal({
  lead,
  currentUser,
  isOpen,
  onClose,
  onOpenSMS,
  onOpenEmail,
  onCallCompleted,
}: SDRModalProps) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [battlecard, setBattlecard] = useState<SDRBattlecard | null>(null);
  const [weather, setWeather] = useState<SDRWeatherIntel | null>(null);
  const [realtimeClock, setRealtimeClock] = useState<string>("");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isCalling, setIsCalling] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);

  const handleCloudTalkCall = (phone?: string) => {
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

    // Trigger tel: which routes to CloudTalk Desktop App or Click-to-Call Extension
    const a = document.createElement("a");
    a.href = `tel:${clean}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // Log call attempt in Firestore
    if (currentUser?.id && lead) {
      logSDRCall({
        sdrId: currentUser.id,
        sdrName: currentUser.name || "SDR Rep",
        leadId: lead.id,
        contactName: lead.fullName || "Contact",
        companyName: lead.companyName || "Unknown",
        phone: clean,
        outcome: "dialed",
        notes: "Outbound call dialed via CloudTalk from SDR Detail Modal",
      }).catch((err) => {
        console.warn("Call logging error:", err);
      });
    }
  };

  // Call Notes & Outcome State
  const [noteText, setNoteText] = useState("");
  const [isSubmittingOutcome, setIsSubmittingOutcome] = useState(false);
  const [outcomeSuccessMessage, setOutcomeSuccessMessage] = useState<string | null>(null);
  const [showOutcomePresets, setShowOutcomePresets] = useState(false);
  const [customDateTime, setCustomDateTime] = useState("");
  const [showCustomDateInput, setShowCustomDateInput] = useState(false);
  const [notesHistory, setNotesHistory] = useState<SDRLeadNote[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
    setShowOutcomePresets(false);
    setShowCustomDateInput(false);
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

  const handleRecordOutcome = async (
    outcome: "no_answer_2d" | "callback_7d" | "not_interested_30d" | "custom" | "converted",
    customDate?: string
  ) => {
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
        outcome,
        customDate: customDate || customDateTime,
      });

      if (res.success && res.updatedLead) {
        setNotesHistory(res.updatedLead.notes || []);
        setNoteText("");
        setShowOutcomePresets(false);
        setShowCustomDateInput(false);

        let outcomeLabel = "Call recorded";
        if (outcome === "no_answer_2d") outcomeLabel = "Scheduled callback in 2 days";
        else if (outcome === "callback_7d") outcomeLabel = "Scheduled callback in 7 days";
        else if (outcome === "not_interested_30d") outcomeLabel = "Recycled to 30-day follow-up";
        else if (outcome === "custom") outcomeLabel = "Custom callback scheduled";
        else if (outcome === "converted") outcomeLabel = "Marked converted / demo booked";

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
            outcome,
            notes: noteText.trim() || `Outcome: ${outcomeLabel}`,
          }).catch(() => {});
        }

        // Smooth transition: close after brief feedback
        setTimeout(() => {
          onClose();
        }, 1100);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-[96vw] max-w-4xl max-h-[92vh] bg-white border border-neutral-200 rounded-xl shadow-2xl flex flex-col overflow-hidden text-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Slab */}
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between bg-white shrink-0">
          {/* Left: Contact Info */}
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold tracking-tight text-neutral-900">
                {lead.fullName}
              </h2>
              <span className="text-xs uppercase tracking-wider font-semibold text-neutral-600 border border-neutral-200 px-2.5 py-0.5 rounded bg-neutral-50">
                {lead.title}
              </span>
            </div>
            <div className="flex items-center gap-3 text-sm text-neutral-600">
              <span className="font-semibold text-neutral-800">{lead.companyName}</span>

              {/* Phone & Actions */}
              {lead.phone && (
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-neutral-800">
                    <Phone className="w-3.5 h-3.5 text-neutral-400" />
                    <span className="font-medium">{lead.phone}</span>
                    <button
                      onClick={() => handleCopy(lead.phone, "phone")}
                      title="Copy phone number"
                      className="p-1 text-neutral-400 hover:text-neutral-900 transition-colors"
                    >
                      {copiedField === "phone" ? (
                        <Check className="w-3.5 h-3.5 text-neutral-900" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* CloudTalk Call Button */}
                  <button
                    onClick={() => handleCloudTalkCall(lead.phone)}
                    title="Call via CloudTalk (Desktop App & Web Dialer)"
                    className="px-2.5 py-0.5 border border-emerald-200 hover:border-emerald-300 text-xs font-semibold text-emerald-800 hover:text-emerald-900 rounded bg-emerald-50 hover:bg-emerald-100 transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <PhoneCall className="w-3 h-3 text-emerald-600" />
                    <span>{isCalling ? "Dialing..." : "Call"}</span>
                  </button>

                  {/* CloudTalk Web Dialer Popout Shortcut */}
                  <button
                    onClick={() => {
                      let clean = lead.phone.replace(/[^\d+]/g, "");
                      if (!clean.startsWith("+")) {
                        clean = clean.length === 10 ? `+1${clean}` : `+${clean}`;
                      }
                      try {
                        navigator.clipboard.writeText(clean);
                      } catch {}
                      window.open(
                        "https://phone.cloudtalk.io",
                        "_blank",
                        "noopener,noreferrer,width=440,height=740"
                      );
                    }}
                    title="Open CloudTalk Online Web Dialer (phone.cloudtalk.io)"
                    className="px-2 py-0.5 border border-neutral-200 hover:border-neutral-300 text-[11px] font-semibold text-neutral-600 hover:text-neutral-900 rounded bg-white hover:bg-neutral-50 transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Web Dialer</span>
                    <ExternalLink className="w-2.5 h-2.5 text-neutral-400" />
                  </button>

                  {/* SMS Button */}
                  {onOpenSMS && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenSMS(lead);
                      }}
                      className="px-2 py-0.5 border border-neutral-200 hover:border-neutral-300 text-xs font-semibold text-neutral-700 hover:text-neutral-900 rounded bg-white hover:bg-neutral-50 transition-colors"
                    >
                      SMS
                    </button>
                  )}

                  {/* Email Button */}
                  {onOpenEmail && lead.email && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenEmail(lead);
                      }}
                      className="px-2 py-0.5 border border-neutral-200 hover:border-neutral-300 text-xs font-semibold text-neutral-700 hover:text-neutral-900 rounded bg-white hover:bg-neutral-50 transition-colors inline-flex items-center gap-1"
                    >
                      <Mail className="w-3 h-3 text-neutral-500" />
                      <span>Email</span>
                    </button>
                  )}

                  {/* Schedule Demo (Google Meet) Button */}
                  {lead.email && currentUser && (
                    <button
                      onClick={() => setIsScheduleModalOpen(true)}
                      title="Schedule Google Meet Demo with Kaayf Khan as Host"
                      className="px-2.5 py-0.5 border border-violet-200 hover:border-violet-300 text-xs font-semibold text-violet-800 hover:text-violet-900 rounded bg-violet-50 hover:bg-violet-100 transition-colors inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Video className="w-3 h-3 text-violet-600" />
                      <span>Schedule Demo</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: Highly-Readable Realtime Clock, Time of Day, Weather & Close */}
          <div className="flex items-center gap-6">
            <div className="text-right">
              <div className="flex items-center justify-end gap-2.5">
                {displayTime ? (
                  <span className="font-mono text-lg font-bold text-neutral-950 tracking-tight">
                    {displayTime}
                  </span>
                ) : (
                  <span className="text-xs text-neutral-400 font-mono">Local time...</span>
                )}
                {timeOfDay && (
                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 bg-neutral-100 border border-neutral-200 px-2 py-0.5 rounded">
                    {timeOfDay}
                  </span>
                )}
                {tempF !== null && tempF !== undefined && (
                  <>
                    <span className="text-neutral-300 font-bold">•</span>
                    <span className="text-base font-semibold text-neutral-900">
                      {tempF}°F / {tempC}°C
                    </span>
                    <span title={weather?.condition || "Weather"}>
                      {getWeatherIcon(weather?.condition || "", isDay)}
                    </span>
                  </>
                )}
              </div>
              <div className="text-xs font-medium text-neutral-500 flex items-center justify-end gap-1.5 mt-0.5">
                <span>{[lead.city, lead.state].filter(Boolean).join(", ") || "Location"}</span>
                {weather?.condition && <span>• {weather.condition}</span>}
              </div>
            </div>

            {/* Modal Close Button */}
            <button
              onClick={onClose}
              className="p-1.5 rounded text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-white">
          {/* Section 1: AI Battlecard */}
          {loading ? (
            <div className="border border-neutral-200 rounded-xl p-6 space-y-3 bg-neutral-50/50">
              <div className="h-4 w-32 bg-neutral-200 rounded animate-pulse" />
              <div className="h-4 w-5/6 bg-neutral-200 rounded animate-pulse" />
              <div className="h-4 w-4/6 bg-neutral-200 rounded animate-pulse" />
              <div className="h-4 w-3/6 bg-neutral-200 rounded animate-pulse" />
            </div>
          ) : battlecard && battlecard.bullets && battlecard.bullets.length > 0 ? (
            <div className="border border-neutral-200 rounded-xl p-6 bg-neutral-50/40 space-y-4">
              <ul className="space-y-3 text-[15px] text-neutral-900 leading-normal">
                {battlecard.bullets.map((bullet, idx) => {
                  if (typeof bullet === "object" && bullet !== null) {
                    const label = (bullet as any).label || "Common problems";
                    const items: string[] = (bullet as any).items || (bullet as any).subBullets || [];
                    return (
                      <li key={idx} className="space-y-1.5">
                        <div className="flex items-start gap-2.5">
                          <span className="text-neutral-400 font-bold mt-0.5">•</span>
                          <strong className="font-semibold text-neutral-950">
                            {label}:
                          </strong>
                        </div>
                        {items.length > 0 && (
                          <ul className="pl-6 space-y-1 text-[14px] text-neutral-700">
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
                        <div className="flex items-start gap-2.5">
                          <span className="text-neutral-400 font-bold mt-0.5">•</span>
                          <span>
                            <strong className="font-semibold text-neutral-950">
                              {label}:
                            </strong>
                            {rest && <span className="text-neutral-800 ml-1.5">{rest}</span>}
                          </span>
                        </div>
                        {subLines.length > 0 && (
                          <ul className="pl-6 space-y-1 text-[14px] text-neutral-700">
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
            <div className="py-10 text-center flex flex-col items-center justify-center space-y-3 border border-neutral-200 rounded-xl bg-neutral-50/50">
              <p className="text-sm text-neutral-600 font-medium">
                {loadError || "Could not generate AI briefing. Please try again."}
              </p>
              <button
                onClick={() => loadData()}
                disabled={loading}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 border border-neutral-300 hover:border-neutral-400 rounded-lg text-xs font-semibold text-neutral-800 hover:text-neutral-950 bg-white hover:bg-neutral-50 shadow-xs transition-all cursor-pointer"
              >
                <RotateCcw className={`w-3.5 h-3.5 text-neutral-600 ${loading ? "animate-spin" : ""}`} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Section 2: Call Notes & "Done with Call" Workflow */}
          <div className="border border-neutral-200 rounded-xl p-5 bg-white space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-md bg-neutral-100 flex items-center justify-center text-neutral-700">
                  <Clock className="w-3.5 h-3.5" />
                </div>
                <h3 className="text-sm font-bold text-neutral-900">
                  Call Notes & Outcome
                </h3>
              </div>

              {outcomeSuccessMessage && (
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200 animate-in fade-in">
                  ✓ {outcomeSuccessMessage}
                </span>
              )}
            </div>

            {/* Existing Chronological Notes History */}
            {notesHistory.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Notes History ({notesHistory.length})
                </div>
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  {notesHistory.map((n, i) => (
                    <div
                      key={n.id || i}
                      className="p-3 rounded-lg bg-neutral-50 border border-neutral-200/80 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-neutral-500 font-medium">
                        <span className="font-semibold text-neutral-800">
                          {n.sdr_name || "SDR"}
                        </span>
                        <div className="flex items-center gap-2">
                          {n.call_outcome && (
                            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-neutral-200/80 text-neutral-700">
                              {n.call_outcome.replace(/_/g, " ")}
                            </span>
                          )}
                          <span className="text-[10px] text-neutral-400">
                            {new Date(n.created_at).toLocaleDateString()} at{" "}
                            {new Date(n.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                      </div>
                      <p className="text-neutral-700 leading-relaxed">{n.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Auto-expanding Textarea for taking new notes */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-neutral-700">
                New Note / Call Summary
              </label>
              <textarea
                ref={textareaRef}
                value={noteText}
                onChange={handleNoteInput}
                rows={2}
                placeholder="Type note details here (auto-expands as you type)..."
                className="w-full px-3.5 py-2.5 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-neutral-400 bg-neutral-50/40 focus:bg-white text-neutral-900 leading-relaxed font-sans resize-none transition-all"
              />
            </div>

            {/* Outcome Presets Section */}
            <div className="pt-2 border-t border-neutral-100 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-800">
                  Select Call Outcome Preset:
                </span>
                <span className="text-[11px] text-neutral-400">
                  Automatically schedules follow-up in Cockpit
                </span>
              </div>

              {/* Preset Buttons Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={isSubmittingOutcome}
                  onClick={() => handleRecordOutcome("no_answer_2d")}
                  className="p-2.5 text-left border border-neutral-200 hover:border-neutral-300 rounded-lg bg-white hover:bg-neutral-50 transition-colors group cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center gap-1.5 text-neutral-900 font-semibold text-xs mb-0.5">
                    <PhoneOff className="w-3.5 h-3.5 text-neutral-500" />
                    <span>Didn't Pick</span>
                  </div>
                  <div className="text-[11px] text-neutral-500">+2 days callback</div>
                </button>

                <button
                  type="button"
                  disabled={isSubmittingOutcome}
                  onClick={() => handleRecordOutcome("callback_7d")}
                  className="p-2.5 text-left border border-neutral-200 hover:border-neutral-300 rounded-lg bg-white hover:bg-neutral-50 transition-colors group cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center gap-1.5 text-neutral-900 font-semibold text-xs mb-0.5">
                    <Clock className="w-3.5 h-3.5 text-blue-600" />
                    <span>Busy / Call Later</span>
                  </div>
                  <div className="text-[11px] text-neutral-500">+7 days callback</div>
                </button>

                <button
                  type="button"
                  disabled={isSubmittingOutcome}
                  onClick={() => handleRecordOutcome("not_interested_30d")}
                  className="p-2.5 text-left border border-neutral-200 hover:border-neutral-300 rounded-lg bg-white hover:bg-neutral-50 transition-colors group cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center gap-1.5 text-neutral-900 font-semibold text-xs mb-0.5">
                    <Ban className="w-3.5 h-3.5 text-neutral-400" />
                    <span>Not Interested</span>
                  </div>
                  <div className="text-[11px] text-neutral-500">+30 days cold recycle</div>
                </button>

                <button
                  type="button"
                  disabled={isSubmittingOutcome}
                  onClick={() => setShowCustomDateInput(!showCustomDateInput)}
                  className={`p-2.5 text-left border rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                    showCustomDateInput
                      ? "border-neutral-900 bg-neutral-50"
                      : "border-neutral-200 hover:border-neutral-300 bg-white hover:bg-neutral-50"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-neutral-900 font-semibold text-xs mb-0.5">
                    <Calendar className="w-3.5 h-3.5 text-purple-600" />
                    <span>Custom Time</span>
                  </div>
                  <div className="text-[11px] text-neutral-500">Pick exact date/hour</div>
                </button>
              </div>

              {/* Custom Date Picker Expansion */}
              {showCustomDateInput && (
                <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-lg flex items-center gap-3 animate-in fade-in">
                  <div className="flex-1">
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Choose Follow-Up Date & Time:
                    </label>
                    <input
                      type="datetime-local"
                      value={customDateTime}
                      onChange={(e) => setCustomDateTime(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-neutral-200 rounded font-mono text-neutral-900 focus:outline-none focus:border-neutral-400"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isSubmittingOutcome || !customDateTime}
                    onClick={() => handleRecordOutcome("custom", customDateTime)}
                    className="mt-4 px-4 py-1.5 bg-neutral-900 hover:bg-black text-white text-xs font-semibold rounded transition-colors disabled:opacity-40"
                  >
                    Save Custom
                  </button>
                </div>
              )}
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
