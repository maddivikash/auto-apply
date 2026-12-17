const map: Record<string, string> = { "1": "United States", "44": "United Kingdom", "91": "India", "49": "Germany", "33": "France", "61": "Australia", "65": "Singapore", "971": "United Arab Emirates", "81": "Japan", "31": "Netherlands", "353": "Ireland", "34": "Spain", "39": "Italy", "46": "Sweden", "41": "Switzerland", "55": "Brazil", "52": "Mexico", "27": "South Africa", "86": "China", "82": "South Korea" };

/** Strip a recognized calling code only when the form has a separate country picker. */
export function phoneParts(phone: string) {
  const digits = phone.replace(/[^\d+]/g, "");
  const code = Object.keys(map).find((key) => digits.startsWith("+" + key));
  return { digits, country: code ? map[code] : "", national: code ? digits.slice(code.length + 1) : digits };
}
