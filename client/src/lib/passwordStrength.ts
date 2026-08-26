export type PasswordStrength = {
  score: number;
  label: "Weak" | "Fair" | "Good" | "Strong";
  guidance: string;
  checks: Array<{ label: string; met: boolean }>;
};

export function passwordStrength(password: string): PasswordStrength {
  const checks = [
    { label: "8 or more characters", met: password.length >= 8 },
    { label: "A lowercase letter", met: /[a-z]/.test(password) },
    { label: "An uppercase letter", met: /[A-Z]/.test(password) },
    { label: "A number", met: /\d/.test(password) },
    { label: "A symbol", met: /[^A-Za-z0-9]/.test(password) },
  ];
  const score = checks.filter((check) => check.met).length;
  if (!password) return { score: 0, label: "Weak", guidance: "Use 8 or more characters with a mix of letters, numbers, and symbols.", checks };
  if (score <= 2) return { score, label: "Weak", guidance: "Add more character types to make this password harder to guess.", checks };
  if (score === 3) return { score, label: "Fair", guidance: "Add one more character type for a stronger password.", checks };
  if (score === 4) return { score, label: "Good", guidance: "This is a good password. A final character type makes it stronger.", checks };
  return { score, label: "Strong", guidance: "This password meets all recommended strength checks.", checks };
}
