/**
 * Quiet Infrastructure access views: high-contrast, direct forms that make
 * prototype status explicit and preserve a safe route back to the main site.
 */
import Brand from "@/components/Brand";
import { useWorkspaceAuth } from "@/contexts/AuthContext";
import { passwordStrength } from "@/lib/passwordStrength";
import { ArrowLeft, ArrowRight, Check, LockKeyhole, ShieldCheck } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

const details = ["Controlled campaign review", "Aggregate reach estimates", "Visible payment and status records"];

export default function AuthPage() {
  const [location, setLocation] = useLocation();
  const { createWorkspace, signIn } = useWorkspaceAuth();
  const isRegister = location === "/register";
  const isForgot = location === "/forgot-password";
  const isReset = location === "/reset-password";
  const title = isRegister ? "Set up your workspace" : isForgot ? "Recover access" : isReset ? "Create a new password" : "Welcome back";
  const description = isRegister ? "Create your workspace with the details you will use to manage campaign requests." : isForgot ? "Enter your account email and we’ll send the next steps when secure account services are connected." : isReset ? "Choose a strong new password to protect your account." : "Sign in to manage campaign requests, records, and account activity.";
  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const strength = passwordStrength(password);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isForgot || isReset) { toast.info("Account recovery will be available when secure account services are connected."); return; }
    setSubmitting(true);
    if (isRegister) {
      if (password !== confirmPassword) { toast.error("Passwords must match before you create the workspace."); setSubmitting(false); return; }
      if (!acceptedTerms) { toast.error("Please accept the Terms of Service and Privacy Policy to continue."); setSubmitting(false); return; }
      const result = await createWorkspace({ fullName: fullName.trim(), organization: organization.trim(), email: email.trim(), phone: phone.trim(), password });
      if (!result.ok) { toast.error(result.message); setSubmitting(false); return; }
      toast.success(result.message);
      setLocation("/dashboard");
      return;
    }
    const result = await signIn(email, password);
    if (!result.ok) { toast.error(result.message); setSubmitting(false); return; }
    toast.success(result.message);
    setLocation("/dashboard");
  }
  return <div className="grid min-h-screen bg-[#F7FAFA] lg:grid-cols-[0.94fr_1.06fr]">
    <section className="relative hidden overflow-hidden bg-[#071C2C] p-12 text-white lg:flex lg:flex-col"><div className="absolute inset-0 bg-cover bg-center opacity-35" style={{backgroundImage:"url('/manus-storage/campaigncloud-hero-network_447cb260.png')"}} /><div className="absolute inset-0 bg-gradient-to-b from-[#071C2C]/30 via-[#071C2C]/85 to-[#071C2C]" /><div className="relative"><Brand dark /></div><div className="relative my-auto max-w-md"><div className="inline-flex items-center gap-2 rounded-full border border-[#2EE6B8]/20 bg-[#2EE6B8]/10 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-[#89F0D5]"><ShieldCheck className="h-3.5 w-3.5" />CampaignCloud AI</div><h1 className="mt-6 font-display text-5xl font-extrabold leading-[1.02] tracking-[-0.065em]">Built for careful communications.</h1><p className="mt-5 text-base leading-7 text-[#B6CBD5]">A polished workspace that keeps planning, review, and campaign status in clear view.</p><div className="mt-10 space-y-4">{details.map((item) => <div key={item} className="flex items-center gap-3 text-sm font-bold text-[#E2EDF1]"><span className="grid h-6 w-6 place-items-center rounded-full bg-[#2EE6B8]/15 text-[#7EF0D2]"><Check className="h-3.5 w-3.5" /></span>{item}</div>)}</div></div><p className="relative font-mono text-[10px] uppercase tracking-[0.13em] text-[#7B97A3]">Secure access architecture ready for server-side implementation</p></section>
    <main className="flex items-center justify-center px-5 py-10 sm:px-10"><div className="w-full max-w-[450px]"><div className="mb-12 flex items-center justify-between lg:hidden"><Brand /><Link href="/" className="text-xs font-bold text-[#54707C]">Back to site</Link></div><Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm font-bold text-[#59717B] hover:text-[#0A263C]"><ArrowLeft className="h-4 w-4" />Back to site</Link><p className="eyebrow">{isRegister ? "New workspace" : "Account access"}</p><h2 className="mt-3 font-display text-4xl font-extrabold tracking-[-0.06em] text-[#0A263C]">{title}</h2><p className="mt-4 text-sm leading-6 text-[#667B84]">{description}</p>
      <form className="mt-8 space-y-4" onSubmit={submit}>{isRegister && <Field label="Full name" placeholder="Your full name" value={fullName} onChange={setFullName} />}<Field label="Email address" type="email" placeholder="name@example.com" value={email} onChange={setEmail} />{!isForgot && <Field label={isReset ? "New password" : "Password"} type={isRegister && showPassword ? "text" : "password"} placeholder="••••••••••" value={password} onChange={setPassword} />}{isRegister && <><PasswordStrengthGuide strength={strength} /><Field label="Confirm password" type={showPassword ? "text" : "password"} placeholder="••••••••••" value={confirmPassword} onChange={setConfirmPassword} /><label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#42616C]"><input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.target.checked)} className="accent-[#0AA580]" />Show password</label><Field label="Phone number" type="tel" placeholder="Your phone number" value={phone} onChange={setPhone} /><div className="rounded-xl border border-[#DFE9E9] bg-[#F7FAFA] px-4 py-3"><label className="flex cursor-pointer gap-3 text-xs leading-5 text-[#637780]"><input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} className="mt-0.5 accent-[#0AA580]" />I accept the Terms of Service and acknowledge the Privacy Policy.</label></div></>}{!isRegister && !isForgot && !isReset && <div className="flex items-center justify-between"><label className="flex items-center gap-2 text-xs font-semibold text-[#60747D]"><input type="checkbox" className="accent-[#0AA580]" />Remember me</label><Link href="/forgot-password" className="text-xs font-bold text-[#09896B]">Forgot password?</Link></div>}<button disabled={submitting} type="submit" className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0A263C] px-5 py-3.5 text-sm font-extrabold text-white transition-transform hover:-translate-y-0.5 active:scale-[0.97] disabled:cursor-wait disabled:opacity-70">{submitting ? "Securing workspace…" : isRegister ? "Create workspace" : isForgot ? "Send recovery instructions" : isReset ? "Update password" : "Sign in"}<ArrowRight className="h-4 w-4" /></button></form>
      {isRegister ? <p className="mt-6 text-center text-sm text-[#6B7E86]">Already have an account? <Link href="/login" className="font-bold text-[#09896B]">Log in</Link></p> : !isForgot && !isReset ? <p className="mt-6 text-center text-sm text-[#6B7E86]">Need a workspace? <Link href="/register" className="font-bold text-[#09896B]">Create an account</Link></p> : <p className="mt-6 text-center text-sm text-[#6B7E86]"><Link href="/login" className="font-bold text-[#09896B]">Return to sign in</Link></p>}<div className="mt-10 flex gap-3 rounded-xl border border-[#DDE9E8] bg-white p-4"><LockKeyhole className="h-4 w-4 shrink-0 text-[#0AA580]" /><p className="text-xs leading-5 text-[#71848C]">Workspace credentials are stored securely on the server, so you can sign in to the same dashboard from any browser.</p></div></div></main>
  </div>;
}

function Field({ label, type = "text", placeholder, value, onChange }: { label: string; type?: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-extrabold text-[#38515D]">{label}</span><input type={type} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} required className="w-full rounded-xl border border-[#D9E6E7] bg-white px-3.5 py-3 text-sm text-[#133145] outline-none transition-colors placeholder:text-[#A2B1B6] focus:border-[#2ABF9F] focus:ring-4 focus:ring-[#2EE6B8]/15" /></label>;
}

function PasswordStrengthGuide({ strength }: { strength: ReturnType<typeof passwordStrength> }) {
  const activeBars = Math.min(4, Math.max(0, strength.score - 1));
  const palette = strength.label === "Strong" ? "bg-[#0A9B78]" : strength.label === "Good" ? "bg-[#18A88A]" : strength.label === "Fair" ? "bg-[#D99524]" : "bg-[#D85A50]";
  return <section aria-live="polite" className="rounded-xl border border-[#D9E6E7] bg-[#F8FBFB] p-4"><div className="flex items-center justify-between gap-4"><p className="text-xs font-extrabold text-[#36515D]">Password strength</p><span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#42616C]">{strength.label}</span></div><div className="mt-3 grid grid-cols-4 gap-1.5" aria-hidden="true">{Array.from({ length: 4 }, (_, index) => <span key={index} className={`h-1.5 rounded-full ${index < activeBars ? palette : "bg-[#DCE7E8]"}`} />)}</div><p className="mt-3 text-xs leading-5 text-[#627880]">{strength.guidance}</p><p className="sr-only">{strength.label}. {strength.guidance}</p></section>;
}
