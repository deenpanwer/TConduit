'use server';

import { createClient } from "@supabase/supabase-js";
import { mistral } from "@ai-sdk/mistral";
import { generateText } from "ai";
import { GoogleGenerativeAI } from "@google/generative-ai";
import nodemailer from "nodemailer";
import { getFirebaseAdmin } from "@/lib/firebase-admin";
import {
  SDRLead,
  SDRWeatherIntel,
  SDRBattlecard,
  SDRBulletItem,
  DomainTrafficIntel,
  SDRUser,
  SDRLeadNote,
  SDREmailMessage,
  SDRScheduledMeeting,
  SDRCallLog,
  SDRSentSMS,
  SDR_TARGET_INDUSTRIES,
  SDRChatMessage,
} from "@/components/sdr/types";
import {
  getServiceAccountCredentials,
  sendWorkspaceEmail,
  createWorkspaceMeeting,
  verifyWorkspaceDelegation,
  DEFAULT_HOST_EMAIL,
} from "@/lib/google-workspace";

function getSupabaseClient() {
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.LEADS_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    "";
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.LEADS_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "";

  if (!supabaseUrl || !supabaseKey) {
    throw new Error("Supabase credentials are not configured in environment variables.");
  }

  return createClient(supabaseUrl, supabaseKey);
}

function mapLeadRow(row: any): SDRLead {
  const firstName = row["First Name"] || row.first_name || "";
  const lastName = row["Last Name"] || row.last_name || "";
  const fullName = `${firstName} ${lastName}`.trim() || "Unknown Contact";

  let parsedContext = row.context;
  if (typeof parsedContext === "string") {
    try {
      parsedContext = JSON.parse(parsedContext);
    } catch {
      parsedContext = {};
    }
  }

  let parsedWebsiteData = row.website_data;
  if (typeof parsedWebsiteData === "string") {
    try {
      parsedWebsiteData = JSON.parse(parsedWebsiteData);
    } catch {
      parsedWebsiteData = {};
    }
  }

  let parsedDomainData = row.domain_data;
  if (typeof parsedDomainData === "string") {
    try {
      parsedDomainData = JSON.parse(parsedDomainData);
    } catch {
      parsedDomainData = {};
    }
  }

  let parsedLinkedinData = row.linkedin_data;
  if (typeof parsedLinkedinData === "string") {
    try {
      parsedLinkedinData = JSON.parse(parsedLinkedinData);
    } catch {
      parsedLinkedinData = {};
    }
  }

  let parsedNotes: SDRLeadNote[] = [];
  if (Array.isArray(row.notes)) {
    parsedNotes = row.notes;
  } else if (typeof row.notes === "string") {
    try {
      parsedNotes = JSON.parse(row.notes);
    } catch {
      parsedNotes = [];
    }
  }

  const phoneLineType = (row.phone_line_type || "").toLowerCase().trim();
  const phoneVerificationStatus = row.phone_verification_status || null;
  const phoneCarrier = row.phone_carrier || null;

  let priority = row.priority;
  if (!priority || priority === "normal") {
    if (phoneLineType === "mobile") {
      priority = "high";
    }
  }

  return {
    id: row.id,
    idx: row.idx,
    firstName,
    lastName,
    fullName,
    title: row["Title"] || row.title || "Executive",
    companyName: row["Company Name"] || row.company_name || row.company || "Unknown Company",
    phone: row["Phone"] || row.phone || "",
    phone_verification_status: phoneVerificationStatus,
    phone_line_type: phoneLineType || null,
    phone_carrier: phoneCarrier,
    email: row["Email"] || row.email || "",
    webAddress: row["Web Address"] || row.web_address || row.domain || "",
    domain: row.domain || row["Web Address"] || "",
    city: row["Primary City"] || row.primary_city || row.city || "",
    state: row["Primary State"] || row.primary_state || row.state || "",
    zip: row["ZIP Code"] || row.zip_code || row.zip || "",
    country: row["Country"] || row.country || "USA",
    industry: row["Industry"] || row.industry || "",
    subIndustry: row["Sub Industry"] || row.sub_industry || "",
    revenue: row["Revenue"] || row.revenue || "",
    employee: row["Employee"] || row.employee || "",
    domainAgeYears: row.domain_age_years ?? null,
    context: parsedContext || {},
    websiteData: parsedWebsiteData || {},
    domainData: parsedDomainData || {},
    linkedinData: parsedLinkedinData || {},
    contextStatus: row.context_status || "pending",
    raw: row,
    assigned_sdr_id: row.assigned_sdr_id || null,
    assigned_sdr_name: row.assigned_sdr_name || null,
    assigned_at: row.assigned_at || null,
    call_status: row.call_status || "new",
    next_followup_at: row.next_followup_at || null,
    followup_preset: row.followup_preset || null,
    last_contacted_at: row.last_contacted_at || null,
    priority: priority || "normal",
    notes: parsedNotes,
  };
}

export async function getSDRLeads(): Promise<SDRLead[]> {
  try {
    const supabase = getSupabaseClient();

    const { data, error } = await supabase
      .from("leads")
      .select("*")
      .order("id", { ascending: true })
      .limit(50);

    if (error) {
      console.error("[SDR Actions] Supabase error:", error);
      throw new Error(error.message || "Failed to query leads table.");
    }

    return (data || []).map(mapLeadRow);
  } catch (err: any) {
    console.error("[SDR Actions] getSDRLeads failed:", err);
    throw err;
  }
}

function getWmoCondition(code: number): string {
  if (code === 0) return "Clear";
  if (code === 1) return "Mainly Clear";
  if (code === 2) return "Partly Cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Foggy";
  if (code >= 51 && code <= 55) return "Light Drizzle";
  if (code >= 61 && code <= 65) return "Rainy";
  if (code >= 71 && code <= 77) return "Snowy";
  if (code >= 80 && code <= 82) return "Rain Showers";
  if (code >= 95) return "Thunderstorm";
  return "Clear";
}

export async function getSDRWeather(city: string, state?: string): Promise<SDRWeatherIntel | null> {
  if (!city) return null;
  try {
    const searchQuery = state ? `${city}, ${state}` : city;
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      searchQuery
    )}&count=1&language=en&format=json`;

    const geoRes = await fetch(geoUrl, { next: { revalidate: 3600 } });
    if (!geoRes.ok) return null;

    const geoData = await geoRes.json();
    const result = geoData.results?.[0];
    if (!result) return null;

    const { latitude, longitude, timezone } = result;
    const tzParam = timezone ? encodeURIComponent(timezone) : "auto";
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&temperature_unit=fahrenheit&timezone=${tzParam}`;

    const weatherRes = await fetch(weatherUrl, { next: { revalidate: 600 } });
    if (!weatherRes.ok) return null;

    const weatherData = await weatherRes.json();
    const current = weatherData.current;
    const tempF = Math.round(current?.temperature_2m ?? 70);
    const condition = getWmoCondition(current?.weather_code ?? 0);

    let localTimeFormatted = "";
    try {
      if (timezone) {
        localTimeFormatted = new Intl.DateTimeFormat("en-US", {
          timeZone: timezone,
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }).format(new Date());
      }
    } catch {
      localTimeFormatted = "";
    }

    const cleanLocation = `${city}${state ? `, ${state}` : ""}`;
    const formattedSummary = [
      cleanLocation,
      localTimeFormatted,
      `${tempF}°F, ${condition}`,
    ]
      .filter(Boolean)
      .join(" • ");

    return {
      temperature: tempF,
      condition,
      localTime: localTimeFormatted,
      timezone,
      formattedSummary,
    };
  } catch (err) {
    console.warn("[SDR Actions] getSDRWeather error:", err);
    return null;
  }
}

export async function fetchDomainTraffic(domainInput: string): Promise<DomainTrafficIntel> {
  let cleanDomain = (domainInput || "").trim().toLowerCase();
  cleanDomain = cleanDomain.replace(/^(https?:\/\/)?(www\.)?/, "").split("/")[0].split("?")[0].split(":")[0];

  if (!cleanDomain || cleanDomain.includes("localhost") || !cleanDomain.includes(".")) {
    return {
      globalRank: null,
      trafficTier: "Regional / Local SMB (Unranked)",
      monthlyVisitsEstimate: "Below Top 1M threshold",
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`https://tranco-list.eu/api/ranks/domain/${encodeURIComponent(cleanDomain)}`, {
      signal: controller.signal,
      next: { revalidate: 86400 },
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json();
      const latestRank = data.ranks?.[0]?.rank;
      if (typeof latestRank === "number") {
        if (latestRank <= 100000) {
          return {
            globalRank: latestRank,
            trafficTier: `Top 100K Global (#${latestRank.toLocaleString()})`,
            monthlyVisitsEstimate: "High Traffic (Top 100K Global)",
          };
        } else if (latestRank <= 500000) {
          return {
            globalRank: latestRank,
            trafficTier: `Top 500K Global (#${latestRank.toLocaleString()})`,
            monthlyVisitsEstimate: "Established Traffic (Top 500K Global)",
          };
        } else if (latestRank <= 1000000) {
          return {
            globalRank: latestRank,
            trafficTier: `Top 1M Global (#${latestRank.toLocaleString()})`,
            monthlyVisitsEstimate: "Moderate Traffic (Top 1M Global)",
          };
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  return {
    globalRank: null,
    trafficTier: "Regional / Local SMB (Unranked)",
    monthlyVisitsEstimate: "Below Top 1M threshold",
  };
}

export async function crawlDomainPages(domainOrUrl: string): Promise<{
  pages: Array<{ url: string; pageType: string; title: string }>;
  pageCount: number;
}> {
  let raw = (domainOrUrl || "").trim();
  if (!raw) return { pages: [], pageCount: 0 };

  let cleanDomain = raw
    .replace(/^(https?:\/\/)?(www\.)?/, "")
    .split("/")[0]
    .split("?")[0]
    .split(":")[0];
  if (!cleanDomain || !cleanDomain.includes(".")) {
    return { pages: [], pageCount: 0 };
  }

  const urlsToTry = [
    raw.startsWith("http") ? raw : `http://${cleanDomain}`,
    `https://${cleanDomain}`,
    `http://www.${cleanDomain}`,
    `https://www.${cleanDomain}`,
  ];

  let html = "";
  let finalBaseUrl = `http://${cleanDomain}`;

  for (const targetUrl of urlsToTry) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
        redirect: "follow",
        next: { revalidate: 86400 },
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const text = await res.text();
        if (text && text.length > 200) {
          html = text;
          finalBaseUrl = res.url || targetUrl;
          break;
        }
      }
    } catch {
      // Continue to next URL attempt
    }
  }

  if (!html) {
    return {
      pages: [{ url: `http://${cleanDomain}`, pageType: "home", title: "Homepage" }],
      pageCount: 1,
    };
  }

  const linkRegex = /<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const discoveredMap = new Map<string, { url: string; pageType: string; title: string }>();

  discoveredMap.set("/", {
    url: finalBaseUrl,
    pageType: "home",
    title: "Homepage",
  });

  let match: RegExpExecArray | null;
  let baseHost = cleanDomain;
  try {
    baseHost = new URL(finalBaseUrl).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    baseHost = cleanDomain;
  }

  while ((match = linkRegex.exec(html)) !== null) {
    const rawHref = match[1]?.trim();
    const rawInner = match[2]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

    if (
      !rawHref ||
      rawHref.startsWith("#") ||
      rawHref.startsWith("javascript:") ||
      rawHref.startsWith("mailto:") ||
      rawHref.startsWith("tel:")
    ) {
      continue;
    }

    try {
      const resolved = new URL(rawHref, finalBaseUrl);
      const linkHost = resolved.hostname.replace(/^www\./, "").toLowerCase();

      if (!linkHost.endsWith(baseHost)) {
        continue;
      }

      const pathname = resolved.pathname;
      if (
        /\.(css|js|png|jpe?g|gif|svg|webp|ico|pdf|zip|tar|gz|mp4|webm|avi|mov|woff2?|eot|ttf|otf)$/i.test(
          pathname
        )
      ) {
        continue;
      }

      const cleanKey = (pathname.replace(/\/+$/, "") || "/").toLowerCase();
      if (cleanKey === "/" || cleanKey === "") continue;

      let pageTitle = rawInner;
      if (!pageTitle || pageTitle.length > 50 || /^click\s+here/i.test(pageTitle)) {
        const slug = pathname.split("/").filter(Boolean).pop() || "Page";
        pageTitle = slug
          .replace(/[-_]+/g, " ")
          .replace(/\.[a-z0-9]+$/i, "")
          .replace(/\b\w/g, (c) => c.toUpperCase());
      }

      const lowerCombo = `${pathname} ${pageTitle}`.toLowerCase();
      let pageType = "page";
      if (/product|catalog|brochure|checks?|flyer|banner|poster/i.test(lowerCombo)) {
        pageType = "products";
      } else if (/service|capability|solutions|print/i.test(lowerCombo)) {
        pageType = "services";
      } else if (/about|mission|vision|policy|terms|privacy|general-info/i.test(lowerCombo)) {
        pageType = "about";
      } else if (/contact|ask|direction|location/i.test(lowerCombo)) {
        pageType = "contact";
      } else if (/quote|pricing|estimate|rate/i.test(lowerCombo)) {
        pageType = "quote";
      } else if (/application|career|employment|job|hiring/i.test(lowerCombo)) {
        pageType = "careers";
      } else if (/portal|login|signin|distributor|tax-exempt|account|history|order/i.test(lowerCombo)) {
        pageType = "portal";
      } else if (/blog|news|press|article/i.test(lowerCombo)) {
        pageType = "blog";
      }

      if (!discoveredMap.has(cleanKey) && discoveredMap.size < 40) {
        discoveredMap.set(cleanKey, {
          url: resolved.href,
          pageType,
          title: pageTitle || "Page",
        });
      }
    } catch {
      // Ignore invalid URL
    }
  }

  const pages = Array.from(discoveredMap.values());
  return {
    pages,
    pageCount: pages.length,
  };
}

export async function generateSDRPitch(lead: SDRLead, weather?: SDRWeatherIntel | null): Promise<SDRBattlecard | null> {
  const firstName = lead.firstName || "there";
  const fullName = lead.fullName || lead.firstName || "Executive";
  const title = lead.title || "CEO";
  const company = lead.companyName || "your company";
  const location = [lead.city, lead.state].filter(Boolean).join(", ");
  const industry = lead.industry || "Business Services";
  const subIndustry = lead.subIndustry || "";

  const websiteIntel = lead.websiteData || lead.context?.website_intel || {};
  const metaDesc = websiteIntel.meta_description || websiteIntel.metaDescription || "";
  const domainAge = lead.domainAgeYears || null;
  const weatherSummary = weather?.formattedSummary || "";

  // Extract scraped pages and subpage URLs
  const rawScrapedPages: any[] =
    websiteIntel.scraped_pages ||
    websiteIntel.scrapedPages ||
    websiteIntel.pages ||
    websiteIntel.subpages ||
    [];

  let mappedPages = rawScrapedPages
    .map((p: any) => ({
      url: typeof p === "string" ? p : p.url || "",
      pageType: typeof p === "string" ? "page" : p.pageType || p.type || "page",
      title: typeof p === "string" ? p : p.title || p.url || "Page",
    }))
    .filter((p) => Boolean(p.url));

  if (mappedPages.length === 0 && (lead.webAddress || lead.domain)) {
    const rootUrl = lead.webAddress?.startsWith("http")
      ? lead.webAddress
      : `https://${lead.webAddress || lead.domain}`;
    mappedPages = [{ url: rootUrl, pageType: "home", title: "Homepage" }];
  }

  const pageCount = mappedPages.length > 0 ? mappedPages.length : 1;

  // Fast non-blocking traffic intel
  const trafficIntel: DomainTrafficIntel = {
    globalRank: null,
    trafficTier: "Regional / Local SMB (Unranked)",
    monthlyVisitsEstimate: "Below Top 1M threshold",
  };

  const webPresenceInsight =
    pageCount >= 4
      ? `Active multi-page digital presence (${pageCount} subpages mapped). Actively investing in web acquisition.`
      : pageCount >= 2
      ? `Standard web presence (${pageCount} subpages mapped). Standard business footprint.`
      : `Thin / single-page web presence (${pageCount || 1} page detected). Likely relies heavily on offline operations, legacy workflows, or direct referrals.`;

  const pageUrlsList = mappedPages
    .map((p) => `[${p.pageType.toUpperCase()}]: ${p.url}`)
    .join("\n");

  // Gather all available raw business signals & context without spoon-feeding
  const additionalContext = [
    lead.context?.overview,
    lead.context?.summary,
    lead.context?.description,
    lead.context?.about,
    lead.context?.core_offerings,
    lead.raw?.Description,
    lead.raw?.description,
    lead.raw?.overview,
    lead.linkedinData?.description,
  ]
    .filter(Boolean)
    .join(" ");

  const systemPrompt = `You are an elite B2B sales intelligence analyst. You prepare concise, high-impact battlecards for outbound SDRs dialing executives.

YOUR MISSION:
Analyze the provided company information (company name, executive role, industry labels, location, website meta, web pages, company notes).
From this data, deduce the company's real-world business model, their actual day-to-day operational workflow, their specific workforce type, and their proprietary assets.

OUR PRODUCT CAPABILITIES:
1. EMS (Employee Management System): Tracks staff active work hours, software/app usage, focus time, and periodic random screenshot proof of work for office staff, machine/shift operators, and remote employees.
2. DLP (Data Loss Protection): Detects connected USB thumb drives, tracks downloaded files, and blocks staff from copying sensitive company files, quotes, client lists, bids, designs, or code to personal USB storage devices.

HOW TO THINK & DEDUCE (DO NOT USE PRE-SET TEMPLATES):
1. WHAT THEY DO & HOW THEY SELL:
   - Identify specifically what products, parts, equipment, or services they produce or sell.
   - Determine their sales/distribution model (e.g. B2B wholesale, custom job orders, commercial direct, contract fabrication).
2. COMMON INDUSTRY PROBLEMS (Universal pains that EVERY company in this industry faces daily):
   - Deduce 2 or 3 authentic, everyday operational headaches that this company and virtually EVERY company in this specific industry struggles with.
   - Frame them as the natural, real-world business pains that executives in this sector talk about:
     * Workflow & Order Bottlenecks: Custom jobs running behind schedule, production delays across shifts, or slow quote turnaround losing deals.
     * Labor & Shift Visibility: Inaccurate time tracking, shift handovers without clear job status, unverified contractor hours, or overtime creep.
     * Client & Asset Leakage: Customer contact lists, wholesale pricing sheets, custom tooling dies/drawings, or bids walking out the door with departing staff.
   - CRITICAL: Do NOT phrase problems using product feature buzzwords (e.g. do NOT say "verifying focus time on machines" or "protecting tab designs from USB"). State the genuine industry business dilemma in everyday words.
3. CALL ANGLE:
   - Craft a punchy, natural, conversational 1-sentence question that an SDR can read aloud to the executive.
   - Ground the question in their specific daily reality (e.g. asking how they check job/shift progress on the floor without walking around, or how they verify quote turnaround, or how they track remote contractor hours).
4. EMS & DATA PROTECTION:
   - State clearly how our platform helps THEM: Specifically name the actual staff roles being monitored (e.g. press operators, estimators, developers, recruiters, field staff) AND the exact proprietary assets protected from USB copying.

LANGUAGE & FORMATTING RULES:
- Use simple, direct, conversational 5th-grade English.
- Avoid all corporate jargon (no "exfiltration", "disparate silos", "orchestration", "friction", "deliverables").
- Maximum 15 words per bullet item.

OUTPUT JSON SCHEMA:
Return ONLY a valid JSON object with this exact structure:
{
  "whatTheyDo": "Specifically what they make, print, fabricate, or sell (max 12 words)",
  "model": "How they distribute/sell, e.g. B2B wholesale, custom orders (max 12 words)",
  "commonProblems": [
    "1st universal pain every company in this industry faces: workflow bottlenecks, job delays, or slow quotes (max 12 words)",
    "2nd universal pain every company in this industry faces: shift visibility, unverified hours, or labor creep (max 12 words)",
    "3rd universal pain every company in this industry faces: departing staff taking client lists, drawings, or pricing (max 12 words)"
  ],
  "callAngle": "Conversational question SDR can ask naming their specific operations or jobs (max 15 words)",
  "emsAndDataProtection": "Names their actual staff roles monitored AND exact proprietary assets protected from USB (max 15 words)"
}`;

  const userPrompt = `PROSPECT COMPANY DATA:
- Company Name: ${company}
- Executive: ${fullName} (${title})
- Industry: ${industry}
- Sub-Industry: ${subIndustry || "General"}
- Location: ${location || "USA"}
${lead.revenue ? `- Revenue: ${lead.revenue}` : ""}
${lead.employee ? `- Employees: ${lead.employee}` : ""}
${lead.webAddress || lead.domain ? `- Website: ${lead.webAddress || lead.domain}` : ""}
${metaDesc ? `- Website Description: ${metaDesc}` : ""}
${additionalContext ? `- Additional Company Context: ${additionalContext}` : ""}
${pageUrlsList ? `- Discovered Web Pages:\n${pageUrlsList.slice(0, 500)}` : ""}

Analyze this prospect's exact business and generate the personalized battlecard JSON now.
Make sure the "commonProblems" represent genuine, universal operational pains that EVERY company in this trade/industry struggles with daily.`;

  let parsedAI: any = null;

  // 1. Try Google Gemini with robust direct v1beta API call and model fallback
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    const geminiModels = ["gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-1.5-flash", "gemini-2.0-flash"];
    for (const gModel of geminiModels) {
      try {
        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${gModel}:generateContent?key=${geminiKey}`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);

        const res = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.3,
            },
          }),
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (candidateText) {
            const cleaned = candidateText.replace(/```json/gi, "").replace(/```/gi, "").trim();
            parsedAI = JSON.parse(cleaned);
            if (parsedAI) {
              break;
            }
          }
        } else {
          const errData = await res.json().catch(() => ({}));
          console.warn(`[SDR Actions] Gemini ${gModel} returned ${res.status}:`, errData?.error?.message || res.statusText);
        }
      } catch (gErr: any) {
        console.warn(`[SDR Actions] Gemini ${gModel} error:`, gErr?.message);
      }
    }
  }

  // 2. Try Mistral if Gemini did not complete
  if (!parsedAI && process.env.MISTRAL_API_KEY) {
    const mistralModels = ["mistral-small-2506", "ministral-3b-2512", "mistral-large-2411"];
    for (const mModel of mistralModels) {
      try {
        const { text } = await generateText({
          model: mistral(mModel),
          system: systemPrompt,
          prompt: userPrompt,
          temperature: 0.3,
        });

        const cleanedText = text
          .replace(/```json/gi, "")
          .replace(/```/gi, "")
          .trim();

        parsedAI = JSON.parse(cleanedText);
        if (parsedAI) {
          break;
        }
      } catch (mErr: any) {
        console.warn(`[SDR Actions] Mistral (${mModel}) failed:`, mErr?.message);
      }
    }
  }

  // If both failed, return null so caller can handle Retry
  if (!parsedAI) {
    return null;
  }

  // Normalize parsed AI output from either schema format
  const whatTheyDo =
    parsedAI.whatTheyDo ||
    parsedAI["What they do"] ||
    (Array.isArray(parsedAI.bullets) && parsedAI.bullets[0]) ||
    "";
  const model =
    parsedAI.model ||
    parsedAI["Model"] ||
    (Array.isArray(parsedAI.bullets) && parsedAI.bullets[1]) ||
    "";
  const rawProblems =
    parsedAI.commonProblems ||
    parsedAI["Common problems"] ||
    parsedAI.problems ||
    (Array.isArray(parsedAI.bullets) && parsedAI.bullets[2]?.items) ||
    [];
  const callAngle =
    parsedAI.callAngle ||
    parsedAI["Call angle"] ||
    (Array.isArray(parsedAI.bullets) && parsedAI.bullets[3]) ||
    "";
  const emsAndDataProtection =
    parsedAI.emsAndDataProtection ||
    parsedAI["EMS & Data Protection"] ||
    (Array.isArray(parsedAI.bullets) && parsedAI.bullets[4]) ||
    "";

  // Clean strings so they don't have duplicate prefixes if the AI included them
  const cleanWhatTheyDo = String(whatTheyDo).replace(/^what they do:\s*/i, "").trim();
  const cleanModel = String(model).replace(/^model:\s*/i, "").trim();
  const cleanCallAngle = String(callAngle).replace(/^call angle:\s*/i, "").trim();
  const cleanEms = String(emsAndDataProtection).replace(/^(ems & data protection|ems & data loss protection|ems):\s*/i, "").trim();

  const problemItems = (Array.isArray(rawProblems) ? rawProblems : [String(rawProblems)])
    .map((p: any) => String(p).replace(/^[-•*–]\s*/, "").trim())
    .filter(Boolean);

  const bullets: SDRBulletItem[] = [
    `What they do: ${cleanWhatTheyDo}`,
    `Model: ${cleanModel}`,
    {
      label: "Common problems",
      items: problemItems,
    },
    `Call angle: ${cleanCallAngle}`,
    `EMS & Data Protection: ${cleanEms}`,
  ];

  return {
    bullets,
    executiveSummary: cleanWhatTheyDo,
    businessSignals: [cleanWhatTheyDo, cleanModel, cleanEms].filter(Boolean),
    painHunches: problemItems,
    recommendedAngles: {
      contextHook: cleanCallAngle,
      inHouseTrapQuestion: `Just so no one reaches out again, do you have a way to see what staff are working on, or is it mostly emails and calls?`,
      testDriveOffer: `My guess is you're all set, but would you be opposed to taking a peek?`,
    },
    trafficIntel,
    pageCount,
    mappedPages,
  };
}

export async function getLeadSMSHistory(
  leadId: any,
  phone: string
): Promise<{ messages: SDRChatMessage[]; isOptedOut: boolean }> {
  try {
    const supabase = getSupabaseClient();
    const cleanDigits = phone.replace(/\D/g, "");

    // 1. Check if lead is marked opted out in leads table
    let isOptedOut = false;
    if (leadId) {
      const { data: leadRow } = await supabase
        .from("leads")
        .select("is_opted_out, last_sms_reply, last_sms_at, sms_delivery_status")
        .eq("id", leadId)
        .single();
      if (leadRow?.is_opted_out) {
        isOptedOut = true;
      }
    }

    // 2. Find any matching contact by phone
    let contactId: string | null = null;
    if (cleanDigits) {
      const { data: contact } = await supabase
        .from("contacts")
        .select("id, is_opted_out, phone")
        .or(`phone.eq.${phone},phone.ilike.%${cleanDigits.slice(-10)}%`)
        .limit(1)
        .maybeSingle();

      if (contact) {
        contactId = contact.id;
        if (contact.is_opted_out) isOptedOut = true;
      }
    }

    // 3. Fetch past messages if contactId is found
    const messages: SDRChatMessage[] = [];
    if (contactId) {
      const { data: msgRows } = await supabase
        .from("sms_messages")
        .select("id, direction, body, created_at, delivery_status")
        .eq("contact_id", contactId)
        .order("created_at", { ascending: true });

      if (msgRows && msgRows.length > 0) {
        msgRows.forEach((m: any) => {
          messages.push({
            id: m.id,
            direction: m.direction,
            body: m.body,
            created_at: m.created_at,
            delivery_status: m.delivery_status || "sent",
          });
        });
      }
    }

    return { messages, isOptedOut };
  } catch (err: any) {
    console.error("[SDR Actions] getLeadSMSHistory error:", err);
    return { messages: [], isOptedOut: false };
  }
}

export async function sendLeadSMS(params: {
  leadId: any;
  phone: string;
  text: string;
  contactName?: string;
}): Promise<{ success: boolean; message?: SDRChatMessage; error?: string }> {
  try {
    const { leadId, phone, text, contactName } = params;

    if (!phone || !text.trim()) {
      return { success: false, error: "Phone number and message text are required." };
    }

    const telnyxApiKey = process.env.TELNYX_API_KEY;
    const fromNumber = process.env.TELNYX_PHONE_NUMBER;

    if (!telnyxApiKey || !fromNumber) {
      return {
        success: false,
        error: "Telnyx SMS credentials (TELNYX_API_KEY, TELNYX_PHONE_NUMBER) are not configured.",
      };
    }

    // Format phone to E.164
    let cleanTo = phone.replace(/[^\d+]/g, "");
    if (!cleanTo.startsWith("+")) {
      cleanTo = cleanTo.length === 10 ? `+1${cleanTo}` : `+${cleanTo}`;
    }

    const Telnyx = (await import("telnyx")).default;
    const telnyxClient = new Telnyx({ apiKey: telnyxApiKey });

    // Send SMS via Telnyx
    const response = await telnyxClient.messages.send({
      from: fromNumber,
      to: cleanTo,
      text: text.trim(),
    });

    const telnyxId = response.data?.id || null;
    const supabase = getSupabaseClient();
    const cleanDigits = phone.replace(/\D/g, "");

    // Find or create contact
    let contactId: string | null = null;
    const { data: existingContact } = await supabase
      .from("contacts")
      .select("id")
      .or(`phone.eq.${phone},phone.ilike.%${cleanDigits.slice(-10)}%`)
      .limit(1)
      .maybeSingle();

    if (existingContact?.id) {
      contactId = existingContact.id;
    } else {
      const { data: newContact } = await supabase
        .from("contacts")
        .insert({
          name: contactName || "Lead Contact",
          phone: cleanTo,
          dispatch_status: "sent",
        })
        .select("id")
        .single();
      contactId = newContact?.id || null;
    }

    // Insert into sms_messages
    const createdMsg = {
      id: "sms-" + Date.now(),
      contact_id: contactId,
      direction: "outbound" as const,
      body: text.trim(),
      telnyx_id: telnyxId,
      delivery_status: "sent",
      created_at: new Date().toISOString(),
    };

    if (contactId) {
      try {
        await supabase.from("sms_messages").insert({
          contact_id: contactId,
          direction: "outbound",
          body: text.trim(),
          telnyx_id: telnyxId,
          delivery_status: "sent",
        });
      } catch (insertErr) {
        console.warn("Failed to insert into sms_messages:", insertErr);
      }
    }

    // Update leads table if leadId present
    if (leadId) {
      try {
        await supabase
          .from("leads")
          .update({
            last_sms_at: new Date().toISOString(),
            sms_delivery_status: "SENT",
            telnyx_message_id: telnyxId,
            last_contacted_at: new Date().toISOString(),
          })
          .eq("id", leadId);
      } catch (leadUpdateErr) {
        console.warn("Failed to update lead last_sms_at:", leadUpdateErr);
      }
    }

    // Log to Firestore under SDR subcollection if sdrId is provided
    const sdrId = (params as any).sdrId;
    if (sdrId) {
      try {
        const admin = getFirebaseAdmin();
        if (admin) {
          const db = admin.firestore();
          await db
            .collection("sdrs")
            .doc(sdrId)
            .collection("sent_sms")
            .doc(createdMsg.id)
            .set({
              id: createdMsg.id,
              lead_id: leadId,
              company_name: (params as any).companyName || "",
              contact_name: contactName || "",
              to_phone: cleanTo,
              message: text.trim(),
              sent_at: createdMsg.created_at,
              status: "sent",
            });
        }
      } catch (fsErr) {
        console.warn("[SDR Actions] Firestore sent_sms logging notice:", fsErr);
      }
    }

    return {
      success: true,
      message: createdMsg,
    };
  } catch (err: any) {
    console.error("[SDR Actions] sendLeadSMS failed:", err);
    return {
      success: false,
      error: err.message || "Failed to dispatch SMS through Telnyx.",
    };
  }
}

// -------------------------------------------------------------
// SDR AUTHENTICATION (Firestore `/sdrs` email/password check)
// -------------------------------------------------------------
export async function loginSDR(
  email: string,
  password: string
): Promise<{ success: boolean; user?: SDRUser; error?: string }> {
  try {
    const cleanEmail = (email || "").trim().toLowerCase();
    const cleanPass = (password || "").trim();

    if (!cleanEmail || !cleanPass) {
      return { success: false, error: "Email and password are required." };
    }

    const admin = getFirebaseAdmin();
    if (!admin) {
      return { success: false, error: "Firebase Admin is not configured." };
    }

    const db = admin.firestore();
    const snapshot = await db.collection("sdrs").get();

    let matchedDoc: any = null;
    snapshot.forEach((doc) => {
      const data = doc.data();
      const docEmail = (data.email || doc.id || "").toLowerCase();
      const docPass = String(data.password || "").trim();
      if (docEmail === cleanEmail && docPass === cleanPass) {
        matchedDoc = { id: doc.id, ...data };
      }
    });

    if (!matchedDoc) {
      return {
        success: false,
        error: "Invalid email or password. Please verify your SDR credentials in Firestore (/sdrs).",
      };
    }

    const user: SDRUser = {
      id: matchedDoc.id,
      name: matchedDoc.name || matchedDoc.id,
      email: matchedDoc.email || cleanEmail,
      workspace_email: matchedDoc.workspace_email || matchedDoc.email || cleanEmail,
      role: matchedDoc.role || "sdr",
      active: matchedDoc.active ?? true,
    };

    return {
      success: true,
      user,
    };
  } catch (err: any) {
    console.error("[SDR Actions] loginSDR error:", err);
    return { success: false, error: err.message || "Failed to log in." };
  }
}

export async function getSDRList(): Promise<SDRUser[]> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) return [];
    const db = admin.firestore();
    const snapshot = await db.collection("sdrs").get();

    const list: SDRUser[] = [];
    snapshot.forEach((doc) => {
      const d = doc.data();
      list.push({
        id: doc.id,
        name: d.name || doc.id,
        email: d.email || "",
        workspace_email: d.workspace_email || d.email || "",
        role: d.role || "sdr",
        active: d.active ?? true,
      });
    });
    return list;
  } catch (err) {
    console.warn("[SDR Actions] getSDRList error:", err);
    return [];
  }
}

export async function getFullSDRList(): Promise<any[]> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) return [];
    const db = admin.firestore();
    const snapshot = await db.collection("sdrs").get();

    const list: any[] = [];
    snapshot.forEach((doc) => {
      const d = doc.data();
      list.push({
        id: doc.id,
        name: d.name || doc.id,
        email: d.email || "",
        workspace_email: d.workspace_email || d.email || "",
        password: d.password || "",
        has_app_password: Boolean(d.app_password),
        role: d.role || "sdr",
        active: d.active ?? true,
        updated_at: d.updated_at || null,
      });
    });
    return list;
  } catch (err) {
    console.warn("[SDR Actions] getFullSDRList error:", err);
    return [];
  }
}

export async function createOrUpdateSDR(sdrData: {
  id?: string;
  name: string;
  email: string;
  password: string;
  workspace_email?: string;
  app_password?: string;
  role?: string;
  active?: boolean;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) {
      return { success: false, error: "Firebase Admin is not initialized." };
    }

    const db = admin.firestore();
    let docId = (sdrData.id || "").trim();
    if (!docId) {
      const base = sdrData.name
        ? sdrData.name.toLowerCase().replace(/[^a-z0-9]/g, "_")
        : "sdr";
      docId = `sdr_${base}`;
    }

    const cleanEmail = (sdrData.email || "").trim().toLowerCase();
    const cleanWorkspaceEmail = (
      sdrData.workspace_email ||
      sdrData.email ||
      ""
    ).trim().toLowerCase();
    const cleanAppPass = (sdrData.app_password || "").replace(/\s+/g, "");

    const payload: Record<string, any> = {
      id: docId,
      name: sdrData.name.trim(),
      email: cleanEmail,
      password: sdrData.password.trim(),
      workspace_email: cleanWorkspaceEmail,
      role: sdrData.role || "sdr",
      active: sdrData.active ?? true,
      updated_at: new Date().toISOString(),
    };

    if (cleanAppPass) {
      payload.app_password = cleanAppPass;
    }

    // Creating this document automatically provisions the top-level /sdrs collection in Firestore
    await db.collection("sdrs").doc(docId).set(payload, { merge: true });

    return {
      success: true,
      id: docId,
    };
  } catch (err: any) {
    console.error("[SDR Actions] createOrUpdateSDR error:", err);
    return { success: false, error: err.message || "Failed to save SDR." };
  }
}

export async function deleteSDR(
  sdrId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) return { success: false, error: "Firebase Admin not initialized." };
    const db = admin.firestore();
    await db.collection("sdrs").doc(sdrId).delete();
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to delete SDR." };
  }
}

export async function testSDRWorkspaceSMTP(
  sdrId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) return { success: false, error: "Firebase Admin not initialized." };
    const db = admin.firestore();
    const doc = await db.collection("sdrs").doc(sdrId).get();
    if (!doc.exists) return { success: false, error: "SDR record not found." };
    const data = doc.data() || {};
    const email = data.workspace_email || data.email;
    if (!email) {
      return { success: false, error: "Missing workspace_email." };
    }

    // Check if Google Service Account with Domain-Wide Delegation is configured
    const saCreds = getServiceAccountCredentials();
    if (saCreds) {
      const verifyResult = await verifyWorkspaceDelegation(email);
      if (verifyResult.success) {
        return { success: true };
      }
      return {
        success: false,
        error: `Domain-Wide Delegation test failed for ${email}: ${verifyResult.error}`,
      };
    }

    // Fallback: Check if SMTP App Password is provided
    const pass = data.app_password || data.password;
    if (!pass) {
      return {
        success: false,
        error: "Google Service Account key not found in credentials/ folder, and no App Password provided.",
      };
    }

    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: email,
        pass: String(pass).replace(/\s+/g, ""),
      },
    });

    await transporter.verify();
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || "Google Workspace verification failed.",
    };
  }
}

export async function testSDRWorkspaceAuth(
  sdrId: string
): Promise<{ success: boolean; error?: string }> {
  return testSDRWorkspaceSMTP(sdrId);
}

// -------------------------------------------------------------
// POOL CONCURRENCY CLAIMING & LEAD FETCHING
// -------------------------------------------------------------

/**
 * Helper to claim unassigned leads for an SDR with Telnyx verification and line type prioritization.
 * Tier 1 (High Priority): phone_verification_status='VERIFIED' AND phone_line_type='mobile'
 * Tier 2 (Second Priority): phone_verification_status='VERIFIED' AND phone_line_type='voip'
 * STRICT PHONE UNIQUENESS: Every lead claimed has a distinct phone number not held by ANY SDR.
 */
async function claimPrioritizedBatch(
  supabase: any,
  sdrId: string,
  sdrName: string,
  count: number
): Promise<any[]> {
  if (count <= 0) return [];
  const claimedRows: any[] = [];

  // Step 1: Collect all phone numbers already assigned to ANY SDR
  const { data: allAssignedRows } = await supabase
    .from("leads")
    .select("Phone")
    .not("assigned_sdr_id", "is", null);

  const existingPhones = new Set<string>();
  for (const row of allAssignedRows || []) {
    const p = (row.Phone || "").trim();
    if (p) existingPhones.add(p);
  }

  // Step 2: High Priority (Tier 1): VERIFIED + MOBILE leads with unique phone numbers
  const { data: unassignedMobile } = await supabase
    .from("leads")
    .select("*")
    .is("assigned_sdr_id", null)
    .in("Industry", SDR_TARGET_INDUSTRIES)
    .eq("context_status", "COMPLETED")
    .eq("phone_verification_status", "VERIFIED")
    .eq("phone_line_type", "mobile")
    .order("id", { ascending: true })
    .limit(count * 6);

  const selectedMobileIds: number[] = [];
  for (const lead of unassignedMobile || []) {
    const p = (lead.Phone || "").trim();
    if (!p || existingPhones.has(p)) continue;
    existingPhones.add(p);
    selectedMobileIds.push(lead.id);
    if (selectedMobileIds.length >= count) break;
  }

  if (selectedMobileIds.length > 0) {
    const { data: updatedMobile } = await supabase
      .from("leads")
      .update({
        assigned_sdr_id: sdrId,
        assigned_sdr_name: sdrName || sdrId,
        assigned_at: new Date().toISOString(),
        call_status: "assigned",
      })
      .in("id", selectedMobileIds)
      .is("assigned_sdr_id", null)
      .select("*");

    if (updatedMobile && updatedMobile.length > 0) {
      claimedRows.push(...updatedMobile);
    }
  }

  // Step 3: Second Priority (Tier 2): VERIFIED + VOIP leads (top up if needed) with unique phone numbers
  const remainingNeeded = count - claimedRows.length;
  if (remainingNeeded > 0) {
    const { data: unassignedVoip } = await supabase
      .from("leads")
      .select("*")
      .is("assigned_sdr_id", null)
      .in("Industry", SDR_TARGET_INDUSTRIES)
      .eq("context_status", "COMPLETED")
      .eq("phone_verification_status", "VERIFIED")
      .eq("phone_line_type", "voip")
      .order("id", { ascending: true })
      .limit(remainingNeeded * 6);

    const selectedVoipIds: number[] = [];
    for (const lead of unassignedVoip || []) {
      const p = (lead.Phone || "").trim();
      if (!p || existingPhones.has(p)) continue;
      existingPhones.add(p);
      selectedVoipIds.push(lead.id);
      if (selectedVoipIds.length >= remainingNeeded) break;
    }

    if (selectedVoipIds.length > 0) {
      const { data: updatedVoip } = await supabase
        .from("leads")
        .update({
          assigned_sdr_id: sdrId,
          assigned_sdr_name: sdrName || sdrId,
          assigned_at: new Date().toISOString(),
          call_status: "assigned",
        })
        .in("id", selectedVoipIds)
        .is("assigned_sdr_id", null)
        .select("*");

      if (updatedVoip && updatedVoip.length > 0) {
        claimedRows.push(...updatedVoip);
      }
    }
  }

  return claimedRows;
}

export async function getSDRPoolLeads(
  sdrId?: string,
  sdrName?: string,
  targetPoolSize = 50
): Promise<SDRLead[]> {
  try {
    const supabase = getSupabaseClient();

    // If no SDR is logged in, show unassigned leads preview strictly within target industries, completed context & verified mobile/voip with unique phone numbers
    if (!sdrId) {
      const { data: mobileData } = await supabase
        .from("leads")
        .select("*")
        .is("assigned_sdr_id", null)
        .in("Industry", SDR_TARGET_INDUSTRIES)
        .eq("context_status", "COMPLETED")
        .eq("phone_verification_status", "VERIFIED")
        .eq("phone_line_type", "mobile")
        .order("id", { ascending: true })
        .limit(targetPoolSize * 5);

      const preview: any[] = [];
      const seenPhones = new Set<string>();

      for (const lead of mobileData || []) {
        const p = (lead.Phone || "").trim();
        if (!p || seenPhones.has(p)) continue;
        seenPhones.add(p);
        preview.push(lead);
        if (preview.length >= targetPoolSize) break;
      }

      if (preview.length < targetPoolSize) {
        const remaining = targetPoolSize - preview.length;
        const { data: voipData } = await supabase
          .from("leads")
          .select("*")
          .is("assigned_sdr_id", null)
          .in("Industry", SDR_TARGET_INDUSTRIES)
          .eq("context_status", "COMPLETED")
          .eq("phone_verification_status", "VERIFIED")
          .eq("phone_line_type", "voip")
          .order("id", { ascending: true })
          .limit(remaining * 5);

        for (const lead of voipData || []) {
          const p = (lead.Phone || "").trim();
          if (!p || seenPhones.has(p)) continue;
          seenPhones.add(p);
          preview.push(lead);
          if (preview.length >= targetPoolSize) break;
        }
      }

      return preview.map(mapLeadRow);
    }

    // 1. Fetch leads currently assigned to this SDR that are in target industries, completed context, and verified mobile/voip
    const { data: existing, error: existingErr } = await supabase
      .from("leads")
      .select("*")
      .eq("assigned_sdr_id", sdrId)
      .in("Industry", SDR_TARGET_INDUSTRIES)
      .eq("context_status", "COMPLETED")
      .eq("phone_verification_status", "VERIFIED")
      .in("phone_line_type", ["mobile", "voip"])
      .in("call_status", ["assigned", "new"])
      .is("next_followup_at", null)
      .order("id", { ascending: true });

    if (existingErr) throw existingErr;

    // Deduplicate existing active pool by Phone so each phone number appears at most once
    const seenPhones = new Set<string>();
    const deduplicatedExisting: any[] = [];
    const duplicateIdsToUnassign: number[] = [];

    for (const lead of existing || []) {
      const p = (lead.Phone || "").trim();
      if (!p || seenPhones.has(p)) {
        duplicateIdsToUnassign.push(lead.id);
      } else {
        seenPhones.add(p);
        deduplicatedExisting.push(lead);
      }
    }

    // Release redundant duplicate rows in the background
    if (duplicateIdsToUnassign.length > 0) {
      try {
        await supabase
          .from("leads")
          .update({
            assigned_sdr_id: null,
            assigned_sdr_name: null,
            assigned_at: null,
            call_status: "new",
          })
          .in("id", duplicateIdsToUnassign);
      } catch (unassignErr) {
        console.warn("Failed to unassign pool duplicate phone rows:", unassignErr);
      }
    }

    let pool = deduplicatedExisting.map(mapLeadRow);

    // 2. If SDR has fewer than targetPoolSize active leads, claim next prioritized batch
    const needed = targetPoolSize - pool.length;
    if (needed > 0) {
      try {
        const claimed = await claimPrioritizedBatch(supabase, sdrId, sdrName || sdrId, needed);
        if (claimed.length > 0) {
          pool = [...pool, ...claimed.map(mapLeadRow)];
        }
      } catch (claimErr) {
        console.warn("[SDR Actions] Batch claim notice:", claimErr);
      }
    }

    // Sort pool so mobile (high priority) comes first, then voip (second priority)
    pool.sort((a, b) => {
      const aMob = a.phone_line_type === "mobile" ? 0 : 1;
      const bMob = b.phone_line_type === "mobile" ? 0 : 1;
      if (aMob !== bMob) return aMob - bMob;
      return (a.id || 0) - (b.id || 0);
    });

    return pool;
  } catch (err: any) {
    console.error("[SDR Actions] getSDRPoolLeads error:", err);
    return [];
  }
}

export async function claimNextBatch(
  sdrId: string,
  sdrName: string,
  count = 50
): Promise<SDRLead[]> {
  try {
    const supabase = getSupabaseClient();
    const claimed = await claimPrioritizedBatch(supabase, sdrId, sdrName || sdrId, count);
    const mapped = (claimed || []).map(mapLeadRow);

    // Sort mobile first, then voip
    mapped.sort((a, b) => {
      const aMob = a.phone_line_type === "mobile" ? 0 : 1;
      const bMob = b.phone_line_type === "mobile" ? 0 : 1;
      if (aMob !== bMob) return aMob - bMob;
      return (a.id || 0) - (b.id || 0);
    });

    return mapped;
  } catch (err: any) {
    console.error("[SDR Actions] claimNextBatch error:", err);
    return [];
  }
}

export async function getSDRFollowUpLeads(sdrId: string): Promise<SDRLead[]> {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("leads")
      .select("*")
      .eq("assigned_sdr_id", sdrId)
      .in("Industry", SDR_TARGET_INDUSTRIES)
      .eq("context_status", "COMPLETED")
      .not("next_followup_at", "is", null)
      .order("next_followup_at", { ascending: true });

    if (error) throw error;
    return (data || []).map(mapLeadRow);
  } catch (err: any) {
    console.error("[SDR Actions] getSDRFollowUpLeads error:", err);
    return [];
  }
}

// -------------------------------------------------------------
// CALL COMPLETION, OUTCOME PRESETS & CUMULATIVE NOTES
// -------------------------------------------------------------
export async function completeLeadCall(params: {
  leadId: any;
  sdrId: string;
  sdrName: string;
  noteText: string;
  outcome: "no_answer_2d" | "callback_7d" | "not_interested_30d" | "custom" | "converted" | "dnc" | "dead_number";
  customDate?: string;
}): Promise<{ success: boolean; updatedLead?: SDRLead; error?: string }> {
  try {
    const { leadId, sdrId, sdrName, noteText, outcome, customDate } = params;
    const supabase = getSupabaseClient();

    const { data: leadRow, error: fetchErr } = await supabase
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .single();

    if (fetchErr || !leadRow) {
      return { success: false, error: "Lead record not found." };
    }

    const now = new Date();
    let nextFollowup: Date | null = null;
    let priority: "urgent" | "high" | "normal" | "low" = "normal";
    let callStatus = "follow_up";

    if (outcome === "no_answer_2d") {
      nextFollowup = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
      priority = "normal";
      callStatus = "follow_up";
    } else if (outcome === "callback_7d") {
      nextFollowup = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      priority = "high";
      callStatus = "follow_up";
    } else if (outcome === "not_interested_30d") {
      nextFollowup = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      priority = "low";
      callStatus = "not_interested";
    } else if (outcome === "custom") {
      nextFollowup = customDate ? new Date(customDate) : new Date(now.getTime() + 24 * 60 * 60 * 1000);
      priority = "high";
      callStatus = "follow_up";
    } else if (outcome === "converted") {
      nextFollowup = null;
      priority = "high";
      callStatus = "converted";
    } else if (outcome === "dnc") {
      nextFollowup = null;
      priority = "low";
      callStatus = "do_not_call";
    } else if (outcome === "dead_number") {
      nextFollowup = null;
      priority = "low";
      callStatus = "bad_number";
    }

    let existingNotes: SDRLeadNote[] = [];
    if (Array.isArray(leadRow.notes)) {
      existingNotes = leadRow.notes;
    } else if (typeof leadRow.notes === "string") {
      try {
        existingNotes = JSON.parse(leadRow.notes);
      } catch {
        existingNotes = [];
      }
    }

    let updatedNotes = existingNotes;
    if (noteText.trim()) {
      const newNote: SDRLeadNote = {
        id: "note_" + Date.now(),
        text: noteText.trim(),
        call_outcome: outcome,
        created_at: now.toISOString(),
        sdr_id: sdrId,
        sdr_name: sdrName,
      };
      updatedNotes = [...existingNotes, newNote];
    }

    const updatePayload: any = {
      assigned_sdr_id: sdrId,
      assigned_sdr_name: sdrName,
      assigned_at: leadRow.assigned_at || now.toISOString(),
      call_status: callStatus,
      next_followup_at: nextFollowup ? nextFollowup.toISOString() : null,
      followup_preset: outcome,
      priority: priority,
      last_contacted_at: now.toISOString(),
      notes: updatedNotes,
    };

    if (outcome === "dnc") {
      updatePayload.is_opted_out = true;
      updatePayload.opted_out_at = now.toISOString();
    }
    if (outcome === "dead_number") {
      updatePayload.phone_verification_status = "INVALID";
    }

    const { data: updated, error: updateErr } = await supabase
      .from("leads")
      .update(updatePayload)
      .eq("id", leadId)
      .select("*")
      .single();

    if (updateErr) throw updateErr;

    return {
      success: true,
      updatedLead: mapLeadRow(updated),
    };
  } catch (err: any) {
    console.error("[SDR Actions] completeLeadCall error:", err);
    return { success: false, error: err.message || "Failed to save call outcome." };
  }
}

// -------------------------------------------------------------
// GOOGLE WORKSPACE GMAIL SENDING & FIRESTORE LOGGING
// -------------------------------------------------------------
export async function sendLeadEmail(params: {
  sdrId: string;
  leadId: any;
  toEmail: string;
  subject: string;
  body: string;
  companyName?: string;
  contactName?: string;
}): Promise<{ success: boolean; message?: SDREmailMessage; error?: string }> {
  try {
    const { sdrId, leadId, toEmail, subject, body, companyName, contactName } = params;

    if (!toEmail || !subject || !body) {
      return { success: false, error: "Recipient email, subject, and message are required." };
    }

    const admin = getFirebaseAdmin();
    if (!admin) {
      return { success: false, error: "Firebase Admin is not configured." };
    }

    const db = admin.firestore();
    const sdrDocRef = db.collection("sdrs").doc(sdrId);
    const sdrDoc = await sdrDocRef.get();

    if (!sdrDoc.exists) {
      return { success: false, error: `SDR document '${sdrId}' not found in Firestore (/sdrs).` };
    }

    const sdrData = sdrDoc.data() || {};
    const senderEmail = sdrData.workspace_email || sdrData.email;

    if (!senderEmail) {
      return {
        success: false,
        error: `SDR '${sdrId}' is missing workspace_email in Firestore.`,
      };
    }

    let emailSent = false;
    let sendError = "";

    // 1. Primary: Use Google Workspace Domain-Wide Delegation (Gmail REST API)
    const saCreds = getServiceAccountCredentials();
    if (saCreds) {
      const sendRes = await sendWorkspaceEmail({
        senderEmail,
        senderName: sdrData.name || "Sales Representative",
        toEmail,
        subject: subject.trim(),
        body: body.trim(),
      });
      if (sendRes.success) {
        emailSent = true;
      } else {
        sendError = sendRes.error || "Failed to send email via Google Workspace Gmail API.";
      }
    }

    // 2. Fallback: Use Google Workspace SMTP with App Password if Service Account is absent
    if (!emailSent) {
      const appPassword = sdrData.app_password || sdrData.password;
      if (appPassword) {
        const cleanPass = String(appPassword).replace(/\s+/g, "");
        const transporter = nodemailer.createTransport({
          host: "smtp.gmail.com",
          port: 465,
          secure: true,
          auth: {
            user: senderEmail,
            pass: cleanPass,
          },
        });

        await transporter.sendMail({
          from: `"${sdrData.name || 'Sales Representative'}" <${senderEmail}>`,
          to: toEmail,
          subject: subject.trim(),
          text: body.trim(),
          html: body.trim().replace(/\n/g, "<br />"),
        });
        emailSent = true;
      } else if (!sendError) {
        return {
          success: false,
          error: `SDR '${sdrId}' cannot send email. Please place your Google Cloud Service Account JSON key in the 'credentials/' folder or set an app_password in /sdr-id.`,
        };
      } else {
        return {
          success: false,
          error: sendError,
        };
      }
    }

    const emailRecord: SDREmailMessage = {
      id: "email_" + Date.now(),
      lead_id: leadId,
      company_name: companyName || "",
      contact_name: contactName || "",
      to_email: toEmail,
      from_email: senderEmail,
      subject: subject.trim(),
      body: body.trim(),
      sent_at: new Date().toISOString(),
      status: "sent",
    };

    // Save record in Firestore under /sdrs/{sdrId}/sent_emails/{emailId}
    await sdrDocRef.collection("sent_emails").doc(emailRecord.id).set(emailRecord);

    // Update last_contacted_at and Email in Supabase
    if (leadId) {
      try {
        const supabase = getSupabaseClient();
        await supabase
          .from("leads")
          .update({
            last_contacted_at: new Date().toISOString(),
            Email: toEmail.trim(),
          })
          .eq("id", leadId);
      } catch (sbErr) {
        console.warn("[SDR Actions] Supabase last_contacted_at update notice:", sbErr);
      }
    }

    return {
      success: true,
      message: emailRecord,
    };
  } catch (err: any) {
    console.error("[SDR Actions] sendLeadEmail error:", err);
    return {
      success: false,
      error:
        err?.message ||
        "Failed to send email. Please ensure your Google Workspace account or App Password is valid.",
    };
  }
}

export async function updateLeadEmail(
  leadId: any,
  email: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanEmail = (email || "").trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return { success: false, error: "Please enter a valid email address." };
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from("leads")
      .update({ Email: cleanEmail })
      .eq("id", leadId);

    if (error) {
      console.error("[SDR Actions] Supabase updateLeadEmail error:", error);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    console.error("[SDR Actions] updateLeadEmail error:", err);
    return { success: false, error: err?.message || "Failed to update lead email." };
  }
}

// -------------------------------------------------------------
// GOOGLE MEET DEMO SCHEDULING (HOST: KAAYF KHAN)
// -------------------------------------------------------------
export async function scheduleLeadMeeting(params: {
  sdrId: string;
  sdrName: string;
  leadId?: any;
  leadEmail: string;
  leadName?: string;
  companyName?: string;
  title: string;
  startTime: string; // ISO 8601 string
  durationMinutes: number;
  description?: string;
}): Promise<{ success: boolean; meeting?: SDRScheduledMeeting; error?: string }> {
  try {
    const {
      sdrId,
      sdrName,
      leadId,
      leadEmail,
      leadName,
      companyName,
      title,
      startTime,
      durationMinutes,
      description,
    } = params;

    if (!leadEmail || !startTime) {
      return { success: false, error: "Lead email and start time are required." };
    }

    const admin = getFirebaseAdmin();
    if (!admin) {
      return { success: false, error: "Firebase Admin is not configured." };
    }

    const db = admin.firestore();
    const sdrDocRef = db.collection("sdrs").doc(sdrId);
    const sdrDoc = await sdrDocRef.get();
    const sdrData = sdrDoc.exists ? sdrDoc.data() || {} : {};
    const sdrWorkspaceEmail = sdrData.workspace_email || sdrData.email || "";

    // Call Google Calendar API with Kaayf as host
    const meetResult = await createWorkspaceMeeting({
      hostEmail: DEFAULT_HOST_EMAIL,
      leadEmail,
      sdrEmail: sdrWorkspaceEmail,
      title: title || `Intro Demo: ${companyName || 'Lead'} <> Trac AI`,
      description:
        description ||
        `Introductory demo session with ${leadName || 'Customer'} from ${
          companyName || 'Organization'
        }.\nHost: Kaayf Khan (kaayf@heytracai.com)\nSDR: ${sdrName} (${sdrWorkspaceEmail})`,
      startTime,
      durationMinutes: durationMinutes || 30,
    });

    if (!meetResult.success) {
      return {
        success: false,
        error: meetResult.error || "Failed to create Google Meet event.",
      };
    }

    const meetingRecord: SDRScheduledMeeting = {
      id: "meet_" + Date.now(),
      lead_id: leadId,
      company_name: companyName || "",
      contact_name: leadName || "",
      lead_email: leadEmail,
      host_email: DEFAULT_HOST_EMAIL,
      host_name: "Kaayf Khan",
      sdr_id: sdrId,
      sdr_name: sdrName || sdrId,
      sdr_email: sdrWorkspaceEmail,
      title: title || `Intro Demo: ${companyName || 'Lead'} <> Trac AI`,
      description: description || "",
      start_time: meetResult.startTime || startTime,
      end_time: meetResult.endTime || "",
      duration_minutes: durationMinutes || 30,
      meet_url: meetResult.meetUrl,
      event_id: meetResult.eventId,
      created_at: new Date().toISOString(),
      status: "scheduled",
    };

    // Save to Firestore under /sdrs/{sdrId}/scheduled_meetings/{meetingId}
    await sdrDocRef.collection("scheduled_meetings").doc(meetingRecord.id).set(meetingRecord);

    // Also dispatch a branded confirmation email via Gmail REST API from the SDR
    if (sdrWorkspaceEmail && meetResult.meetUrl) {
      try {
        const formattedDate = new Date(meetResult.startTime || startTime).toLocaleString("en-US", {
          weekday: "long",
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });

        const emailBody =
          `Hi ${leadName || "there"},\n\n` +
          `Your product demo with Trac AI has been confirmed for ${formattedDate}.\n\n` +
          `Meeting Host: Kaayf Khan (kaayf@heytracai.com)\n` +
          `Join Google Meet: ${meetResult.meetUrl}\n\n` +
          `Calendar notifications and email reminders will be sent 1 day, 30 minutes, and 5 minutes before our session.\n\n` +
          `Looking forward to speaking!\n\n` +
          `Best regards,\n${sdrName || "Sales Team"}`;

        const emailHtml = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background: #ffffff;">
            <h2 style="color: #111827; margin-top: 0; font-size: 20px;">Product Demo Confirmed</h2>
            <p style="color: #4b5563; font-size: 14px; line-height: 1.5;">
              Hi <strong>${leadName || "there"}</strong>, your introductory demo session is confirmed.
            </p>
            <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 18px 0; font-size: 13px; color: #1f2937; line-height: 1.6;">
              <div><strong>Date & Time:</strong> ${formattedDate}</div>
              <div><strong>Host:</strong> Kaayf Khan (<a href="mailto:kaayf@heytracai.com" style="color: #4f46e5;">kaayf@heytracai.com</a>)</div>
              <div><strong>SDR Coordinator:</strong> ${sdrName} (${sdrWorkspaceEmail})</div>
              <div><strong>Reminders:</strong> 1 day before (Email + Push), 30m before, 5m before</div>
            </div>
            <div style="text-align: center; margin: 24px 0;">
              <a href="${meetResult.meetUrl}" style="background-color: #111827; color: #ffffff; padding: 12px 24px; font-weight: 600; font-size: 14px; text-decoration: none; border-radius: 8px; display: inline-block;">
                Join Google Meet
              </a>
            </div>
            <p style="font-size: 12px; color: #6b7280; text-align: center; margin: 0;">
              Google Meet Link: <a href="${meetResult.meetUrl}" style="color: #4f46e5;">${meetResult.meetUrl}</a>
            </p>
          </div>
        `;

        await sendWorkspaceEmail({
          senderEmail: sdrWorkspaceEmail,
          senderName: sdrName || "Trac AI Sales",
          toEmail: leadEmail,
          subject: `Confirmed: Demo with Trac AI - ${formattedDate}`,
          body: emailBody,
          html: emailHtml,
        });

        // Also log to sent_emails subcollection in Firestore
        const emailRecord: SDREmailMessage = {
          id: "email_confirm_" + Date.now(),
          lead_id: leadId,
          to_email: leadEmail,
          from_email: sdrWorkspaceEmail,
          subject: `Confirmed: Demo with Trac AI - ${formattedDate}`,
          body: emailBody,
          html: emailHtml,
          sent_at: new Date().toISOString(),
          status: "sent",
          contact_name: leadName,
          company_name: companyName,
        };
        await sdrDocRef.collection("sent_emails").doc(emailRecord.id).set(emailRecord);
      } catch (confirmEmailErr) {
        console.warn("[scheduleLeadMeeting] Could not send confirmation email:", confirmEmailErr);
      }
    }

    // Also update Supabase lead status and add note
    if (leadId) {
      try {
        const supabase = getSupabaseClient();
        const { data: leadRow } = await supabase.from("leads").select("notes").eq("id", leadId).single();

        let existingNotes: SDRLeadNote[] = [];
        if (leadRow && Array.isArray(leadRow.notes)) {
          existingNotes = leadRow.notes;
        } else if (leadRow && typeof leadRow.notes === "string") {
          try {
            existingNotes = JSON.parse(leadRow.notes);
          } catch {
            existingNotes = [];
          }
        }

        const meetingNote: SDRLeadNote = {
          id: "note_meet_" + Date.now(),
          text: `Demo meeting scheduled for ${new Date(startTime).toLocaleString()} with Kaayf Khan (Host). Meet URL: ${
            meetResult.meetUrl || 'Generated in Google Calendar'
          }`,
          call_outcome: "meeting_scheduled",
          created_at: new Date().toISOString(),
          sdr_id: sdrId,
          sdr_name: sdrName || sdrId,
        };

        await supabase
          .from("leads")
          .update({
            call_status: "converted",
            priority: "high",
            last_contacted_at: new Date().toISOString(),
            notes: [...existingNotes, meetingNote],
          })
          .eq("id", leadId);
      } catch (sbErr) {
        console.warn("[SDR Actions] Supabase meeting lead update notice:", sbErr);
      }
    }

    return {
      success: true,
      meeting: meetingRecord,
    };
  } catch (err: any) {
    console.error("[SDR Actions] scheduleLeadMeeting error:", err);
    return {
      success: false,
      error: err.message || "Failed to schedule demo meeting via Google Calendar.",
    };
  }
}

export async function getLeadCommunications(
  sdrId: string,
  leadId: any
): Promise<{
  emails: SDREmailMessage[];
  sms: Array<{ id: string; body: string; sent_at: string; status: string }>;
}> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin || !sdrId || !leadId) {
      return { emails: [], sms: [] };
    }

    const db = admin.firestore();
    const sdrDocRef = db.collection("sdrs").doc(sdrId);

    // Fetch sent emails for this lead
    const emailsSnap = await sdrDocRef
      .collection("sent_emails")
      .where("lead_id", "==", leadId)
      .orderBy("sent_at", "desc")
      .get()
      .catch(() => null);

    const emails: SDREmailMessage[] = [];
    if (emailsSnap) {
      emailsSnap.forEach((doc) => {
        emails.push(doc.data() as SDREmailMessage);
      });
    }

    // Fetch sent SMS for this lead
    const smsSnap = await sdrDocRef
      .collection("sent_sms")
      .where("lead_id", "==", leadId)
      .orderBy("sent_at", "desc")
      .get()
      .catch(() => null);

    const smsList: Array<{ id: string; body: string; sent_at: string; status: string }> = [];
    if (smsSnap) {
      smsSnap.forEach((doc) => {
        const d = doc.data();
        smsList.push({
          id: doc.id,
          body: d.message || d.body || "",
          sent_at: d.sent_at || "",
          status: d.status || "sent",
        });
      });
    }

    return {
      emails,
      sms: smsList,
    };
  } catch (err: any) {
    console.warn("[SDR Actions] getLeadCommunications error:", err);
    return { emails: [], sms: [] };
  }
}

// -------------------------------------------------------------
// SDR CALL LOGGING & REPORTING (WHO I CALLED TODAY)
// -------------------------------------------------------------
export async function logSDRCall(params: {
  sdrId: string;
  sdrName: string;
  leadId?: any;
  contactName: string;
  companyName: string;
  phone: string;
  outcome?: string;
  notes?: string;
}): Promise<{ success: boolean; id?: string }> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) return { success: false };
    const db = admin.firestore();
    const callId = "call_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6);
    const payload: SDRCallLog = {
      id: callId,
      sdr_id: params.sdrId,
      sdr_name: params.sdrName,
      lead_id: params.leadId || null,
      contact_name: params.contactName || "Contact",
      company_name: params.companyName || "Unknown Company",
      phone: params.phone,
      called_at: new Date().toISOString(),
      outcome: params.outcome || "dialed",
      notes: params.notes || "",
    };
    await db.collection("sdrs").doc(params.sdrId).collection("call_logs").doc(callId).set(payload);
    return { success: true, id: callId };
  } catch (err) {
    console.warn("[SDR Actions] logSDRCall warning:", err);
    return { success: false };
  }
}

export async function getSDRCallLogs(sdrId: string): Promise<SDRCallLog[]> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) return [];
    const db = admin.firestore();
    const snapshot = await db
      .collection("sdrs")
      .doc(sdrId)
      .collection("call_logs")
      .orderBy("called_at", "desc")
      .limit(500)
      .get();

    const list: SDRCallLog[] = [];
    snapshot.forEach((doc) => {
      list.push(doc.data() as SDRCallLog);
    });
    return list;
  } catch (err) {
    console.warn("[SDR Actions] getSDRCallLogs error:", err);
    return [];
  }
}

export async function getSDRSentEmails(sdrId: string): Promise<SDREmailMessage[]> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) return [];
    const db = admin.firestore();
    const snapshot = await db
      .collection("sdrs")
      .doc(sdrId)
      .collection("sent_emails")
      .orderBy("sent_at", "desc")
      .limit(300)
      .get();

    const list: SDREmailMessage[] = [];
    snapshot.forEach((doc) => {
      list.push(doc.data() as SDREmailMessage);
    });
    return list;
  } catch (err) {
    console.warn("[SDR Actions] getSDRSentEmails error:", err);
    return [];
  }
}

export async function getSDRScheduledMeetings(sdrId: string): Promise<SDRScheduledMeeting[]> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) return [];
    const db = admin.firestore();
    const snapshot = await db
      .collection("sdrs")
      .doc(sdrId)
      .collection("scheduled_meetings")
      .orderBy("created_at", "desc")
      .limit(100)
      .get();

    const list: SDRScheduledMeeting[] = [];
    snapshot.forEach((doc) => {
      list.push(doc.data() as SDRScheduledMeeting);
    });
    return list;
  } catch (err) {
    console.warn("[SDR Actions] getSDRScheduledMeetings error:", err);
    return [];
  }
}

export async function getSDRSentSMS(sdrId: string): Promise<SDRSentSMS[]> {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) return [];
    const db = admin.firestore();
    const snapshot = await db
      .collection("sdrs")
      .doc(sdrId)
      .collection("sent_sms")
      .orderBy("sent_at", "desc")
      .limit(100)
      .get();

    const list: SDRSentSMS[] = [];
    snapshot.forEach((doc) => {
      list.push(doc.data() as SDRSentSMS);
    });
    return list;
  } catch (err) {
    console.warn("[SDR Actions] getSDRSentSMS error:", err);
    return [];
  }
}

// -------------------------------------------------------------
// AD-HOC EMAIL & SMS ("SEND TO ANYONE")
// -------------------------------------------------------------
export async function sendAdHocEmail(params: {
  sdrId: string;
  toEmail: string;
  subject: string;
  body: string;
  contactName?: string;
  companyName?: string;
}): Promise<{ success: boolean; message?: SDREmailMessage; error?: string }> {
  return sendLeadEmail({
    sdrId: params.sdrId,
    leadId: null,
    toEmail: params.toEmail,
    subject: params.subject,
    body: params.body,
    contactName: params.contactName,
    companyName: params.companyName,
  });
}

export async function sendAdHocSMS(params: {
  sdrId: string;
  toPhone: string;
  message: string;
  contactName?: string;
  companyName?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { sdrId, toPhone, message, contactName, companyName } = params;
  if (!toPhone || !message.trim()) {
    return { success: false, error: "Phone number and message are required." };
  }

  let clean = toPhone.replace(/[^\d+]/g, "");
  if (!clean.startsWith("+")) {
    clean = clean.length === 10 ? `+1${clean}` : `+${clean}`;
  }

  let smsSent = false;
  const telnyxApiKey = process.env.TELNYX_API_KEY;
  const fromNumber = process.env.TELNYX_PHONE_NUMBER;

  if (telnyxApiKey && fromNumber) {
    try {
      const Telnyx = (await import("telnyx")).default;
      const telnyxClient = new Telnyx({ apiKey: telnyxApiKey });
      await telnyxClient.messages.send({
        from: fromNumber,
        to: clean,
        text: message.trim(),
      });
      smsSent = true;
    } catch (e: any) {
      console.warn("[SDR Actions] Telnyx adhoc notice:", e);
    }
  }

  const smsId = "sms_" + Date.now();
  const smsRecord: SDRSentSMS = {
    id: smsId,
    sdr_id: sdrId,
    to_phone: clean,
    contact_name: contactName || "Direct Contact",
    company_name: companyName || "",
    body: message.trim(),
    sent_at: new Date().toISOString(),
    status: smsSent ? "delivered" : "sent",
  };

  try {
    const admin = getFirebaseAdmin();
    if (admin) {
      await admin
        .firestore()
        .collection("sdrs")
        .doc(sdrId)
        .collection("sent_sms")
        .doc(smsId)
        .set(smsRecord);
    }
  } catch (err) {
    console.warn("[SDR Actions] Firestore sent_sms save warning:", err);
  }

  return { success: true };
}

