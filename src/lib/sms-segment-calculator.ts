/**
 * SMS Segment Calculator utility according to standard GSM 03.38 (7-bit) and UCS-2 (Unicode) encoding specifications.
 */

// Basic character set for standard GSM 7-bit
const GSM_7BIT_CHARS = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1BÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ`¿abcdefghijklmnopqrstuvwxyzäöñüà"
);

// Extended characters in GSM 7-bit (each counts as 2 septets / 2 characters)
const GSM_EXTENDED_CHARS = new Set("|^€{}[]~\\");

export interface SMSSegmentInfo {
  charCount: number;
  segmentCount: number;
  maxPerSegment: number;
  charsRemainingInSegment: number;
  encoding: "GSM-7" | "Unicode";
  hasUnicode: boolean;
  estimatedSegmentsLabel: string;
}

/**
 * Calculates segment usage and encoding format for an SMS body string.
 */
export function calculateSMSSegments(text: string): SMSSegmentInfo {
  if (!text || text.length === 0) {
    return {
      charCount: 0,
      segmentCount: 0,
      maxPerSegment: 160,
      charsRemainingInSegment: 160,
      encoding: "GSM-7",
      hasUnicode: false,
      estimatedSegmentsLabel: "0 / 160 chars (0 segments)",
    };
  }

  let hasUnicode = false;
  let gsmEffectiveLength = 0;

  // Check encoding character by character
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (GSM_EXTENDED_CHARS.has(char)) {
      gsmEffectiveLength += 2; // Extended chars count as 2
    } else if (GSM_7BIT_CHARS.has(char)) {
      gsmEffectiveLength += 1;
    } else {
      hasUnicode = true;
      break;
    }
  }

  if (!hasUnicode) {
    // GSM-7 Encoding
    // Single message: up to 160 chars
    // Concatenated message: 153 chars per segment (7 chars UDH)
    const charCount = gsmEffectiveLength;
    let segmentCount = 1;
    let maxPerSegment = 160;
    let charsRemaining = 160 - charCount;

    if (charCount > 160) {
      maxPerSegment = 153;
      segmentCount = Math.ceil(charCount / 153);
      const totalCapacity = segmentCount * 153;
      charsRemaining = totalCapacity - charCount;
    }

    return {
      charCount,
      segmentCount,
      maxPerSegment,
      charsRemainingInSegment: Math.max(0, charsRemaining),
      encoding: "GSM-7",
      hasUnicode: false,
      estimatedSegmentsLabel: `${charCount} chars • ${segmentCount} segment${segmentCount > 1 ? "s" : ""}`,
    };
  } else {
    // UCS-2 / Unicode Encoding (Emojis, special quotes, accents)
    // Single message: up to 70 chars
    // Concatenated message: 67 chars per segment (3 chars UDH)
    const charCount = text.length;
    let segmentCount = 1;
    let maxPerSegment = 70;
    let charsRemaining = 70 - charCount;

    if (charCount > 70) {
      maxPerSegment = 67;
      segmentCount = Math.ceil(charCount / 67);
      const totalCapacity = segmentCount * 67;
      charsRemaining = totalCapacity - charCount;
    }

    return {
      charCount,
      segmentCount,
      maxPerSegment,
      charsRemainingInSegment: Math.max(0, charsRemaining),
      encoding: "Unicode",
      hasUnicode: true,
      estimatedSegmentsLabel: `${charCount} chars • ${segmentCount} segment${segmentCount > 1 ? "s" : ""}`,
    };
  }
}
