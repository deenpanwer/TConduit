// scripts/verify-phone-batch.mjs
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config();

// Configuration
const SUPABASE_URL = process.env.LEADS_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.LEADS_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const TELNYX_API_KEY = process.env.TELNYX_API_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Error: Missing Supabase Credentials (LEADS_SUPABASE_URL / LEADS_SUPABASE_SERVICE_ROLE_KEY)");
  process.exit(1);
}

if (!TELNYX_API_KEY) {
  console.error("❌ Error: Missing TELNYX_API_KEY");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// Batch & Rate Limit Settings
const BATCH_SIZE = 1000;
const CONCURRENCY = 6;              // 6 parallel workers
const WORKER_DELAY_MS = 200;        // 200ms delay per worker (~15-20 req/sec, well within Telnyx limits)
const MAX_RETRIES = 3;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Format raw phone number string to E.164 standard (+1XXXXXXXXXX)
function formatToE164(phone) {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, '');
  if (!digits) return null;

  if (digits.startsWith('+')) {
    return digits;
  }
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${digits}`;
  }
  // If already prefixed with international code without plus
  if (digits.length > 10) {
    return `+${digits}`;
  }
  return null;
}

// Call Telnyx Number Lookup API
async function lookupNumber(e164Number) {
  const url = `https://api.telnyx.com/v2/number_lookup/${encodeURIComponent(e164Number)}?type=carrier`;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${TELNYX_API_KEY}`,
          'Accept': 'application/json',
        },
      });

      if (response.status === 429) {
        const backoff = attempt * 2000;
        console.warn(`[RATE LIMIT 429] Backing off for ${backoff}ms on ${e164Number}...`);
        await sleep(backoff);
        continue;
      }

      if (response.status === 404) {
        return {
          success: false,
          status: 'INVALID',
          error: 'Unallocated or disconnected number block',
          data: null,
        };
      }

      if (!response.ok) {
        const errText = await response.text();
        return {
          success: false,
          status: 'ERROR',
          error: `HTTP ${response.status}: ${errText.slice(0, 150)}`,
          data: null,
        };
      }

      const json = await response.json();
      return {
        success: true,
        status: json.data?.valid_phone_number !== false ? 'VERIFIED' : 'INVALID',
        error: null,
        data: json.data,
      };
    } catch (err) {
      if (attempt === MAX_RETRIES) {
        return {
          success: false,
          status: 'ERROR',
          error: err.message || 'Network exception',
          data: null,
        };
      }
      await sleep(1000 * attempt);
    }
  }
}

async function main() {
  console.log('================================================================');
  console.log('       TELNYX 1,000 BATCH PHONE VERIFICATION ENGINE');
  console.log('================================================================');
  console.log(`Supabase Project: ${SUPABASE_URL}`);
  console.log(`Targeting: Business Services & Financial Services`);
  console.log(`Batch Size: ${BATCH_SIZE}`);
  console.log(`Concurrency: ${CONCURRENCY} workers (~15 req/sec safe throttle)`);
  console.log('----------------------------------------------------------------\n');

  // 1. Fetch 1,000 pending target leads
  console.log('🔍 Fetching 1,000 target leads from public.leads...');
  const startTime = Date.now();

  const { data: leads, error: fetchError } = await supabase
    .from('leads')
    .select('id, "First Name", "Last Name", "Company Name", Industry, Phone')
    .in('Industry', ['Business Services', 'Financial Services'])
    .not('Phone', 'is', null)
    .neq('Phone', '')
    .or('phone_verification_status.is.null,phone_verification_status.eq.PENDING')
    .order('id', { ascending: true })
    .limit(BATCH_SIZE);

  if (fetchError) {
    console.error('❌ Failed to fetch leads from Supabase:', fetchError);
    process.exit(1);
  }

  if (!leads || leads.length === 0) {
    console.log('ℹ️ No pending leads found in Business/Financial Services with Phone.');
    process.exit(0);
  }

  console.log(`✅ Loaded ${leads.length} leads to verify.\n`);

  // Reporting aggregates
  const stats = {
    totalRequested: leads.length,
    processed: 0,
    validFormat: 0,
    invalidFormat: 0,
    apiVerified: 0,
    apiInvalid: 0,
    apiError: 0,
    lineTypes: {
      mobile: 0,
      landline: 0,
      voip: 0,
      toll_free: 0,
      other: 0,
    },
    portedCount: 0,
    carriers: {},
    industryBreakdown: {
      'Business Services': { total: 0, mobile: 0, landline: 0, voip: 0, other: 0 },
      'Financial Services': { total: 0, mobile: 0, landline: 0, voip: 0, other: 0 },
    },
  };

  const queue = [...leads];
  let processedSoFar = 0;

  async function worker(workerId) {
    while (queue.length > 0) {
      const lead = queue.shift();
      if (!lead) break;

      const ind = lead.Industry || 'Other';
      if (stats.industryBreakdown[ind]) {
        stats.industryBreakdown[ind].total++;
      }

      const rawPhone = lead.Phone;
      const e164 = formatToE164(rawPhone);

      // Syntax check
      if (!e164 || e164.length < 11) {
        stats.invalidFormat++;
        stats.processed++;
        processedSoFar++;

        await supabase.from('leads').update({
          phone_e164: e164 || rawPhone,
          phone_verification_status: 'INVALID_FORMAT',
          phone_verification_error: 'Malformed or incomplete phone number string',
          phone_is_valid: false,
          phone_verified_at: new Date().toISOString(),
        }).eq('id', lead.id);

        continue;
      }

      stats.validFormat++;

      // Delay to respect rate limit
      await sleep(WORKER_DELAY_MS);

      // Telnyx Lookup
      const result = await lookupNumber(e164);

      if (result.success && result.data) {
        stats.apiVerified++;

        const portability = result.data.portability || {};
        const carrierObj = result.data.carrier || {};

        const rawLineType = (portability.line_type || carrierObj.type || 'other').toLowerCase();
        let normalizedType = 'other';
        if (rawLineType.includes('mobile') || rawLineType.includes('wireless')) {
          normalizedType = 'mobile';
          stats.lineTypes.mobile++;
        } else if (rawLineType.includes('landline') || rawLineType.includes('fixed')) {
          normalizedType = 'landline';
          stats.lineTypes.landline++;
        } else if (rawLineType.includes('voip')) {
          normalizedType = 'voip';
          stats.lineTypes.voip++;
        } else if (rawLineType.includes('toll')) {
          normalizedType = 'toll_free';
          stats.lineTypes.toll_free++;
        } else {
          stats.lineTypes.other++;
        }

        if (stats.industryBreakdown[ind]) {
          if (normalizedType === 'mobile') stats.industryBreakdown[ind].mobile++;
          else if (normalizedType === 'landline') stats.industryBreakdown[ind].landline++;
          else if (normalizedType === 'voip') stats.industryBreakdown[ind].voip++;
          else stats.industryBreakdown[ind].other++;
        }

        const isPorted = portability.ported_status === 'Y';
        if (isPorted) stats.portedCount++;

        const carrierName = portability.spid_carrier_name || carrierObj.name || 'Unknown Carrier';
        stats.carriers[carrierName] = (stats.carriers[carrierName] || 0) + 1;

        const isValid = result.data.valid_phone_number !== false;

        await supabase.from('leads').update({
          phone_e164: e164,
          phone_line_type: normalizedType,
          phone_carrier: carrierName,
          phone_is_valid: isValid,
          phone_is_ported: isPorted,
          phone_verification_status: 'VERIFIED',
          phone_verification_error: null,
          phone_verified_at: new Date().toISOString(),
          phone_lookup_raw: result.data,
        }).eq('id', lead.id);

      } else if (result.status === 'INVALID') {
        stats.apiInvalid++;
        await supabase.from('leads').update({
          phone_e164: e164,
          phone_is_valid: false,
          phone_verification_status: 'INVALID',
          phone_verification_error: result.error,
          phone_verified_at: new Date().toISOString(),
        }).eq('id', lead.id);
      } else {
        stats.apiError++;
        await supabase.from('leads').update({
          phone_e164: e164,
          phone_verification_status: 'ERROR',
          phone_verification_error: result.error,
          phone_verified_at: new Date().toISOString(),
        }).eq('id', lead.id);
      }

      stats.processed++;
      processedSoFar++;

      if (processedSoFar % 50 === 0 || processedSoFar === leads.length) {
        const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
        const rps = (processedSoFar / elapsedSec).toFixed(1);
        console.log(`[Progress ${processedSoFar}/${leads.length}] (${rps} req/s) | 📱 Mob: ${stats.lineTypes.mobile} | ☎️ Land: ${stats.lineTypes.landline} | 🌐 VoIP: ${stats.lineTypes.voip} | 🚫 Bad/Err: ${stats.invalidFormat + stats.apiInvalid + stats.apiError}`);
      }
    }
  }

  // Run workers
  const workers = Array.from({ length: CONCURRENCY }, (_, i) => worker(i + 1));
  await Promise.all(workers);

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(1);

  // Top carriers sorted
  const sortedCarriers = Object.entries(stats.carriers)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  // Calculate percentages
  const pct = (num, den) => den > 0 ? ((num / den) * 100).toFixed(1) + '%' : '0%';
  const totalVerifiedOrChecked = stats.processed;
  const mobilePct = pct(stats.lineTypes.mobile, totalVerifiedOrChecked);
  const landlinePct = pct(stats.lineTypes.landline, totalVerifiedOrChecked);
  const voipPct = pct(stats.lineTypes.voip, totalVerifiedOrChecked);
  const tollFreePct = pct(stats.lineTypes.toll_free, totalVerifiedOrChecked);
  const portedPct = pct(stats.portedCount, stats.apiVerified);

  // Cost analysis
  const costPerDip = 0.0040; // $0.0015 base + $0.0025 carrier
  const totalCost = (stats.apiVerified + stats.apiInvalid) * costPerDip;
  const costPerMobile = stats.lineTypes.mobile > 0 ? (totalCost / stats.lineTypes.mobile).toFixed(3) : 'N/A';

  const reportOutput = {
    summary: {
      durationSeconds: durationSec,
      totalRequested: stats.totalRequested,
      totalProcessed: stats.processed,
      totalCostUsd: totalCost.toFixed(2),
      costPerMobileLeadUsd: costPerMobile,
    },
    lineTypeDistribution: {
      mobile: { count: stats.lineTypes.mobile, percentage: mobilePct },
      landline: { count: stats.lineTypes.landline, percentage: landlinePct },
      voip: { count: stats.lineTypes.voip, percentage: voipPct },
      tollFree: { count: stats.lineTypes.toll_free, percentage: tollFreePct },
      otherOrError: { count: stats.lineTypes.other + stats.invalidFormat + stats.apiError + stats.apiInvalid, percentage: pct(stats.lineTypes.other + stats.invalidFormat + stats.apiError + stats.apiInvalid, totalVerifiedOrChecked) },
    },
    portability: {
      portedCount: stats.portedCount,
      portedPercentage: portedPct,
    },
    industryAverages: stats.industryBreakdown,
    topCarriers: sortedCarriers,
  };

  // Save report to file
  const reportPath = path.join(process.cwd(), 'scripts', 'verification-report-1k.json');
  fs.writeFileSync(reportPath, JSON.stringify(reportOutput, null, 2));

  console.log('\n================================================================');
  console.log('               BATCH EXECUTION COMPLETE');
  console.log('================================================================');
  console.log(`⏱️ Duration:               ${durationSec}s`);
  console.log(`💰 Total Cost:             $${totalCost.toFixed(2)} USD`);
  console.log(`🎯 Total Numbers Processed: ${stats.processed}`);
  console.log('----------------------------------------------------------------');
  console.log(`📱 Mobile (Direct SMS/Cell): ${stats.lineTypes.mobile} (${mobilePct})`);
  console.log(`☎️ Landline (Office/Desk):   ${stats.lineTypes.landline} (${landlinePct})`);
  console.log(`🌐 VoIP (Virtual/Cloud):     ${stats.lineTypes.voip} (${voipPct})`);
  console.log(`📞 Toll-Free (800/888):      ${stats.lineTypes.toll_free} (${tollFreePct})`);
  console.log(`🚫 Bad Format / Unallocated: ${stats.invalidFormat + stats.apiInvalid}`);
  console.log(`⚠️ Network / API Errors:    ${stats.apiError}`);
  console.log('----------------------------------------------------------------');
  console.log(`🔄 Ported Numbers:          ${stats.portedCount} (${portedPct})`);
  console.log(`💵 Effective Cost Per Mobile: $${costPerMobile} USD`);
  console.log('----------------------------------------------------------------');
  console.log('🏆 Top 10 Carriers Detected:');
  sortedCarriers.forEach(([name, count], i) => {
    console.log(`   ${i + 1}. ${name}: ${count} (${pct(count, stats.apiVerified)})`);
  });
  console.log('----------------------------------------------------------------');
  console.log('📊 Industry Breakdown:');
  Object.entries(stats.industryBreakdown).forEach(([ind, data]) => {
    console.log(`   * ${ind} (Total: ${data.total}):`);
    console.log(`     - Mobile:   ${data.mobile} (${pct(data.mobile, data.total)})`);
    console.log(`     - Landline: ${data.landline} (${pct(data.landline, data.total)})`);
    console.log(`     - VoIP:     ${data.voip} (${pct(data.voip, data.total)})`);
  });
  console.log('================================================================');
  console.log(`📁 Detailed JSON report saved to: ${reportPath}`);
}

main().catch((err) => {
  console.error('Fatal crash in verification batch:', err);
  process.exit(1);
});
