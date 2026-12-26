export function isValidIndianPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  const mobile = digits.length === 10
    ? digits
    : digits.length === 11 && digits.startsWith('0')
      ? digits.slice(1)
      : digits.length === 12 && digits.startsWith('91')
        ? digits.slice(2)
        : '';

  return /^[6-9][0-9]{9}$/.test(mobile);
}
