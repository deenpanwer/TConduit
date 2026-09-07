import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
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
      return NextResponse.json(
        { error: "Supabase credentials are not configured." },
        { status: 500 }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Fetch up to 50 leads from public.leads table
    const { data, error } = await supabase
      .from("leads")
      .select("*")
      .order("id", { ascending: true })
      .limit(50);

    if (error) {
      console.error("[SDR Leads API] Supabase error:", error);
      return NextResponse.json(
        { error: error.message || "Failed to query leads table." },
        { status: 500 }
      );
    }

    // Normalize records to safe consistent camelCase and original fields
    const normalizedLeads = (data || []).map((row: any) => {
      const firstName = row["First Name"] || row.first_name || "";
      const lastName = row["Last Name"] || row.last_name || "";
      const fullName = `${firstName} ${lastName}`.trim() || "Unknown Contact";

      // Parse JSONB fields safely if they are strings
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

      return {
        id: row.id,
        idx: row.idx,
        firstName,
        lastName,
        fullName,
        title: row["Title"] || row.title || "Executive",
        companyName: row["Company Name"] || row.company_name || row.company || "Unknown Company",
        phone: row["Phone"] || row.phone || "",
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
      };
    });

    return NextResponse.json({
      success: true,
      count: normalizedLeads.length,
      leads: normalizedLeads,
    });
  } catch (err: any) {
    console.error("[SDR Leads API] Unexpected error:", err);
    return NextResponse.json(
      { error: err.message || "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}
