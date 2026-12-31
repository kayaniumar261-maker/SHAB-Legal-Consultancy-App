import { privateSalesOwner } from '../lib/privateSales';
import { tr, useLocale } from '../i18n/locale';
import { LanguageSwitcher } from '../i18n/LanguageSwitcher';

import {
  BookOpenCheck,
  BriefcaseBusiness,
  CalendarDays,
  CheckSquare,
  CreditCard,
  FileUp,
  FolderOpen,
  Gavel,
  LayoutDashboard,
  Menu,
  ReceiptText,
  ScrollText,
  Settings,
  Store,
  Users,
  X,
  Camera,
  ChevronDown,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';

import { useAccessProfile } from '../hooks/useAccessProfile';
import { useAuth } from '../hooks/useAuth';
import { shabLogoUrl } from '../constants/branding';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { GlobalSearch } from '../components/search/GlobalSearch';
import { NotificationCenter } from '../components/notifications/NotificationCenter';
import { supabase } from '../lib/supabase';
import { resolveUserDisplayName } from '../utils/userDisplayName';
import '../styles/MobileExperience.css';
import '../styles/MobileFormAccess.css';
import '../styles/CompactWorkspace.css';

const navigationItems = [
  { label: "Client portal", path: "/client-portal", icon: Users, adminOnly: true },
  {
    get label() { return tr("Dashboard"); },
    path: '/',
    icon: LayoutDashboard,
  },
  {
    get label() { return tr("Clients"); },
    path: '/clients',
    icon: Users,
  },
  {
    get label() { return tr("Cases"); },
    path: '/cases',
    icon: BriefcaseBusiness,
  },
  {
    get label() { return tr("Tasks"); },
    path: '/tasks',
    icon: CheckSquare,
  },
  {
    get label() { return tr("Hearings"); },
    path: '/hearings',
    icon: Gavel,
  },
  {
    get label() { return tr("Calendar"); },
    path: '/calendar',
    icon: CalendarDays,
  },
  {
    get label() { return tr("Documents"); },
    path: '/documents',
    icon: FolderOpen,
  },
  {
    get label() { return tr("Agreements"); },
    adminOnly: true,
    path: '/agreements',
    icon: ScrollText,
  },
  {
    get label() { return tr("Import Centre"); },
    adminOnly: true,
    path: '/imports',
    icon: FileUp,
  },
  {
    get label() { return tr("Payments"); },
    adminOnly: true,
    path: '/payments',
    icon: CreditCard,
  },
  {
    get label() { return tr("Expenses"); },
    adminOnly: true,
    path: '/expenses',
    icon: ReceiptText,
  },
  {
    get label() { return tr("Vendors"); },
    adminOnly: true,
    path: '/vendors',
    icon: Store,
  },
  {
    get label() { return tr("Accounting"); },
    adminOnly: true,
    path: '/accounting',
    icon: BookOpenCheck,
  },
  {
    get label() { return tr("Staff"); },
    adminOnly: true,
    path: '/staff',
    icon: Users,
  },
  {
    get label() { return tr("Settings"); },
    adminOnly: true,
    path: '/settings',
    icon: Settings,
  },
];

export function AppLayout() {
  const interfaceLanguage = useLocale();
  const [
    isMobileMenuOpen,
    setIsMobileMenuOpen,
  ] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut, user } = useAuth();
  const { profile } = useAccessProfile();
  const administrator = profile?.access_role === 'administrator' && profile.is_active;
  const displayName = resolveUserDisplayName(
    profile?.full_name,
    user?.user_metadata?.full_name,
    user?.email,
  );
  const avatarUrl = typeof user?.user_metadata?.avatar_url === 'string'
    ? user.user_metadata.avatar_url
    : '';
  const mobilePrimaryPaths = ['/', '/clients', '/cases', '/tasks'];
  const authorizedNavigationItems = navigationItems.filter(
    (item) => !item.adminOnly || administrator,
  );
  if (user?.id === privateSalesOwner) {
    authorizedNavigationItems.push({ label: 'My Sales & Commission', path: '/my-sales', icon: BriefcaseBusiness });
  }
  const mobileMoreItems = authorizedNavigationItems.filter(
    (item) => !mobilePrimaryPaths.includes(item.path),
  );

  const isOnline = useOnlineStatus();

  const closeMobileMenu = () => {
    setIsMobileMenuOpen(false);
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const handleAvatarUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file || !user) return;
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      window.alert(tr("Choose a JPG, PNG or WebP image smaller than 5 MB."));
      return;
    }

    setIsUploadingAvatar(true);
    try {
      const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${user.id}/profile.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from('profile-photos')
        .upload(path, file, { upsert: true, contentType: file.type });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('profile-photos').getPublicUrl(path);
      const versionedUrl = `${data.publicUrl}?v=${Date.now()}`;
      const { error: updateError } = await supabase.auth.updateUser({
        data: { avatar_url: versionedUrl },
      });
      if (updateError) throw updateError;
      setIsProfileOpen(false);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Profile photo upload failed.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  return (
    <div className="app-shell">
      <aside className="desktop-sidebar">
        <SidebarContent
          isAdministrator={administrator}
          items={authorizedNavigationItems}
          displayName={displayName}
          onSignOut={handleSignOut}
        />
      </aside>

      {isMobileMenuOpen && (
        <div className="mobile-menu-layer">
          <button
            type="button"
            className="mobile-menu-backdrop"
            aria-label={tr("Close navigation")}
            onClick={closeMobileMenu}
          />

          <aside className="mobile-sidebar">
            <button
              type="button"
              className="mobile-menu-close"
              onClick={closeMobileMenu}
              aria-label={tr("Close navigation")}
            >
              <X size={22} />
            </button>

            <SidebarContent
              onNavigate={closeMobileMenu}
              isAdministrator={administrator}
              items={authorizedNavigationItems}
              displayName={displayName}
              onSignOut={handleSignOut}
            />
          </aside>
        </div>
      )}

      <div className="app-content">
        <header className="top-header">
          <button
            type="button"
            className="mobile-menu-button"
            onClick={() =>
              setIsMobileMenuOpen(true)
            }
            aria-label={tr("Open navigation")}
          >
            <Menu size={22} />
          </button>

          <div>
            <p className="header-eyebrow">{tr("SHAB Legal Consultants FZC")}</p>

            <h1 className="header-title">
              {administrator ? tr("Practice Management") : tr("Operations Workspace")}
            </h1>
          </div>

          <GlobalSearch />

          <NotificationCenter />
          <LanguageSwitcher />

          <div
            className={
              isOnline
                ? 'connection-status online'
                : 'connection-status offline'
            }
            title={
              isOnline
                ? tr("Connected to live SHAB services")
                : tr("Offline: live Supabase data may not load or save")
            }
          >
            <span />
            {isOnline ? tr("Online") : tr("Offline")}
          </div>

          <div className="header-profile compact-profile">
            <button
              type="button"
              className="profile-menu-trigger"
              onClick={() => setIsProfileOpen((open) => !open)}
              aria-expanded={isProfileOpen}
            >
              <ProfileAvatar name={displayName} url={avatarUrl} />

              <div className="profile-details">
                <strong>{displayName}</strong>
                <span>{administrator ? tr("Administrator") : tr("Operations Staff")}</span>
              </div>
              <ChevronDown size={16} />
            </button>

            {isProfileOpen && (
              <div className="profile-menu-card">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={isUploadingAvatar}
                >
                  <Camera size={16} />
                  {isUploadingAvatar ? tr("Uploading…") : tr("Change profile photo")}
                </button>
                <button type="button" onClick={handleSignOut}>{tr("Sign Out")}</button>
              </div>
            )}

            <input
              ref={avatarInputRef}
              className="profile-photo-input"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarUpload}
            />
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>

        <nav className="operations-mobile-nav" aria-label={tr("Application shortcuts")}>
          {authorizedNavigationItems
            .filter((item) => mobilePrimaryPaths.includes(item.path))
            .map(({ label, path, icon: Icon }) => (
              <NavLink
                key={path}
                to={path}
                end={path === '/'}
                className={({ isActive }) =>
                  isActive ? 'operations-mobile-link active' : 'operations-mobile-link'
                }
              >
                <Icon size={20} />
                <span>{tr(path === "/" ? "Today" : label)}</span>
              </NavLink>
            ))}

          <button
            type="button"
            className={
              mobileMoreItems.some((item) =>
                location.pathname === item.path ||
                location.pathname.startsWith(`${item.path}/`),
              )
                ? 'operations-mobile-link active'
                : 'operations-mobile-link'
            }
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label={tr("Open all authorized modules")}
          >
            <Menu size={20} />
            <span>{tr("More")}</span>
          </button>
        </nav>
      </div>
    </div>
  );
}

type SidebarContentProps = {
  onNavigate?: () => void;
  isAdministrator: boolean;
  items: typeof navigationItems;
  displayName: string;
  onSignOut: () => Promise<void>;
};

function SidebarContent({
  onNavigate,
  isAdministrator,
  items,
  displayName,
  onSignOut,
}: SidebarContentProps) {
  const interfaceLanguage = useLocale();
  return (
    <div className="sidebar-content">
      <div className="brand-block">
        <img
          className="sidebar-brand-logo"
          src={shabLogoUrl}
          alt="SHAB Legal Consultants FZC"
        />
      </div>

      <nav className="sidebar-navigation">
        {items.map(
          ({
            label,
            path,
            icon: Icon,
          }) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              onClick={onNavigate}
              className={({
                isActive,
              }) =>
                [
                  'sidebar-link',
                  isActive
                    ? 'sidebar-link-active'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' ')
              }
            >
              <Icon size={20} />

              <span>{tr(label)}</span>
            </NavLink>
          ),
        )}
      </nav>

      <div className="sidebar-mobile-account">
        <div className="sidebar-mobile-avatar">{getInitials(displayName)}</div>
        <div>
          <strong>{displayName}</strong>
          <span>{isAdministrator ? tr("Administrator") : tr("Operations Staff")}</span>
        </div>
        <button type="button" onClick={() => void onSignOut()}>{tr("Sign Out")}</button>
      </div>

      <div className="sidebar-footer">
        <p>{tr("SHAB Legal Consultants FZC")}</p>
        <div className="sidebar-version-row">
          <span>v{__APP_VERSION__}</span>
          <span aria-hidden="true">{tr("•")}</span>
          <span>{navigator.userAgent.includes('Electron') ? tr("Updates enabled") : tr("Browser deployment")}</span>
        </div>
      </div>
    </div>
  );
}

function getInitials(value: string) {
  return value.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase() || 'SH';
}

function ProfileAvatar({ name, url }: { name: string; url?: string }) {
  const interfaceLanguage = useLocale();
  return (
    <div className="profile-avatar">
      {url ? <img src={url} alt="" /> : getInitials(name)}
    </div>
  );
}
