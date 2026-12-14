/**
 * Extract an OTP / verification code (4-8 digits, optionally space/hyphen separated)
 * from an SMS or voice transcript body.
 * @param {string} text
 * @returns {string|null}
 */
const extractOtpCode = (text) => {
  if (!text || typeof text !== 'string') return null;

  // Match contiguous 4-8 digit codes first (e.g. "947940", "275697")
  const contiguousMatch = text.match(/\b(\d{4,8})\b/);
  if (contiguousMatch) {
    return contiguousMatch[1];
  }

  // Match space/comma/hyphen/dot-separated single digits like "2 7 5 6 9 7" or "2, 7, 5, 6, 9, 7"
  const spacedMatch = text.match(/\b((?:\d[\s,\-.]+){3,7}\d)\b/);
  if (spacedMatch) {
    const digits = spacedMatch[1].replace(/\D/g, '');
    if (digits.length >= 4 && digits.length <= 8) {
      return digits;
    }
  }

  return null;
};

/**
 * Escape HTML special characters for Telegram HTML parse_mode
 * @param {string} str
 * @returns {string}
 */
const escapeHtml = (str) => {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
};

module.exports = {
  extractOtpCode,
  escapeHtml,
};
