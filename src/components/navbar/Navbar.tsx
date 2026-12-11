import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
    FaHome,
    FaPen,
    FaBars,
    FaSignOutAlt,
    FaUserCircle,
    FaBuilding,
    FaFlask,
    FaTimes,
    FaRegComments,
    FaQuestionCircle,
    FaCube,
    FaBookmark,
} from "react-icons/fa";
import { useTranslation } from "react-i18next";
import styles from "./Navbar.module.css";
import HomeQuickTools from "../homeQuickTools/HomeQuickTools";
import ThemeToggle from "../themeToggle/ThemeToggle";
import AuthButtons from "../authButtons/AuthButtons";
import Notification from "../notification/Notification";
import BroadcastMarquee from "../broadcastMarquee/BroadcastMarquee";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import Avatar from "../avatar/Avatar";
import { useAuth } from "@/contexts/AuthContext";
import { isNormalUser, type PlatformRole as PlatformRoleType } from "@/types/Roles.ts";
import { useEnumLabels } from "@/i18n/UseEnumLabels";

const Navbar: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    // 获取认证状态
    const { user, isAuthenticated, logout, loading } = useAuth();
    const { settings: siteSettings } = useSiteSettings();
    const { t } = useTranslation("nav");
    const { t: tCommon } = useTranslation("common");
    const enums = useEnumLabels();
    const defaultLogo = "/techhaven-logo.svg";

    // 状态管理
    const [isScrolled, setIsScrolled] = useState(false); // 滚动状态（控制导航栏样式变化）
    const [userMenuOpen, setUserMenuOpen] = useState(false); // 用户下拉菜单状态
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false); // 移动端菜单状态

    const userMenuRef = useRef<HTMLDivElement>(null); // 用户菜单DOM引用

    // console.log(user);

    // 用户数据（从认证上下文获取）
    const currentUser = user
        ? {
              name: user.name || user.account || tCommon("user.fallbackName"),
              avatar: user.avatar || "", // 无头像时由 Avatar 展示姓名首字
              role: user.role
                  ? enums.platformRole[user.role as PlatformRoleType] || tCommon("user.fallbackName")
                  : tCommon("user.fallbackName"),
              email: user.email,
          }
        : null;

    // 普通用户无权限使用私信
    const normalUser = isNormalUser(user?.role);

    // 导航链接数据（包含图标和路径）
    const navLinks = [
        { label: t("home"), icon: <FaHome />, path: "/" },
        { label: t("organizations"), icon: <FaBuilding />, path: "/organizations/list" },
    ];

    // 监听滚动事件和用户状态变化
    useEffect(() => {
        const handleScroll = () => {
            setIsScrolled(window.scrollY > 10);
        };
        window.addEventListener("scroll", handleScroll);
        return () => window.removeEventListener("scroll", handleScroll);
    }, [user, isAuthenticated]);

    // 点击外部关闭用户菜单
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
                setUserMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    // 切换用户菜单
    const toggleUserMenu = () => {
        setUserMenuOpen(!userMenuOpen);
    };

    const closeMobileMenu = () => {
        setMobileMenuOpen(false);
    };

    useEffect(() => {
        if (!mobileMenuOpen) {
            return;
        }

        const originalOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = originalOverflow;
        };
    }, [mobileMenuOpen]);

    // 未登录：直接重定向到登录页
    useEffect(() => {
        if (!loading && !isAuthenticated) {
            const redirect = encodeURIComponent(window.location.pathname + window.location.search);
            navigate(`/auth?redirect=${redirect}`, { replace: true });
        }
    }, [loading, isAuthenticated, navigate]);

    const isActive = (path: string) => {
        if (path === "/") {
            return location.pathname === "/" || location.pathname === "/index";
        }
        if (path === "/assignments") {
            return location.pathname === "/personal" && location.search.includes("tab=assignments");
        }
        if (path === "/organizations/list") {
            return location.pathname.startsWith("/organizations") || location.pathname.startsWith("/organization");
        }
        if (path === "/help") {
            return location.pathname === "/help";
        }
        if (path === "/messages") {
            return location.pathname === "/messages";
        }
        if (path === "/products") {
            return location.pathname.startsWith("/products");
        }
        return location.pathname === path;
    };

    const getNavLinks = () => {
        const links = [
            ...navLinks,
            ...(import.meta.env.DEV ? [{ label: t("products"), icon: <FaCube />, path: "/products" }] : []),
            { label: t("help"), icon: <FaQuestionCircle />, path: "/help" },
        ];
        return links;
    };

    // 渲染导航链接（桌面端）
    const renderNavLinks = () => {
        return (
            <ul className={styles.navLinks}>
                {getNavLinks().map((link, index) => (
                    <li key={index} className={styles.navItem}>
                        <div
                            onClick={() => {
                                navigate(link.path);
                            }}
                            className={styles.navLink}
                            data-active={isActive(link.path)}
                        >
                            <span className={styles.linkIcon}>{link.icon}</span>
                            <span className={styles.linkText}>{link.label}</span>
                        </div>
                    </li>
                ))}
            </ul>
        );
    };

    // 渲染移动端菜单
    const renderMobileMenu = () => {
        return (
            <div className={`${styles.mobileMenu} ${mobileMenuOpen ? styles.mobileMenuOpen : ""}`}>
                <div className={styles.mobileMenuHeader}>
                    <div className={styles.mobileMenuTitle}>{t("navMenu")}</div>
                    <button className={styles.mobileMenuCloseBtn} onClick={closeMobileMenu} type="button" aria-label={t("closeMenu")}>
                        <FaTimes />
                    </button>
                </div>
                <ul className={styles.mobileNavLinks}>
                    {getNavLinks().map((link, index) => (
                        <li key={index} className={styles.mobileNavItem}>
                            <button
                                type="button"
                                className={styles.mobileNavLink}
                                data-active={isActive(link.path)}
                                onClick={() => {
                                    closeMobileMenu();
                                    navigate(link.path);
                                }}
                            >
                                <span className={styles.mobileLinkIcon}>{link.icon}</span>
                                <span className={styles.mobileLinkText}>{link.label}</span>
                            </button>
                        </li>
                    ))}
                </ul>

                <div className={styles.mobileTools}>
                    <HomeQuickTools
                        variant="stack"
                        tools={["theme", "subscribe", "language"]}
                        utilities={["layoutMode"]}
                        onToolOpen={closeMobileMenu}
                    />
                </div>
            </div>
        );
    };

    return (
        <>
            <header className={`${styles.navbar} ${isScrolled ? styles.navbarScrolled : ""}`}>
                <div className={styles.container}>
                    {/* 左侧Logo和导航 */}
                    <div className={styles.leftSection}>
                        {/* Logo */}
                        <div className={styles.logo} onClick={() => navigate("/")}>
                            <img src={siteSettings.siteLogo || defaultLogo} alt={siteSettings.siteName} className={styles.logoImage} />
                        </div>

                        {/* 桌面端导航链接 */}
                        <div className={styles.desktopNav}>{renderNavLinks()}</div>

                        {/* 移动端菜单按钮 */}
                        <button
                            className={styles.mobileMenuBtn}
                            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                            aria-label={mobileMenuOpen ? t("closeMenu") : t("openMenu")}
                        >
                            <FaBars className={styles.menuIcon} />
                        </button>
                    </div>

                    {/* 右侧用户区域 */}
                    <div className={styles.rightSection} ref={userMenuRef}>
                        {import.meta.env.DEV && (
                            <button
                                className={styles.testButton}
                                onClick={() => {
                                    setUserMenuOpen(false);
                                    closeMobileMenu();
                                    navigate("/test/chunk-upload");
                                }}
                                type="button"
                                title={t("testPage")}
                                aria-label={t("testPage")}
                            >
                                <FaFlask className={styles.testButtonIcon} />
                            </button>
                        )}
                        <div className={styles.quickTools}>
                            <HomeQuickTools tools={["theme", "subscribe", "language"]} utilities={["width", "layoutMode"]} />
                        </div>
                        {/* 主题切换按钮 */}
                        <ThemeToggle />

                        {/* 通知按钮 */}
                        {isAuthenticated && <Notification />}

                        {loading ? (
                            // 认证状态加载中 - 显示占位符以避免状态切换的闪烁
                            <div className={styles.userAreaPlaceholder}>
                                <div className={styles.avatarContainer}>
                                    <div className={styles.avatarPlaceholder}></div>
                                </div>
                            </div>
                        ) : isAuthenticated && currentUser ? (
                            <>
                                <div className={styles.userArea} onClick={toggleUserMenu}>
                                    {/* 用户头像 */}
                                    <div className={styles.avatarContainer}>
                                        <Avatar src={currentUser.avatar} name={currentUser.name} size={36} className={styles.avatar} />
                                        {/* 在线状态指示器 */}
                                        <span className={styles.statusIndicator}></span>
                                    </div>

                                    {/* 用户信息（桌面端显示） */}
                                    <div className={styles.userInfo}>
                                        <div className={styles.userName}>{currentUser.name}</div>
                                        <div className={styles.userRole}>{currentUser.role}</div>
                                    </div>
                                </div>

                                {/* 用户下拉菜单 */}
                                {userMenuOpen && (
                                    <div className={styles.userDropdown}>
                                        <div className={styles.dropdownHeader}>
                                            <button
                                                type="button"
                                                className={styles.dropdownAvatarBtn}
                                                onClick={() => {
                                                    setUserMenuOpen(false);
                                                    if (user) {
                                                        navigate(`/profile/${user.id}`);
                                                    }
                                                }}
                                                title={t("viewProfile")}
                                                aria-label={t("viewProfile")}
                                            >
                                                <Avatar src={currentUser.avatar} name={currentUser.name} size={48} />
                                            </button>
                                            <div className={styles.dropdownUserInfo}>
                                                <div className={styles.dropdownUserName}>{currentUser.name}</div>
                                                <div className={styles.dropdownUserEmail}>{currentUser.email}</div>
                                            </div>
                                        </div>
                                        <div className={styles.dropdownDivider}></div>
                                        <div className={styles.dropdownMenu}>
                                            <div
                                                className={styles.dropdownItem}
                                                onClick={() => {
                                                    setUserMenuOpen(false);
                                                    navigate("/personal");
                                                }}
                                            >
                                                <FaUserCircle />
                                                {t("personalCenter")}
                                            </div>
                                            <div
                                                className={styles.dropdownItem}
                                                onClick={() => {
                                                    setUserMenuOpen(false);
                                                    navigate("/article/create");
                                                }}
                                            >
                                                <FaPen />
                                                {t("writeArticle")}
                                            </div>
                                            <div
                                                className={styles.dropdownItem}
                                                onClick={() => {
                                                    setUserMenuOpen(false);
                                                    navigate("/personal?tab=bookmarks");
                                                }}
                                            >
                                                <FaBookmark />
                                                {t("bookmarks")}
                                            </div>
                                            <div className={styles.dropdownDivider}></div>
                                            {!normalUser && (
                                                <>
                                                    <div
                                                        className={styles.dropdownItem}
                                                        onClick={() => {
                                                            setUserMenuOpen(false);
                                                            navigate("/messages");
                                                        }}
                                                    >
                                                        <FaRegComments />
                                                        {t("messages")}
                                                    </div>
                                                    <div className={styles.dropdownDivider}></div>
                                                </>
                                            )}
                                            <button
                                                className={styles.dropdownItem}
                                                onClick={() => {
                                                    setUserMenuOpen(false);
                                                    logout();
                                                }}
                                            >
                                                <FaSignOutAlt />
                                                {t("logout")}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </>
                        ) : (
                            /* 未登录状态：显示登录/注册按钮 */
                            <AuthButtons
                                onButtonClick={() => {
                                    // 关闭可能打开的移动端菜单
                                    if (mobileMenuOpen) {
                                        closeMobileMenu();
                                    }
                                }}
                            />
                        )}
                    </div>
                </div>

                <div
                    className={`${styles.mobileMenuOverlay} ${mobileMenuOpen ? styles.mobileMenuOverlayShow : ""}`}
                    onClick={closeMobileMenu}
                />
                {/* 移动端菜单 */}
                {renderMobileMenu()}
            </header>
            <BroadcastMarquee />
        </>
    );
};

export default Navbar;
