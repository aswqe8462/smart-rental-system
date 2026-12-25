export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,32}$/;
export const PHONE_REGEX = /^09\d{8}$/;
export const BILLING_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
export const LAST_FIVE_REGEX = /^\d{5}$/;

export function getPasswordChecks(password = '') {
  return {
    length: password.length >= 8 && password.length <= 32,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
  };
}

export function validateMeterImageFile(file) {
  if (!file) return '請選擇電表照片檔案';
  const allowed = ['image/jpeg', 'image/jpg', 'image/png'];
  if (!allowed.includes(file.type)) {
    return '圖片格式僅限 JPG 或 PNG';
  }
  if (file.size > 5 * 1024 * 1024) {
    return '照片檔案大小不可超過 5 MB';
  }
  return null;
}
