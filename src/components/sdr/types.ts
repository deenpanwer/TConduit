export const SDR_TARGET_INDUSTRIES = ["Business Services", "Financial Services"];

export interface SDRUser {
  id: string;
  name: string;
  email: string;
  workspace_email?: string;
  role?: string;
  active?: boolean;
}

export interface SDRLeadNote {
  id: string;
  text: string;
  call_outcome?: string;
  created_at: string;
  sdr_id: string;
  sdr_name: string;
}

export interface SDRLead {
  id: any;
  idx?: number;
  firstName: string;
  lastName: string;
  fullName: string;
  title: string;
  companyName: string;
  phone: string;
  phone_verification_status?: string | null;
  phone_line_type?: "mobile" | "voip" | "landline" | string | null;
  phone_carrier?: string | null;
  email: string;
  webAddress: string;
  domain: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  industry: string;
  subIndustry: string;
  revenue: string;
  employee: string;
  domainAgeYears: number | null;
  context: any;
  websiteData: any;
  domainData: any;
  linkedinData: any;
  contextStatus: string;
  raw: Record<string, any>;
  // Assignment & Follow-Up Tracking
  assigned_sdr_id?: string | null;
  assigned_sdr_name?: string | null;
  assigned_at?: string | null;
  call_status?: string | null;
  next_followup_at?: string | null;
  followup_preset?: string | null;
  last_contacted_at?: string | null;
  priority?: "urgent" | "high" | "normal" | "low" | null;
  notes?: SDRLeadNote[];
}

export interface SDREmailMessage {
  id: string;
  lead_id: any;
  company_name?: string;
  contact_name?: string;
  to_email: string;
  from_email: string;
  subject: string;
  body: string;
  html?: string;
  sent_at: string;
  status: string;
}

export interface SDRWeatherIntel {
  temperature: number | null;
  condition: string;
  localTime: string | null;
  timezone?: string;
  formattedSummary: string;
}

export interface DomainTrafficIntel {
  globalRank: number | null;
  trafficTier: string;
  monthlyVisitsEstimate: string;
}

export type SDRBulletItem =
  | string
  | {
      label: string;
      items?: string[];
      subBullets?: string[];
    };

export interface SDRBattlecard {
  summary?: string;
  bullets?: SDRBulletItem[];
  executiveSummary?: string;
  businessSignals?: string[];
  painHunches: string[];
  recommendedAngles: {
    contextHook: string;
    inHouseTrapQuestion: string;
    testDriveOffer: string;
  };
  trafficIntel?: DomainTrafficIntel;
  pageCount?: number;
  mappedPages?: Array<{ url: string; pageType: string; title: string }>;
  siteNotice?: string;
  openingHook?: string;
  industryPainHunch?: string;
  valuePitch?: string;
  lowFrictionCta?: string;
  objections?: Array<{
    objection: string;
    rebuttal: string;
  }>;
  cheatSheet?: string[];
}

export interface SDRScheduledMeeting {
  id: string;
  lead_id: any;
  company_name: string;
  contact_name: string;
  lead_email: string;
  host_email: string; // e.g. kaayf@heytracai.com
  host_name?: string;
  sdr_id: string;
  sdr_name: string;
  sdr_email: string;
  title: string;
  description?: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  meet_url?: string;
  event_id?: string;
  created_at: string;
  status: "scheduled" | "cancelled" | "completed";
}

export interface SDRCallLog {
  id: string;
  sdr_id: string;
  sdr_name: string;
  lead_id?: any;
  contact_name: string;
  company_name: string;
  phone: string;
  called_at: string;
  outcome?: string;
  notes?: string;
}

export interface SDRSentSMS {
  id: string;
  sdr_id: string;
  lead_id?: any;
  to_phone: string;
  contact_name?: string;
  company_name?: string;
  body: string;
  sent_at: string;
  status: string;
}

export interface SDRChatMessage {
  id: string;
  direction: "inbound" | "outbound";
  body: string;
  created_at: string;
  delivery_status?: string;
}
