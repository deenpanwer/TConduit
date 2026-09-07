import fs from "fs";
import path from "path";
import { google } from "googleapis";

// Default host email for customer demo meetings
export const DEFAULT_HOST_EMAIL = process.env.GOOGLE_WORKSPACE_HOST_EMAIL || "kaayf@heytracai.com";

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  project_id?: string;
  client_id?: string;
}

/**
 * Loads service account credentials from environment variables or local credentials/ directory
 */
export function getServiceAccountCredentials(): ServiceAccountCredentials | null {
  // 1. Direct JSON or Base64 environment variable
  if (process.env.GOOGLE_SERVICE_ACCOUNT_KEY) {
    try {
      let raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY.trim();
      // If it looks like base64 rather than raw JSON, decode it first
      if (!raw.startsWith("{") && raw.length > 20) {
        try {
          raw = Buffer.from(raw, "base64").toString("utf-8");
        } catch {}
      }
      const parsed = JSON.parse(raw);
      if (parsed.client_email && parsed.private_key) {
        return {
          client_email: parsed.client_email,
          private_key: parsed.private_key.replace(/\\n/g, "\n"),
          project_id: parsed.project_id,
          client_id: parsed.client_id,
        };
      }
    } catch (e) {
      console.warn("[Google Workspace] Failed to parse GOOGLE_SERVICE_ACCOUNT_KEY env:", e);
    }
  }

  // 2. Individual environment variables
  if (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) {
    return {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.replace(/\\n/g, "\n"),
      project_id: process.env.GOOGLE_SERVICE_ACCOUNT_PROJECT_ID,
    };
  }

  // 3. Search credentials directory in workspace
  try {
    const credsDir = path.join(process.cwd(), "credentials");
    if (fs.existsSync(credsDir)) {
      const files = fs.readdirSync(credsDir);
      // Look for standard naming or tracai-sdr-*.json
      const keyFile = files.find(
        (f) =>
          f.endsWith(".json") &&
          (f.includes("tracai-sdr") || f.includes("google-workspace") || f.includes("service-account"))
      ) || files.find((f) => f.endsWith(".json"));

      if (keyFile) {
        const fullPath = path.join(credsDir, keyFile);
        const raw = fs.readFileSync(fullPath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed.client_email && parsed.private_key) {
          return {
            client_email: parsed.client_email,
            private_key: parsed.private_key.replace(/\\n/g, "\n"),
            project_id: parsed.project_id,
            client_id: parsed.client_id,
          };
        }
      }
    }
  } catch (err) {
    console.warn("[Google Workspace] Error reading credentials directory:", err);
  }

  return null;
}

/**
 * Creates an impersonated JWT client for the specified Google Workspace user
 */
export function getImpersonatedAuth(subjectEmail: string, scopes: string[]) {
  const creds = getServiceAccountCredentials();
  if (!creds) {
    throw new Error(
      "Google Workspace Service Account credentials not found. Place your downloaded service account JSON file in the 'credentials/' folder or set GOOGLE_SERVICE_ACCOUNT_KEY."
    );
  }

  return new google.auth.JWT({
    email: creds.client_email,
    key: creds.private_key,
    scopes,
    subject: subjectEmail.trim().toLowerCase(),
  });
}

/**
 * Returns an authenticated Gmail API client impersonating the SDR user
 */
export function getGmailClient(userEmail: string) {
  const auth = getImpersonatedAuth(userEmail, [
    "https://www.googleapis.com/auth/gmail.send",
  ]);
  return google.gmail({ version: "v1", auth });
}

/**
 * Returns an authenticated Google Calendar API client impersonating the host/organizer
 */
export function getCalendarClient(userEmail: string) {
  const auth = getImpersonatedAuth(userEmail, [
    "https://www.googleapis.com/auth/calendar.events",
  ]);
  return google.calendar({ version: "v3", auth });
}

/**
 * Sends an email from the SDR's Workspace email using the Gmail REST API
 */
export async function sendWorkspaceEmail(params: {
  senderEmail: string;
  senderName?: string;
  toEmail: string;
  subject: string;
  body: string;
  html?: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { senderEmail, senderName, toEmail, subject, body, html } = params;
    const gmail = getGmailClient(senderEmail);

    const fromHeader = senderName
      ? `"${senderName.replace(/"/g, "")}" <${senderEmail}>`
      : senderEmail;

    const emailLines = [
      `From: ${fromHeader}`,
      `To: ${toEmail}`,
      `Subject: =?utf-8?B?${Buffer.from(subject).toString("base64")}?=`,
      "MIME-Version: 1.0",
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: 7bit",
      "",
      html || body.replace(/\n/g, "<br />"),
    ];

    const rawMessage = emailLines.join("\r\n");
    const encodedRaw = Buffer.from(rawMessage)
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    const res = await gmail.users.messages.send({
      userId: "me",
      requestBody: {
        raw: encodedRaw,
      },
    });

    return {
      success: true,
      messageId: res.data.id || undefined,
    };
  } catch (err: any) {
    console.error("[Google Workspace] sendWorkspaceEmail failed:", err);
    return {
      success: false,
      error: err.message || "Failed to send email via Google Workspace Gmail API.",
    };
  }
}

/**
 * Creates a Google Calendar event on the host's calendar with a Google Meet room
 * and invites the customer and the SDR.
 */
export async function createWorkspaceMeeting(params: {
  hostEmail?: string;
  leadEmail: string;
  sdrEmail?: string;
  title: string;
  description?: string;
  startTime: string; // ISO 8601 or parseable datetime string
  durationMinutes: number;
}): Promise<{
  success: boolean;
  eventId?: string;
  meetUrl?: string;
  startTime?: string;
  endTime?: string;
  error?: string;
}> {
  try {
    const hostEmail = (params.hostEmail || DEFAULT_HOST_EMAIL).trim().toLowerCase();
    const calendar = getCalendarClient(hostEmail);

    const start = new Date(params.startTime);
    if (isNaN(start.getTime())) {
      return { success: false, error: "Invalid meeting start time." };
    }

    const duration = params.durationMinutes || 30;
    const end = new Date(start.getTime() + duration * 60000);

    const attendees: Array<{ email: string; displayName?: string; organizer?: boolean }> = [
      { email: hostEmail, displayName: "Kaayf Khan (Host)", organizer: true },
      { email: params.leadEmail.trim() },
    ];

    if (params.sdrEmail && params.sdrEmail.trim().toLowerCase() !== hostEmail) {
      attendees.push({ email: params.sdrEmail.trim() });
    }

    const eventRequestBody: any = {
      summary: params.title.trim(),
      description: params.description?.trim() || "",
      start: {
        dateTime: start.toISOString(),
      },
      end: {
        dateTime: end.toISOString(),
      },
      attendees,
      conferenceData: {
        createRequest: {
          requestId: `meet_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          conferenceSolutionKey: {
            type: "hangoutsMeet",
          },
        },
      },
      reminders: {
        useDefault: false,
        overrides: [
          { method: "email", minutes: 1440 }, // 1 day before (Email reminder)
          { method: "popup", minutes: 1440 }, // 1 day before (Notification)
          { method: "popup", minutes: 30 },   // 30 minutes before (Notification)
          { method: "popup", minutes: 5 },    // 5 minutes before (Notification)
        ],
      },
    };

    const res = await calendar.events.insert({
      calendarId: "primary",
      conferenceDataVersion: 1,
      sendUpdates: "all", // Automatically email invitations to all attendees
      requestBody: eventRequestBody,
    });

    const event = res.data;
    const meetUrl =
      event.conferenceData?.entryPoints?.find((ep) => ep.entryPointType === "video")?.uri ||
      event.hangoutLink ||
      undefined;

    return {
      success: true,
      eventId: event.id || undefined,
      meetUrl,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    };
  } catch (err: any) {
    console.error("[Google Workspace] createWorkspaceMeeting failed:", err);
    return {
      success: false,
      error: err.message || "Failed to create Google Meet event via Calendar API.",
    };
  }
}

/**
 * Tests whether Domain-Wide Delegation is active for a given workspace email
 */
export async function verifyWorkspaceDelegation(userEmail: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const creds = getServiceAccountCredentials();
    if (!creds) {
      return {
        success: false,
        error: "No Google Service Account credentials found. Please place your .json key in the 'credentials/' directory.",
      };
    }

    const auth = getImpersonatedAuth(userEmail, [
      "https://www.googleapis.com/auth/gmail.send",
    ]);

    // Obtain access token from Google to verify delegation and scopes
    await auth.authorize();
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || "Domain-Wide Delegation test failed for this user.",
    };
  }
}
