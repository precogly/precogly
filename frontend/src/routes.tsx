import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom'
import { ThemeMenu } from '@/components/ThemeMenu'
import { RootRoute } from '@/components/RootRoute'
import { GuestOnlyNotice } from '@/components/GuestOnlyNotice'
import {
  PortfolioPage,
  PortfolioItemPage,
  ThreatModelDetail,
  Libraries,
  DFDEditor,
  GuestLayout,
  GuestDFDEditorPage,
  Login,
  Signup,
  ForgotPassword,
  ResetPassword,
  Setup,
  ControlLinkPage,
  RequirementLinkPage,
  PlanLinkPage,
  RiskRegisterPage,
  RiskLinkPage,
  AcceptInvitation,
  SettingsLayout,
  ProfileSettings,
  OrganizationSettings,
  OrgUnitTreeSettings,
  PortfolioTreeSettings,
  PeopleSettings,
  OrgUnitAccessSettings,
  ChangeHistorySettings,
  AIProviderSettings,
  GuestThreatAnalysis,
  OAuthConsent,
  OAuthError,
  AuthorizedApplicationsSettings,
} from '@/pages'
import { Suspense } from 'react'

// When VITE_GUEST_ONLY is set, auth pages redirect to the guest editor
const isGuestOnly = import.meta.env.VITE_GUEST_ONLY === 'true'

export const router = createBrowserRouter([
  {
    element: (
      <>
        <div className="fixed right-3 top-3 z-20">
          <ThemeMenu />
        </div>
        <Outlet />
      </>
    ),
    children: [
      {
        path: '/login',
        element: isGuestOnly ? <GuestOnlyNotice /> : <Login />,
      },
      {
        path: '/signup',
        element: isGuestOnly ? <GuestOnlyNotice /> : <Signup />,
      },
      {
        path: '/forgot-password',
        element: isGuestOnly ? <GuestOnlyNotice /> : <ForgotPassword />,
      },
      {
        path: '/reset-password/:uid/:token',
        element: isGuestOnly ? <GuestOnlyNotice /> : <ResetPassword />,
      },
      // First run: the link comes from the server's logs
      {
        path: '/setup/:token',
        element: isGuestOnly ? <GuestOnlyNotice /> : <Setup />,
      },
      // Invitation route (works for both logged-in and logged-out users)
      {
        path: '/invite/:token',
        element: isGuestOnly ? <Navigate to="/" replace /> : <AcceptInvitation />,
      },
      // Consent for MCP clients; signs the user in first if needed
      {
        path: '/oauth/consent',
        element: isGuestOnly ? <Navigate to="/" replace /> : <OAuthConsent />,
      },
      // An authorization error with no trusted redirect URI to send it back to
      {
        path: '/oauth/error',
        element: isGuestOnly ? <Navigate to="/" replace /> : <OAuthError />,
      },
    ],
  },
  // Guest mode DFD editor (no auth required)
  {
    path: '/guest',
    element: <GuestLayout />,
    children: [
      { index: true, element: <GuestDFDEditorPage /> },
      { path: 'threats', element: <Suspense><GuestThreatAnalysis /></Suspense> },
    ],
  },
  {
    path: '/',
    element: <RootRoute />,
    children: [
      { index: true, element: <PortfolioPage /> },
      { path: 'portfolio/:itemId/:tab?/:view?/:rowId?', element: <PortfolioItemPage /> },
      { path: 'risk-register', element: <RiskRegisterPage /> },
      // Links to share: they hold numbers and ids that never change
      { path: 'controls/:controlNumber', element: <ControlLinkPage /> },
      { path: 'items/:itemId/requirements/:requirementId', element: <RequirementLinkPage /> },
      { path: 'plans/:planId', element: <PlanLinkPage /> },
      { path: 'risks/:riskId', element: <RiskLinkPage /> },
      { path: 'threat-models', element: <Navigate to="/" replace /> },
      { path: 'threat-models/new', element: <Navigate to="/" replace /> },
      // One URL per tab, and per view of Threat Analysis (/threat-analysis/components,
      // /use-cases, /table). Bare or unknown segments redirect inside the page.
      { path: 'threat-models/:id/:tab?/:view?', element: <ThreatModelDetail /> },
      { path: 'threat-models/:id/diagrams/:diagramId', element: <DFDEditor /> },
      // New unified Libraries page
      { path: 'libraries', element: <Libraries /> },
      // Legacy routes - redirect to Libraries page
      { path: 'frameworks', element: <Navigate to="/libraries" replace /> },
      { path: 'packs', element: <Navigate to="/libraries" replace /> },
      { path: 'packs/installed', element: <Navigate to="/libraries?tab=imported" replace /> },
      { path: 'tech-components', element: <Navigate to="/libraries" replace /> },
      { path: 'threat-libraries', element: <Navigate to="/libraries" replace /> },
      { path: 'countermeasures', element: <Navigate to="/libraries" replace /> },
      { path: 'dfd-templates', element: <Navigate to="/libraries" replace /> },
      // Settings routes
      {
        path: 'settings',
        element: <SettingsLayout />,
        children: [
          { index: true, element: <Navigate to="profile" replace /> },
          { path: 'profile', element: <ProfileSettings /> },
          { path: 'organization', element: <OrganizationSettings /> },
          { path: 'org-units', element: <OrgUnitTreeSettings /> },
          { path: 'portfolio', element: <PortfolioTreeSettings /> },
          { path: 'people', element: <PeopleSettings /> },
          { path: 'org-unit-access', element: <OrgUnitAccessSettings /> },
          { path: 'change-history', element: <ChangeHistorySettings /> },
          { path: 'ai-providers', element: <AIProviderSettings /> },
          { path: 'authorized-apps', element: <AuthorizedApplicationsSettings /> },
        ],
      },
    ],
  },
])
