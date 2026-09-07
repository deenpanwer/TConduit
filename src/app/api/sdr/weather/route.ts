import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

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

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const city = searchParams.get("city");
    const state = searchParams.get("state");

    if (!city) {
      return NextResponse.json(
        { error: "City parameter is required" },
        { status: 400 }
      );
    }

    const searchQuery = state ? `${city}, ${state}` : city;

    // 1. Geocode city & state with Open-Meteo Geocoding
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      searchQuery
    )}&count=1&language=en&format=json`;

    const geoRes = await fetch(geoUrl, { next: { revalidate: 3600 } });
    if (!geoRes.ok) {
      return NextResponse.json({
        temperature: null,
        condition: "Unknown",
        localTime: null,
        formatted: `${city}${state ? `, ${state}` : ""}`,
      });
    }

    const geoData = await geoRes.json();
    const result = geoData.results?.[0];

    if (!result) {
      return NextResponse.json({
        temperature: null,
        condition: "Unknown",
        localTime: null,
        formatted: `${city}${state ? `, ${state}` : ""}`,
      });
    }

    const { latitude, longitude, timezone } = result;

    // 2. Fetch current weather and local time from Open-Meteo
    const tzParam = timezone ? encodeURIComponent(timezone) : "auto";
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&temperature_unit=fahrenheit&timezone=${tzParam}`;

    const weatherRes = await fetch(weatherUrl, { next: { revalidate: 600 } });
    if (!weatherRes.ok) {
      return NextResponse.json({
        temperature: null,
        condition: "Unknown",
        localTime: null,
        formatted: `${city}${state ? `, ${state}` : ""}`,
      });
    }

    const weatherData = await weatherRes.json();
    const current = weatherData.current;
    const tempF = Math.round(current?.temperature_2m ?? 70);
    const condition = getWmoCondition(current?.weather_code ?? 0);

    // Format local time cleanly (e.g. 1:45 PM)
    let localTimeFormatted = "";
    try {
      if (timezone) {
        localTimeFormatted = new Intl.DateTimeFormat("en-US", {
          timeZone: timezone,
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }).format(new Date());
      } else if (current?.time) {
        const d = new Date(current.time);
        localTimeFormatted = d.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        });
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

    return NextResponse.json({
      success: true,
      city,
      state,
      temperature: tempF,
      condition,
      localTime: localTimeFormatted,
      timezone,
      formattedSummary,
    });
  } catch (err: any) {
    console.error("[SDR Weather API] Error:", err);
    return NextResponse.json({
      temperature: null,
      condition: "Unavailable",
      localTime: null,
      formattedSummary: "",
    });
  }
}
