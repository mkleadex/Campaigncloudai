/**
 * Quiet Infrastructure: CampaignCloud routes keep the public narrative and
 * controlled workspace visually connected through midnight navy and Signal Teal.
 */
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { AdminDataProvider } from "./contexts/AdminDataContext";
import { AuthProvider } from "./contexts/AuthContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import AuthPage from "./pages/AuthPage";
import AccountPage from "./pages/AccountPage";
import AdminPage from "./pages/AdminPage";
import AdminManualSmsPage from "./pages/AdminManualSmsPage";
import AdminWalletSummaryPage from "./pages/AdminWalletSummaryPage";
import CampaignWizard from "./pages/CampaignWizard";
import CampaignsPage from "./pages/CampaignsPage";
import ContactUsDashboardPage from "./pages/ContactUsDashboardPage";
import ContactUsPage from "./pages/ContactUsPage";
import Dashboard from "./pages/Dashboard";
import FinanceAuditPage from "./pages/FinanceAuditPage";
import Home from "./pages/Home";
import HowToUsePage from "./pages/HowToUsePage";
import LegalPage from "./pages/LegalPage";
import ManualSmsPage from "./pages/ManualSmsPage";
import ManualSmsHistoryPage from "./pages/ManualSmsHistoryPage";
import NotFound from "./pages/NotFound";
import NotificationsPage from "./pages/NotificationsPage";
import PartnerProgrammePage from "./pages/PartnerProgrammePage";
import SecurityPage from "./pages/SecurityPage";
import WalletPage from "./pages/WalletPage";
function Router() {
  // make sure to consider if you need authentication for certain routes
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/login" component={AuthPage} />
      <Route path="/register" component={AuthPage} />
      <Route path="/forgot-password" component={AuthPage} />
      <Route path="/reset-password" component={AuthPage} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/dashboard/new-sms" component={CampaignWizard} />
      <Route path="/dashboard/manual-sms" component={ManualSmsPage} />
      <Route path="/dashboard/manual-sms-history" component={ManualSmsHistoryPage} />
      <Route path="/dashboard/how-to" component={HowToUsePage} />
      <Route path="/dashboard/contact" component={ContactUsDashboardPage} />
      <Route path="/dashboard/partner-program" component={PartnerProgrammePage} />
      <Route path="/dashboard/new-voice" component={CampaignWizard} />
      <Route path="/dashboard/campaigns" component={CampaignsPage} />
      <Route path="/dashboard/wallet" component={WalletPage} />
      <Route path="/dashboard/transactions" component={WalletPage} />
      <Route path="/dashboard/notifications" component={NotificationsPage} />
      <Route path="/dashboard/profile" component={AccountPage} />
      <Route path="/dashboard/security" component={AccountPage} />
      <Route path="/admin" component={AdminPage} />
      <Route path="/admin/manual-sms" component={AdminManualSmsPage} />
      <Route path="/admin/wallets" component={AdminWalletSummaryPage} />
      <Route path="/admin/finance" component={FinanceAuditPage} />
      <Route path="/security" component={SecurityPage} />
      <Route path="/contact" component={ContactUsPage} />
      <Route path="/legal/:page" component={LegalPage} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <AuthProvider>
          <AdminDataProvider>
            <TooltipProvider>
              <Toaster richColors position="top-right" />
              <Router />
            </TooltipProvider>
          </AdminDataProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
